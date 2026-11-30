/**
 * TeamUp AI - WebRTC Multi-Peer Mesh Signaling & Room Management
 */
const fs = require('fs');
const path = require('path');
const { callGeminiApi } = require('../routes/ai');

function cleanRoomId(raw) {
  if (!raw || typeof raw !== 'string') return 'teamup-dev-warroom';
  let c = raw.trim().toLowerCase().replace(/^room-/, '').replace(/[^a-z0-9\-]/g, '');
  return c || 'teamup-dev-warroom';
}

function getRoomFilePath(roomId) {
  const dir = path.join(__dirname, '../data/rooms');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${roomId}.json`);
}

function loadRoomData(roomId) {
  try {
    const filePath = getRoomFilePath(roomId);
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (e) {
    console.warn(`[Room Store] Error reading ${roomId}:`, e.message);
  }
  return null;
}

function saveRoomData(roomId, data) {
  try {
    const filePath = getRoomFilePath(roomId);
    const existing = loadRoomData(roomId) || {};
    const payload = {
      roomId,
      ownerId: data.ownerId || existing.ownerId || null,
      ownerName: data.ownerName || existing.ownerName || null,
      ownerEmail: data.ownerEmail || existing.ownerEmail || null,
      tasks: data.tasks || [],
      deadline: data.deadline || 'Hạn nộp: Còn 5 ngày',
      deadlineDate: data.deadlineDate || null,
      deadlineGoal: data.deadlineGoal || null,
      advisorHistory: data.advisorHistory || [],
      updatedAt: new Date().toISOString()
    };
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
  } catch (e) {
    console.error(`[Room Store] Error saving room ${roomId}:`, e.message);
  }
}

module.exports = function setupSignaling(io) {
  // Store rooms: { [roomId]: { members: Map<socketId, { name, role, streamId }>, pomoState: { ... } } }
  const rooms = new Map();

  io.on('connection', (socket) => {
    console.log(`[Socket] Connected: ${socket.id}`);

    // User joins a room
    socket.on('join-room', ({ roomId: rawRoomId, userId, userName, userEmail, userRole, userAvatar, isCamOn, isMicOn }) => {
      const roomId = cleanRoomId(rawRoomId);

      if (!rooms.has(roomId)) {
        const persisted = loadRoomData(roomId);
        rooms.set(roomId, {
          hostId: null,
          hostName: null,
          ownerId: persisted ? persisted.ownerId : null,
          ownerName: persisted ? persisted.ownerName : null,
          ownerEmail: persisted ? persisted.ownerEmail : null,
          ownerPresent: false,
          members: new Map(),
          waitingSockets: new Map(),
          tasks: persisted ? (persisted.tasks || []) : [],
          deadline: persisted ? (persisted.deadline || 'Hạn nộp: Còn 5 ngày') : 'Hạn nộp: Còn 5 ngày',
          deadlineDate: persisted ? persisted.deadlineDate : null,
          deadlineGoal: persisted ? persisted.deadlineGoal : null,
          advisorHistory: persisted ? (persisted.advisorHistory || []) : [],
          pomoState: { seconds: 25 * 60, isRunning: false },
          cleanupTimer: null
        });
        if (persisted) {
          console.log(`[Room Store] Restored room ${roomId} (Owner: ${persisted.ownerName || 'None'}, Tasks: ${persisted.tasks ? persisted.tasks.length : 0})`);
        }
      }

      const room = rooms.get(roomId);
      if (room.cleanupTimer) {
        clearTimeout(room.cleanupTimer);
        room.cleanupTimer = null;
      }

      // First user to initialize or own the room
      if (!room.ownerId) {
        room.ownerId = userId || ('usr_' + socket.id);
        room.ownerName = userName || 'Chủ phòng';
        room.ownerEmail = userEmail || '';
        saveRoomData(roomId, room);
      }

      // Check if current user is the Owner
      const isOwner = (
        (userId && room.ownerId && userId === room.ownerId) ||
        (userEmail && room.ownerEmail && userEmail === room.ownerEmail) ||
        (room.ownerId === socket.id)
      );

      // Check if Owner is currently inside the room
      const ownerIsInside = room.ownerPresent && Array.from(room.members.values()).some(m => m.isHost || m.id === room.hostId);

      // SECURITY SHIELD: Non-owner visiting an empty room is placed into Waiting Room
      if (!isOwner && !ownerIsInside && room.members.size === 0) {
        console.log(`[Room ${roomId}] Host Absent. Placing user "${userName}" into Waiting Room.`);
        room.waitingSockets.set(socket.id, {
          socket,
          userId,
          userName: userName || 'Thành viên mới',
          userAvatar: userAvatar || '',
          isCamOn: typeof isCamOn === 'boolean' ? isCamOn : false,
          isMicOn: typeof isMicOn === 'boolean' ? isMicOn : true
        });

        socket.emit('waiting-for-host', {
          roomId,
          ownerName: room.ownerName || 'Chủ phòng',
          message: `Cuộc họp chưa bắt đầu. Vui lòng đợi Chủ phòng (${room.ownerName || 'Chủ phòng'}) tham gia để mở phòng.`
        });
        return;
      }

      // User admitted to room
      socket.join(roomId);

      if (isOwner) {
        room.ownerPresent = true;
        const previousHostId = room.hostId;
        room.hostId = socket.id;
        room.hostName = userName || 'Chủ phòng';
        if (previousHostId && previousHostId !== socket.id && room.members.size > 0) {
          io.in(roomId).emit('host-changed', {
            hostId: socket.id,
            hostName: userName || 'Chủ phòng'
          });
        }
      } else if (!room.hostId || !room.members.has(room.hostId)) {
        room.hostId = socket.id;
        room.hostName = userName || 'Chủ phòng';
      }

      const isHost = (socket.id === room.hostId);
      const role = isHost ? 'Chủ phòng' : 'Thành viên';

      const memberInfo = {
        id: socket.id,
        name: userName || 'Thành viên mới',
        isHost,
        role,
        avatar: userAvatar || '',
        isCamOn: typeof isCamOn === 'boolean' ? isCamOn : false,
        isMicOn: typeof isMicOn === 'boolean' ? isMicOn : true,
        joinedAt: Date.now()
      };

      room.members.set(socket.id, memberInfo);

      // 1. Notify the new user of all existing peers in the room
      const existingPeers = Array.from(room.members.entries())
        .filter(([id]) => id !== socket.id)
        .map(([id, info]) => info);

      socket.emit('room-joined', {
        roomId,
        yourId: socket.id,
        isHost,
        hostId: room.hostId,
        peers: existingPeers,
        tasks: room.tasks,
        deadline: room.deadline || 'Hạn nộp: Còn 5 ngày',
        advisorHistory: room.advisorHistory || [],
        pomoState: room.pomoState
      });

      // 2. Notify all existing peers in the room about the new user
      socket.to(roomId).emit('peer-joined', memberInfo);

      // 3. If Owner just joined and there were users waiting, auto-admit them seamlessly
      if (isOwner && room.waitingSockets && room.waitingSockets.size > 0) {
        console.log(`[Room ${roomId}] Host joined. Auto-admitting ${room.waitingSockets.size} waiting user(s)...`);
        for (const [wSocketId, wUser] of room.waitingSockets.entries()) {
          const wSocket = wUser.socket;
          wSocket.join(roomId);

          const wMemberInfo = {
            id: wSocket.id,
            name: wUser.userName,
            isHost: false,
            role: 'Thành viên',
            avatar: wUser.userAvatar,
            isCamOn: wUser.isCamOn,
            isMicOn: wUser.isMicOn,
            joinedAt: Date.now()
          };

          room.members.set(wSocket.id, wMemberInfo);

          const wExistingPeers = Array.from(room.members.entries())
            .filter(([id]) => id !== wSocket.id)
            .map(([id, info]) => info);

          wSocket.emit('room-unlocked', {
            roomId,
            yourId: wSocket.id,
            isHost: false,
            hostId: room.hostId,
            peers: wExistingPeers,
            tasks: room.tasks,
            deadline: room.deadline || 'Hạn nộp: Còn 5 ngày',
            advisorHistory: room.advisorHistory || [],
            pomoState: room.pomoState
          });

          wSocket.to(roomId).emit('peer-joined', wMemberInfo);
        }
        room.waitingSockets.clear();
      }

      console.log(`[Room ${roomId}] User ${memberInfo.name} (${socket.id}) joined as ${role}. Total: ${room.members.size}`);
    });

    // Relay WebRTC signaling messages (SDP Offer, SDP Answer, ICE Candidate)
    socket.on('signal', ({ targetId, signalData }) => {
      io.to(targetId).emit('signal', {
        senderId: socket.id,
        signalData
      });
    });

    // Synchronize Sprint Deadline across the room (Lựa chọn 2)
    socket.on('sync-deadline', ({ roomId: rawRoomId, deadline, date, goal }) => {
      const roomId = cleanRoomId(rawRoomId);
      const room = rooms.get(roomId);
      if (room) {
        room.deadline = deadline;
        room.deadlineDate = date;
        room.deadlineGoal = goal;
        saveRoomData(roomId, room);
        socket.to(roomId).emit('deadline-updated', { deadline, date, goal, by: socket.id });
      }
    });

    // Synchronize Pomodoro Timer across the room
    socket.on('sync-pomodoro', ({ roomId: rawRoomId, action, seconds, isRunning }) => {
      const roomId = cleanRoomId(rawRoomId);
      const room = rooms.get(roomId);
      if (room) {
        room.pomoState = { seconds, isRunning };
        socket.to(roomId).emit('pomodoro-updated', { action, seconds, isRunning, by: socket.id });
      }
    });

    // Broadcast Floating Emoji Reaction
    socket.on('send-reaction', ({ roomId: rawRoomId, emoji, senderName }) => {
      const roomId = cleanRoomId(rawRoomId);
      socket.to(roomId).emit('reaction-received', {
        emoji,
        senderName: senderName || 'Thành viên',
        senderId: socket.id
      });
    });

    // Broadcast Kanban Board Changes
    socket.on('update-kanban', ({ roomId: rawRoomId, tasks }) => {
      const roomId = cleanRoomId(rawRoomId);
      const room = rooms.get(roomId);
      if (room) {
        room.tasks = tasks;
        saveRoomData(roomId, room);
        socket.to(roomId).emit('kanban-synced', tasks);
      }
    });

    // Active Speaker Volume / Speaking State Broadcast
    socket.on('speaking-state', ({ roomId: rawRoomId, isSpeaking }) => {
      const roomId = cleanRoomId(rawRoomId);
      socket.to(roomId).emit('peer-speaking-state', {
        peerId: socket.id,
        isSpeaking: !!isSpeaking
      });
    });

    // Camera On/Off State Broadcast
    socket.on('cam-state', ({ roomId: rawRoomId, isCamOn }) => {
      const roomId = cleanRoomId(rawRoomId);
      const room = rooms.get(roomId);
      if (room && room.members.has(socket.id)) {
        room.members.get(socket.id).isCamOn = !!isCamOn;
      }
      socket.to(roomId).emit('peer-cam-state', {
        peerId: socket.id,
        isCamOn: !!isCamOn
      });
    });

    // Microphone On/Off State Broadcast
    socket.on('mic-state', ({ roomId: rawRoomId, isMicOn }) => {
      const roomId = cleanRoomId(rawRoomId);
      const room = rooms.get(roomId);
      if (room && room.members.has(socket.id)) {
        room.members.get(socket.id).isMicOn = !!isMicOn;
      }
      socket.to(roomId).emit('peer-mic-state', {
        peerId: socket.id,
        isMicOn: !!isMicOn
      });
    });

    // In-call Chat Message Broadcast
    socket.on('send-chat', ({ roomId: rawRoomId, message, senderName, senderAvatar, senderRole }) => {
      const roomId = cleanRoomId(rawRoomId);
      if (!message || !message.trim()) return;
      const now = new Date();
      const chatItem = {
        id: 'msg_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
        senderId: socket.id,
        senderName: senderName || 'Thành viên',
        senderAvatar: senderAvatar || '',
        senderRole: senderRole || 'Thành viên',
        message: message.trim(),
        createdAt: Date.now(),
        timestamp: now.toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' })
      };
      io.in(roomId).emit('chat-received', chatItem);
    });

    // Live AI Advisor Group Discussion Thread (Tất cả thành viên + Cố Vấn AI cùng trò chuyện trên Center Tile)
    socket.on('send-advisor-msg', async ({ roomId: rawRoomId, message, senderName, senderAvatar, senderRole }) => {
      const roomId = cleanRoomId(rawRoomId);
      if (!message || !message.trim()) return;
      const text = message.trim();

      // 1. Broadcast user's message immediately to all peers in the room
      const now = new Date();
      const userItem = {
        id: 'adv_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
        isAi: false,
        senderId: socket.id,
        senderName: senderName || 'Thành viên',
        senderAvatar: senderAvatar || '',
        senderRole: senderRole || 'Thành viên',
        message: text,
        createdAt: Date.now(),
        timestamp: now.toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' })
      };

      const room = rooms.get(roomId);
      if (room) {
        room.advisorHistory = room.advisorHistory || [];
        room.advisorHistory.push(userItem);
        saveRoomData(roomId, room);
      }

      io.in(roomId).emit('advisor-msg-received', userItem);

      // 2. Broadcast thinking status
      io.in(roomId).emit('advisor-thinking', { isThinking: true, senderName });

      // 3. Call Gemini to answer as the Senior Tech Lead participant
      try {
        const room = rooms.get(roomId);
        const taskContext = room && room.tasks && room.tasks.length 
          ? `Nhóm đang có ${room.tasks.length} task trên bảng Kanban.` 
          : '';
        const key = process.env.GEMINI_API_KEY;

        const prompt = `Bạn là Senior Tech Lead & Cố Vấn Đồ Án Kỹ Thuật (Agent AI) của TeamUp AI, đang ngồi trong phòng họp trực tiếp cùng các sinh viên/developer.
Thành viên ${senderName} (${senderRole}) vừa nhắn vào phòng thảo luận chung:
"${text}"

Bối cảnh: ${taskContext}
Hãy phản hồi trực tiếp cho ${senderName} và cả nhóm:
- Giọng văn Senior Tech Lead: Thân thiện, thực tế, đúng trọng tâm kỹ thuật, dễ hiểu và dễ áp dụng.
- Nếu hỏi về CSDL: Liệt kê các bảng và khóa chính, khóa ngoại.
- Nếu hỏi so sánh: Chốt rõ nên chọn công nghệ nào cho đồ án và giải thích ngắn gọn.
- Định dạng Markdown gọn gàng, đẹp mắt, có icon sinh động.`;

        let answer = '';
        if (key) {
          answer = await callGeminiApi({ prompt, apiKey: key, model: 'gemini-3.1-flash-lite', isJson: false });
        } else {
          answer = `Chào ${senderName}! Để mình trả lời trực tiếp câu hỏi: "${text}"...`;
        }

        const now = new Date();
        const aiItem = {
          id: 'adv_ai_' + Date.now(),
          isAi: true,
          senderName: 'Cố Vấn Kỹ Thuật AI',
          senderRole: 'AI Tech Lead',
          senderAvatar: '',
          message: answer,
          createdAt: Date.now(),
          timestamp: now.toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' })
        };

        if (room) {
          room.advisorHistory.push(aiItem);
          saveRoomData(roomId, room);
        }

        io.in(roomId).emit('advisor-thinking', { isThinking: false });
        io.in(roomId).emit('advisor-msg-received', aiItem);
      } catch (err) {
        console.error('[AI Advisor Live Error]', err.message);
        const errMsg = (err.name === 'AbortError' || err.message.includes('aborted'))
          ? 'Quá trình phân tích chuyên sâu kéo dài quá thời gian chờ (timeout). Vui lòng gửi lại câu hỏi để AI thử lại nhé!'
          : err.message;
        const now = new Date();
        const errAiItem = {
          id: 'adv_ai_err_' + Date.now(),
          isAi: true,
          senderName: 'Cố Vấn Kỹ Thuật AI',
          senderRole: 'AI Tech Lead',
          senderAvatar: '',
          message: `⚠️ ${errMsg}`,
          createdAt: Date.now(),
          timestamp: now.toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' })
        };
        if (room) room.advisorHistory.push(errAiItem);
        io.in(roomId).emit('advisor-thinking', { isThinking: false });
        io.in(roomId).emit('advisor-msg-received', errAiItem);
      }
    });

    // Host Action: Mute a member's microphone remotely
    socket.on('host-mute-peer', ({ roomId: rawRoomId, targetId }) => {
      const roomId = cleanRoomId(rawRoomId);
      const room = rooms.get(roomId);
      if (!room || room.hostId !== socket.id) return; // Only host has permission

      const targetMember = room.members.get(targetId);
      if (targetMember) {
        targetMember.isMicOn = false;
        io.to(targetId).emit('force-mute');
        io.in(roomId).emit('peer-mic-state', {
          peerId: targetId,
          isMicOn: false
        });
        console.log(`[Room ${roomId}] Host muted user ${targetMember.name} (${targetId})`);
      }
    });

    // Host Action: Kick a member from the room
    socket.on('host-kick-peer', ({ roomId: rawRoomId, targetId }) => {
      const roomId = cleanRoomId(rawRoomId);
      const room = rooms.get(roomId);
      if (!room || room.hostId !== socket.id) return; // Only host has permission

      const targetMember = room.members.get(targetId);
      if (targetMember) {
        console.log(`[Room ${roomId}] Host kicked user ${targetMember.name} (${targetId})`);
        io.to(targetId).emit('force-kicked', {
          reason: 'Bạn đã bị Chủ phòng mời ra khỏi cuộc họp.'
        });
        room.members.delete(targetId);
        socket.to(roomId).emit('peer-left', {
          peerId: targetId,
          name: targetMember.name
        });
      }
    });

    // Clear Advisor Live Chat History
    socket.on('clear-advisor-chat', ({ roomId: rawRoomId }) => {
      const roomId = cleanRoomId(rawRoomId);
      const room = rooms.get(roomId);
      if (room) {
        room.advisorHistory = [];
        saveRoomData(roomId, room);
      }
      io.in(roomId).emit('advisor-chat-cleared');
    });

    // User leaves / disconnects
    socket.on('disconnecting', () => {
      for (const roomId of socket.rooms) {
        if (rooms.has(roomId)) {
          const room = rooms.get(roomId);
          if (room.waitingSockets) {
            room.waitingSockets.delete(socket.id);
          }
          const memberInfo = room.members.get(socket.id);
          room.members.delete(socket.id);

          // If the departing user was the host, pass host to the next member
          if (room.hostId === socket.id && room.members.size > 0) {
            const nextHost = room.members.values().next().value;
            if (nextHost) {
              room.hostId = nextHost.id;
              nextHost.isHost = true;
              nextHost.role = 'Chủ phòng';
              io.in(roomId).emit('host-changed', {
                hostId: nextHost.id,
                hostName: nextHost.name
              });
              console.log(`[Room ${roomId}] Host transferred to ${nextHost.name} (${nextHost.id})`);
            }
          }

          socket.to(roomId).emit('peer-left', {
            peerId: socket.id,
            name: memberInfo ? memberInfo.name : 'Thành viên'
          });

          if (room.members.size === 0) {
            room.ownerPresent = false;
            saveRoomData(roomId, room);
            // Keep room alive for 10 minutes so page refreshes or brief disconnects do not lose tasks/history
            if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
            room.cleanupTimer = setTimeout(() => {
              if (room.members.size === 0) {
                rooms.delete(roomId);
                console.log(`[Room ${roomId}] Empty room cleaned up after inactivity.`);
              }
            }, 10 * 60 * 1000);
          }
        }
      }
    });

    socket.on('disconnect', () => {
      console.log(`[Socket] Disconnected: ${socket.id}`);
    });
  });
};
