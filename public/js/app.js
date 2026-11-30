/**
 * TeamUp AI - Core Application Orchestrator
 */

document.addEventListener('DOMContentLoaded', async () => {
  // 1. Parse Room ID & User Info from URL or Authenticated Session
  function extractAndNormalizeRoomId() {
    const fullSearch = window.location.search || '';
    const urlParams = new URLSearchParams(fullSearch);
    let r = urlParams.get('room');

    if (!r && fullSearch.length > 1) {
      // Handles /room?nog-kkfd-kkh or /room?room-nog-kkfd-kkh or /room?room=nog-kkfd-kkh
      const firstParam = fullSearch.slice(1).split('&')[0];
      if (firstParam) {
        r = firstParam.replace(/^room=/, '');
      }
    }

    if (!r) r = 'teamup-dev-warroom';
    try {
      r = decodeURIComponent(r);
    } catch (e) {}

    // Normalize: lowercase, remove prefix "room-", keep only alphanumeric and hyphen
    r = r.trim().toLowerCase();
    r = r.replace(/^room-/, '');
    r = r.replace(/[^a-z0-9\-]/g, '');

    return r || 'teamup-dev-warroom';
  }

  const roomId = extractAndNormalizeRoomId();

  // 0. Enforce Login: Guests are blocked from room entry
  const rawToken = localStorage.getItem('teamup_token');
  let savedUser = null;
  try {
    const raw = localStorage.getItem('teamup_user');
    if (raw) savedUser = JSON.parse(raw);
  } catch (e) {}

  if (!rawToken || !savedUser || !savedUser.id || savedUser.id === 'usr_guest') {
    try {
      sessionStorage.setItem('teamup_intended_room', roomId);
    } catch (e) {}
    window.location.href = `/?auth=required&room=${encodeURIComponent(roomId)}`;
    return;
  }
  const urlParams = new URLSearchParams(window.location.search);
  const userName = urlParams.get('name') || savedUser.name;
  const userAvatar = savedUser.avatar || '';

  // Parse Initial Mic & Cam Preferences from Lobby (defaults: mic=true, cam=false)
  const urlMic = urlParams.get('mic');
  const urlCam = urlParams.get('cam');
  const sessionMic = sessionStorage.getItem('teamup_pref_mic');
  const sessionCam = sessionStorage.getItem('teamup_pref_cam');

  const initialMicOn = urlMic !== null ? (urlMic === '1' || urlMic === 'true') : (sessionMic !== null ? sessionMic === '1' : true);
  const initialCamOn = urlCam !== null ? (urlCam === '1' || urlCam === 'true') : (sessionCam !== null ? sessionCam === '1' : false);

  // Synchronize UI Control Buttons & Video/Avatar state across all views
  function syncControlButtons(isMicOn, isCamOn) {
    const btnMic = document.getElementById('btnMic');
    const tileMic = document.getElementById('tileMicIcon');
    const btnCam = document.getElementById('btnCam');
    const localVideo = document.getElementById('localVideo');
    const localAvatar = document.getElementById('localAvatar');

    if (btnMic) {
      if (isMicOn) {
        btnMic.classList.remove('active');
        btnMic.innerHTML = '<i class="fa-solid fa-microphone text-sm"></i>';
        btnMic.title = 'Tắt Micro';
        if (tileMic) tileMic.className = 'fa-solid fa-microphone text-[10px] text-slate-300 ml-1';
      } else {
        btnMic.classList.add('active');
        btnMic.innerHTML = '<i class="fa-solid fa-microphone-slash text-sm"></i>';
        btnMic.title = 'Bật Micro';
        if (tileMic) tileMic.className = 'fa-solid fa-microphone-slash text-[10px] text-rose-400 ml-1';
      }
    }

    if (btnCam) {
      if (isCamOn) {
        btnCam.classList.remove('active');
        btnCam.innerHTML = '<i class="fa-solid fa-video text-sm"></i>';
        btnCam.title = 'Tắt Camera';
        if (localVideo) {
          if (window.webrtc && window.webrtc.localStream) {
            localVideo.srcObject = window.webrtc.localStream;
          }
          localVideo.classList.remove('hidden');
          const isMirror = (window.settings && window.settings.isMirrorCam) ? window.settings.isMirrorCam() : (localStorage.getItem('teamup_mirror_cam') !== 'false');
          if (isMirror) localVideo.classList.add('-scale-x-100');
          else localVideo.classList.remove('-scale-x-100');
        }
        if (localAvatar) localAvatar.classList.add('hidden');
      } else {
        btnCam.classList.add('active');
        btnCam.innerHTML = '<i class="fa-solid fa-video-slash text-sm"></i>';
        btnCam.title = 'Bật Camera';
        if (localVideo) localVideo.classList.add('hidden');
        if (localAvatar) localAvatar.classList.remove('hidden');
      }
    }
  }

  // Pre-sync UI immediately so button displays in exact correct state with zero lag
  syncControlButtons(initialMicOn, initialCamOn);

  // Synchronize clean canonical URL in browser address bar without reloading
  try {
    const canonicalUrl = `${window.location.origin}/room?room=${encodeURIComponent(roomId)}&name=${encodeURIComponent(userName)}`;
    if (window.location.href !== canonicalUrl) {
      window.history.replaceState(null, '', canonicalUrl);
    }
  } catch (e) {}

  const roomTitleEl = document.getElementById('roomTitleDisplay');
  if (roomTitleEl) roomTitleEl.innerText = roomId;

  const bottomCodeEl = document.getElementById('bottomMeetingCode');
  if (bottomCodeEl) bottomCodeEl.innerText = roomId;

  // Helper: Initials calculation (e.g. "Đức Nguyễn" -> "ĐN")
  function getInitials(name) {
    if (!name) return 'TU';
    const clean = name.replace(/\(.*?\)/g, '').trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'TU';
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  // Single Source of Truth for Deterministic, Standardized Avatar Colors
  const avatarColorPalette = [
    { bg: '#1a73e8', text: '#ffffff' }, // Google Blue
    { bg: '#0d9488', text: '#ffffff' }, // Teal
    { bg: '#7c3aed', text: '#ffffff' }, // Violet / Purple
    { bg: '#ea580c', text: '#ffffff' }, // Orange
    { bg: '#059669', text: '#ffffff' }, // Emerald
    { bg: '#d97706', text: '#ffffff' }, // Amber
    { bg: '#2563eb', text: '#ffffff' }, // Royal Blue
    { bg: '#4f46e5', text: '#ffffff' }, // Indigo
    { bg: '#0891b2', text: '#ffffff' }  // Cyan
  ];

  function getUserAvatarColor(identifier) {
    if (!identifier) return avatarColorPalette[0];
    let hash = 0;
    const str = String(identifier).trim().toLowerCase();
    for (let i = 0; i < str.length; i++) {
      hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    const idx = Math.abs(hash) % avatarColorPalette.length;
    return avatarColorPalette[idx];
  }

  // Update Local User Tile in UI
  const localAvatarBadge = document.getElementById('localAvatarBadge');
  if (localAvatarBadge) {
    if (userAvatar) {
      localAvatarBadge.style.backgroundColor = 'transparent';
      localAvatarBadge.innerHTML = `<img src="${userAvatar}" alt="${userName}" class="w-full h-full object-cover rounded-full">`;
    } else {
      const myColor = getUserAvatarColor(userName);
      localAvatarBadge.style.backgroundColor = myColor.bg;
      localAvatarBadge.style.color = myColor.text;
      localAvatarBadge.innerHTML = `<span id="localInitials">${getInitials(userName)}</span>`;
    }
  }

  let isCurrentHost = false;
  let currentHostId = null;

  const localUserTagEl = document.getElementById('localUserTag');
  if (localUserTagEl) localUserTagEl.innerHTML = `<span class="font-medium">${userName} (Bạn)</span> <span class="px-1.5 py-0.5 rounded text-[10px] bg-slate-700/60 text-slate-300 border border-slate-600/40">Thành viên</span>`;

  // 2. Connect to Socket.io Signaling Server
  const socket = io();

  // 3. Initialize Modules
  const settings = new SettingsManager();
  window.settings = settings;

  const copilot = new CopilotEngine();
  window.copilot = copilot;

  const kanban = new KanbanBoard(socket, roomId, 'cardsContainer');
  window.kanban = kanban;

  // 4. Remote Peers & Streams Manager
  const videoStage = document.getElementById('videoStage');
  const copilotTile = document.getElementById('copilotTile');
  const remoteTiles = new Map(); // peerId -> element
  const peerMetadata = new Map(); // peerId -> { id, name, role }

  // Callback when local speaking state changes
  const onSpeakingChange = (target, isSpeaking) => {
    if (target === 'local') {
      const localTile = document.getElementById('localTile');
      if (localTile) {
        localTile.classList.toggle('is-speaking', isSpeaking);
      }
    }
  };

  let pinnedTileId = null; // null | 'local' | peerId
  let isAutoPinned = false; // true if auto-activated due to >= 5 participants

  function getAllTileElements() {
    const list = [];
    const local = document.getElementById('localTile');
    if (local) list.push({ id: 'local', el: local });
    remoteTiles.forEach((tile, id) => {
      if (tile) list.push({ id, el: tile });
    });
    return list;
  }

  window.handleTileClick = function(id, event) {
    if (event.target.closest('button') || event.target.closest('.tile-dropdown-menu')) {
      return;
    }
    closeAllTileMenus();
    const allTiles = getAllTileElements();
    if (pinnedTileId === id) {
      if (allTiles.length < 5) {
        isAutoPinned = false;
        setPinnedTile(null);
      }
    } else {
      isAutoPinned = false;
      setPinnedTile(id, false);
    }
  };

  window.togglePinTile = function(id, event) {
    if (event) {
      event.stopPropagation();
    }
    closeAllTileMenus();
    const allTiles = getAllTileElements();
    if (pinnedTileId === id) {
      if (allTiles.length < 5) {
        isAutoPinned = false;
        setPinnedTile(null);
      }
    } else {
      isAutoPinned = false;
      setPinnedTile(id, false);
    }
  };

  window.toggleTileMenu = function(id, event) {
    if (event) {
      event.stopPropagation();
    }
    const menu = document.getElementById(`tileMenu-${id}`);
    const isOpen = menu && !menu.classList.contains('hidden');
    closeAllTileMenus();
    if (menu && !isOpen) {
      menu.classList.remove('hidden');
    }
  };

  window.closeAllTileMenus = function() {
    document.querySelectorAll('.tile-dropdown-menu').forEach(m => m.classList.add('hidden'));
  };

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.tile-actions')) {
      closeAllTileMenus();
    }
  });

  function setPinnedTile(targetId, isAuto = false) {
    const spotlightArea = document.getElementById('spotlightArea');
    const filmstripTrack = document.getElementById('filmstripTrack');
    if (!videoStage || !spotlightArea || !filmstripTrack) return;

    pinnedTileId = targetId;
    isAutoPinned = isAuto;
    const allTiles = getAllTileElements();

    if (!pinnedTileId) {
      // Revert to normal grid mode
      videoStage.classList.remove('has-pinned');
      spotlightArea.classList.add('hidden');
      filmstripTrack.classList.add('hidden');

      allTiles.forEach(({ el }) => {
        el.classList.remove('is-pinned', 'filmstrip-tile');
        videoStage.appendChild(el);
      });

      allTiles.forEach(({ id }) => {
        const badge = document.getElementById(`pinBadge-${id}`);
        if (badge) badge.classList.add('hidden');
        const pinBtn = document.getElementById(`pinBtn-${id}`);
        if (pinBtn) {
          pinBtn.classList.remove('bg-[#1a73e8]', 'text-white');
          pinBtn.title = 'Ghim lên màn hình chính';
        }
        const menu = document.getElementById(`tileMenu-${id}`);
        if (menu) {
          const txt = menu.querySelector('.pin-menu-text');
          if (txt) txt.textContent = 'Ghim màn hình';
        }
      });

      updateVideoGridLayout();
    } else {
      // Pinned / Spotlight mode
      videoStage.classList.remove('grid-1', 'grid-2', 'grid-4', 'grid-multi');
      videoStage.classList.add('has-pinned');
      spotlightArea.classList.remove('hidden');
      filmstripTrack.classList.remove('hidden');

      allTiles.forEach(({ id, el }) => {
        const badge = document.getElementById(`pinBadge-${id}`);
        const pinBtn = document.getElementById(`pinBtn-${id}`);
        const menu = document.getElementById(`tileMenu-${id}`);
        const menuTxt = menu ? menu.querySelector('.pin-menu-text') : null;

        if (id === pinnedTileId) {
          // Spotlight element
          el.classList.add('is-pinned');
          el.classList.remove('filmstrip-tile');
          spotlightArea.appendChild(el);

          if (badge) badge.classList.remove('hidden');
          if (pinBtn) {
            pinBtn.classList.add('bg-[#1a73e8]', 'text-white');
            pinBtn.title = 'Bỏ ghim khỏi màn hình chính';
          }
          if (menuTxt) menuTxt.textContent = 'Bỏ ghim màn hình';
        } else {
          // Filmstrip thumbnail element
          el.classList.remove('is-pinned');
          el.classList.add('filmstrip-tile');
          filmstripTrack.appendChild(el);

          if (badge) badge.classList.add('hidden');
          if (pinBtn) {
            pinBtn.classList.remove('bg-[#1a73e8]', 'text-white');
            pinBtn.title = 'Ghim lên màn hình chính';
          }
          if (menuTxt) menuTxt.textContent = 'Ghim màn hình';
        }
      });
    }

    // Preserve uninterrupted WebRTC video playback across DOM moves
    allTiles.forEach(({ el }) => {
      const v = el.querySelector('video');
      if (v && v.srcObject) {
        v.play().catch(() => {});
      }
    });
  }

  function updateVideoGridLayout() {
    if (!videoStage) return;
    const allTiles = getAllTileElements();
    const count = allTiles.length;

    // Rule: Khi có từ 5 người trở lên, tự động thu vào 1 bên hàng nhỏ và 1 người hiện chính
    if (count >= 5) {
      if (!pinnedTileId) {
        const defaultPin = (remoteTiles.size > 0 ? remoteTiles.keys().next().value : 'local');
        setPinnedTile(defaultPin, true);
        return;
      }
    } else {
      // Khi số người <= 4: nếu trước đó đang ở chế độ auto-pinned thì tự động mở lại lưới
      if (pinnedTileId && isAutoPinned) {
        setPinnedTile(null);
        return;
      }
    }

    if (pinnedTileId) return;

    videoStage.classList.remove('grid-1', 'grid-2', 'grid-4', 'grid-multi', 'has-pinned');
    if (count <= 1) {
      videoStage.classList.add('grid-1');
    } else if (count === 2) {
      videoStage.classList.add('grid-2');
    } else if (count <= 4) {
      videoStage.classList.add('grid-4');
    } else {
      videoStage.classList.add('grid-multi');
    }
  }

  function ensurePeerTile(peerId, stream = null) {
    let tile = remoteTiles.get(peerId);
    const info = peerMetadata.get(peerId) || { name: `Thành viên (${peerId.slice(0, 5)})`, role: 'Thành viên', avatar: '', isCamOn: false, isMicOn: true };
    const initials = getInitials(info.name);
    const peerColor = getUserAvatarColor(info.name);
    const isPeerHost = (peerId === currentHostId) || (info && !!info.isHost);
    const roleBadgeHtml = isPeerHost
      ? `<span class="px-2 py-0.5 rounded font-mono text-[10px] border border-amber-500/40 bg-amber-500/15 text-amber-300 font-semibold flex items-center gap-1 shadow-sm">Chủ phòng</span>`
      : `<span class="px-2 py-0.5 rounded font-mono text-[10px] border border-[#3c4043] bg-white/5 text-slate-300">Thành viên</span>`;

    const avatarCircle = info.avatar
      ? `<div class="w-28 h-28 md:w-32 md:h-32 rounded-full flex items-center justify-center text-3xl font-bold text-white shadow-2xl ring-4 ring-white/10 overflow-hidden"><img src="${info.avatar}" alt="${info.name}" class="w-full h-full object-cover rounded-full"></div>`
      : `<div class="w-28 h-28 md:w-32 md:h-32 rounded-full flex items-center justify-center text-3xl font-bold text-white shadow-2xl ring-4 ring-white/10" style="background-color: ${peerColor.bg}; color: ${peerColor.text};">${initials}</div>`;

    if (!tile) {
      tile = document.createElement('div');
      tile.className = 'tile group relative';
      tile.id = `peer-tile-${peerId}`;
      tile.setAttribute('onclick', `handleTileClick('${peerId}', event)`);
      tile.innerHTML = `
        <video autoplay playsinline class="w-full h-full object-cover hidden"></video>

        <!-- Tile Action Controls (Pin & 3-Dots Menu) -->
        <div class="tile-actions absolute top-2.5 right-2.5 flex items-center gap-1.5 opacity-90 sm:opacity-0 group-hover:opacity-100 transition duration-150 z-30">
          <button id="pinBtn-${peerId}" onclick="togglePinTile('${peerId}', event)" title="Ghim lên màn hình chính" class="pin-toggle-btn w-8 h-8 rounded-full bg-black/70 hover:bg-[#1a73e8] text-white flex items-center justify-center text-xs backdrop-blur shadow transition">
            <i class="fa-solid fa-thumbtack"></i>
          </button>
          <button onclick="toggleTileMenu('${peerId}', event)" title="Tùy chọn khác" class="w-8 h-8 rounded-full bg-black/70 hover:bg-slate-700 text-white flex items-center justify-center text-xs backdrop-blur shadow transition">
            <i class="fa-solid fa-ellipsis-vertical"></i>
          </button>
          <!-- Dropdown Menu -->
          <div id="tileMenu-${peerId}" class="tile-dropdown-menu hidden absolute right-0 top-10 w-48 rounded-xl border border-[#3c4043] bg-[#202124] shadow-2xl py-1.5 z-40 text-xs">
            <button onclick="togglePinTile('${peerId}', event)" class="w-full px-3 py-2 text-left hover:bg-white/10 flex items-center gap-2 text-slate-200">
              <i class="pin-menu-icon fa-solid fa-thumbtack w-4 text-[#8ab4f8]"></i>
              <span class="pin-menu-text">Ghim màn hình</span>
            </button>
            ${isCurrentHost ? `
              <div class="my-1 border-t border-[#3c4043]"></div>
              <button onclick="hostMuteMember('${peerId}'); closeAllTileMenus(); event.stopPropagation();" class="w-full px-3 py-2 text-left hover:bg-white/10 flex items-center gap-2 text-amber-400">
                <i class="fa-solid fa-microphone-slash w-4"></i>
                <span>Tắt mic thành viên</span>
              </button>
              <button onclick="hostKickMember('${peerId}', '${info.name}'); closeAllTileMenus(); event.stopPropagation();" class="w-full px-3 py-2 text-left hover:bg-white/10 flex items-center gap-2 text-rose-400">
                <i class="fa-solid fa-user-xmark w-4"></i>
                <span>Mời ra khỏi phòng</span>
              </button>
            ` : ''}
          </div>
        </div>

        <!-- Pinned Badge Indicator -->
        <div id="pinBadge-${peerId}" class="pin-badge hidden absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1a73e8]/90 text-white text-[11px] font-semibold shadow-md backdrop-blur z-20">
          <i class="fa-solid fa-thumbtack text-[10px]"></i>
          <span>Đang ghim</span>
        </div>

        <div class="peer-avatar flex flex-col items-center justify-center gap-2">
          ${avatarCircle}
          <div class="peer-role-badge flex items-center gap-1.5 text-xs">
            ${roleBadgeHtml}
          </div>
        </div>

        <div class="tile-name-tag absolute bottom-3 left-3 flex items-center gap-2 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md text-xs text-white">
          <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
          <span class="peer-name">${info.name}</span>
          <i class="peer-mic-icon fa-solid fa-microphone text-[10px] text-slate-300 ml-1"></i>
        </div>
      `;

      if (pinnedTileId) {
        const filmstripTrack = document.getElementById('filmstripTrack');
        if (filmstripTrack) {
          tile.classList.add('filmstrip-tile');
          filmstripTrack.appendChild(tile);
        } else {
          videoStage.appendChild(tile);
        }
      } else {
        videoStage.appendChild(tile);
        updateVideoGridLayout();
      }
      remoteTiles.set(peerId, tile);
    } else {
      const nameEl = tile.querySelector('.peer-name');
      if (nameEl) nameEl.innerText = info.name;
      const roleBadgeEl = tile.querySelector('.peer-role-badge');
      if (roleBadgeEl) roleBadgeEl.innerHTML = roleBadgeHtml;
    }

    if (stream) {
      const video = tile.querySelector('video');
      const avatar = tile.querySelector('.peer-avatar');
      if (video) {
        video.srcObject = stream;
        const isCamOn = !!info.isCamOn;
        if (isCamOn) {
          video.classList.remove('hidden');
          if (avatar) avatar.classList.add('hidden');
        } else {
          video.classList.add('hidden');
          if (avatar) avatar.classList.remove('hidden');
        }
      }
    }

    return tile;
  }

  function removePeerTile(peerId) {
    const tile = remoteTiles.get(peerId);
    if (tile) {
      tile.remove();
      remoteTiles.delete(peerId);
      if (pinnedTileId === peerId) {
        setPinnedTile(null);
      } else if (!pinnedTileId) {
        updateVideoGridLayout();
      }
    }
  }

  const onStreamUpdate = (action, peerId, stream) => {
    if (action === 'add') {
      ensurePeerTile(peerId, stream);
    } else if (action === 'remove') {
      removePeerTile(peerId);
      peerMetadata.delete(peerId);
      updateMembersList();
    }
  };

  // 5. Initialize WebRTC Manager with initial preferences
  const webrtc = new WebRTCManager(socket, roomId, userName, onStreamUpdate, onSpeakingChange);
  window.webrtc = webrtc;
  await webrtc.initLocalStream(initialMicOn, initialCamOn);
  syncControlButtons(webrtc.isMicOn, webrtc.isCamOn);
  updateVideoGridLayout();

  // Host Waiting Room DOM elements
  const hostWaitingOverlay = document.getElementById('hostWaitingOverlay');
  const waitingHostNameEl = document.getElementById('waitingHostName');

  function handleRoomAdmitted(data) {
    if (hostWaitingOverlay) hostWaitingOverlay.classList.add('hidden');
    const { yourId, isHost, hostId, peers, advisorHistory } = data;
    isCurrentHost = !!isHost;
    currentHostId = hostId;

    // Update local user tag with Host badge
    if (localUserTagEl) {
      const hostPill = isCurrentHost
        ? '<span class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">Chủ phòng</span>'
        : '<span class="px-1.5 py-0.5 rounded text-[10px] bg-slate-700/60 text-slate-300 border border-slate-600/40">Thành viên</span>';
      localUserTagEl.innerHTML = `<span class="font-medium">${userName} (Bạn)</span> ${hostPill}`;
    }

    if (peers) {
      peers.forEach(p => {
        peerMetadata.set(p.id, p);
        ensurePeerTile(p.id, null);
      });
    }
    updateMembersList();

    // Đồng bộ toàn bộ lịch sử Cố Vấn AI cho thành viên mới vào phòng
    if (advisorHistory && advisorHistory.length > 0) {
      setTimeout(() => {
        advisorHistory.forEach(item => {
          if (typeof renderAdvisorMessage === 'function') {
            renderAdvisorMessage(item);
          }
        });
      }, 100);
    }
  }

  // Socket: User Metadata & Speaking/Camera Synchronization
  socket.on('room-joined', (data) => {
    handleRoomAdmitted(data);
  });

  // Host Absent Shield: Put user into Waiting Room
  socket.on('waiting-for-host', (data) => {
    console.log('[Room Shield] Waiting for Host to join...', data);
    if (hostWaitingOverlay) {
      hostWaitingOverlay.classList.remove('hidden');
    }
    if (waitingHostNameEl && data.ownerName) {
      waitingHostNameEl.innerText = data.ownerName;
    }
    if (webrtc) {
      webrtc.setMic(false);
    }
  });

  // Auto-admit when Host arrives
  socket.on('room-unlocked', (data) => {
    console.log('[Room Shield] Host joined! Admitting to room...', data);
    handleRoomAdmitted(data);
    if (webrtc && initialMicOn) {
      webrtc.setMic(true);
    }
    syncControlButtons(webrtc ? webrtc.isMicOn : initialMicOn, webrtc ? webrtc.isCamOn : initialCamOn);

    if (data.deadline && deadlineTextEl) {
      deadlineTextEl.innerText = data.deadline;
      localStorage.setItem(`teamup_deadline_${roomId}`, data.deadline);
    }
  });

  // Host Action: You were remotely muted by the Host
  socket.on('force-mute', () => {
    if (webrtc) webrtc.setMic(false);
    syncControlButtons(false, webrtc ? webrtc.isCamOn : false);
    alert('🔇 Bạn đã bị Chủ phòng tắt mic.');
  });

  // Host Action: You were kicked by the Host
  socket.on('force-kicked', ({ reason }) => {
    alert(reason || '⚠️ Bạn đã bị Chủ phòng mời ra khỏi cuộc họp.');
    window.location.href = '/';
  });

  // Host transfer notification
  socket.on('host-changed', ({ hostId, hostName }) => {
    currentHostId = hostId;
    isCurrentHost = (socket.id === hostId);
    if (localUserTagEl) {
      const hostPill = isCurrentHost
        ? '<span class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">Chủ phòng</span>'
        : '<span class="px-1.5 py-0.5 rounded text-[10px] bg-slate-700/60 text-slate-300 border border-slate-600/40">Thành viên</span>';
      localUserTagEl.innerHTML = `<span class="font-medium">${userName} (Bạn)</span> ${hostPill}`;
    }

    peerMetadata.forEach((info, pid) => {
      info.isHost = (pid === hostId);
      info.role = info.isHost ? 'Chủ phòng' : 'Thành viên';
      ensurePeerTile(pid, null);
    });

    updateMembersList();
    alert(`Quyền Chủ phòng đã được chuyển giao cho ${isCurrentHost ? 'bạn' : hostName}.`);
  });

  socket.on('peer-joined', (peer) => {
    peerMetadata.set(peer.id, peer);
    ensurePeerTile(peer.id, null);
    updateMembersList();
  });

  socket.on('peer-left', ({ peerId }) => {
    removePeerTile(peerId);
    peerMetadata.delete(peerId);
    updateMembersList();
  });

  // Real-Time Active Speaker Visual Indicator
  socket.on('peer-speaking-state', ({ peerId, isSpeaking }) => {
    const tile = document.getElementById(`peer-tile-${peerId}`);
    if (tile) {
      tile.classList.toggle('is-speaking', !!isSpeaking);
    }
  });

  // Real-Time Peer Camera Toggle Synchronization
  socket.on('peer-cam-state', ({ peerId, isCamOn }) => {
    const info = peerMetadata.get(peerId);
    if (info) info.isCamOn = !!isCamOn;

    const tile = document.getElementById(`peer-tile-${peerId}`);
    if (tile) {
      const video = tile.querySelector('video');
      const avatar = tile.querySelector('.peer-avatar');
      if (isCamOn) {
        if (video) video.classList.remove('hidden');
        if (avatar) avatar.classList.add('hidden');
      } else {
        if (video) video.classList.add('hidden');
        if (avatar) avatar.classList.remove('hidden');
      }
    }
  });

  // Real-Time Peer Microphone Toggle Synchronization
  socket.on('peer-mic-state', ({ peerId, isMicOn }) => {
    const tile = document.getElementById(`peer-tile-${peerId}`);
    if (tile) {
      const micIcon = tile.querySelector('.peer-mic-icon');
      if (micIcon) {
        micIcon.className = isMicOn
          ? 'peer-mic-icon fa-solid fa-microphone text-[10px] text-slate-300 ml-1'
          : 'peer-mic-icon fa-solid fa-microphone-slash text-[10px] text-rose-400 ml-1';
      }
    }
  });

  // Join Room with initial mic & camera status and verified identity
  function emitJoinRoom() {
    socket.emit('join-room', {
      roomId,
      userId: savedUser ? savedUser.id : '',
      userEmail: savedUser ? savedUser.email : '',
      userName,
      userAvatar,
      isCamOn: webrtc ? webrtc.isCamOn : initialCamOn,
      isMicOn: webrtc ? webrtc.isMicOn : initialMicOn
    });
    updateMembersList();
  }

  // Initial Join
  emitJoinRoom();

  // Auto re-join room whenever socket connects or reconnects (e.g. server restart, network toggle)
  socket.on('connect', () => {
    console.log('[Socket] (Re)connected with socket id:', socket.id);
    emitJoinRoom();
  });

  // 6. Header Clock
  setInterval(() => {
    const now = new Date();
    const clock = document.getElementById('meetingClock');
    if (clock) {
      clock.innerText = 
        now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
    }
  }, 1000);

  // 7. Sprint Deadline & Progress Tracker (Lựa chọn 2 - Modal & Date Picker)
  const savedDeadline = localStorage.getItem(`teamup_deadline_${roomId}`) || 'Hạn nộp: Còn 5 ngày';
  const deadlineTextEl = document.getElementById('sprintDeadlineText');
  const deadlineMobileEl = document.getElementById('sprintDeadlineMobileText');
  if (deadlineTextEl) deadlineTextEl.innerText = savedDeadline;
  if (deadlineMobileEl) {
    deadlineMobileEl.innerText = savedDeadline.includes('Còn ') ? savedDeadline.split('Còn ')[1].split(' (')[0] : '5 ngày';
  }

  // Helper to format remaining days from date string YYYY-MM-DD
  function getRemainingDaysInfo(targetDateStr) {
    if (!targetDateStr) return { text: 'Còn 5 ngày', diffDays: 5 };
    const parts = targetDateStr.split('-');
    if (parts.length !== 3) return { text: 'Còn 5 ngày', diffDays: 5 };

    const target = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const diffTime = target.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    const day = parts[2].padStart(2, '0');
    const month = parts[1].padStart(2, '0');

    if (diffDays === 0) {
      return { text: `Hôm nay là hạn chót (${day}/${month})`, diffDays };
    } else if (diffDays === 1) {
      return { text: `Còn 1 ngày mai (${day}/${month})`, diffDays };
    } else if (diffDays > 1) {
      return { text: `Còn ${diffDays} ngày (${day}/${month})`, diffDays };
    } else {
      return { text: `Đã quá hạn ${Math.abs(diffDays)} ngày (${day}/${month})`, diffDays };
    }
  }

  window.calculateRemainingDays = function() {
    const inputDate = document.getElementById('inputSprintDate');
    const previewEl = document.getElementById('sprintRemainingPreview');
    if (!inputDate || !previewEl) return;

    if (!inputDate.value) {
      previewEl.innerText = 'Vui lòng chọn một ngày hạn chót trên lịch.';
      previewEl.className = 'text-[11px] text-slate-400 font-medium pl-1';
      return;
    }

    const info = getRemainingDaysInfo(inputDate.value);
    if (info.diffDays < 0) {
      previewEl.innerText = `⚠️ ${info.text}`;
      previewEl.className = 'text-[11px] text-rose-400 font-medium pl-1';
    } else if (info.diffDays <= 2) {
      previewEl.innerText = `🔥 Gấp: ${info.text}`;
      previewEl.className = 'text-[11px] text-orange-400 font-medium pl-1';
    } else {
      previewEl.innerText = `✅ Dự kiến: ${info.text}`;
      previewEl.className = 'text-[11px] text-emerald-400 font-medium pl-1';
    }
  };

  window.setQuickSprintDays = function(days) {
    const target = new Date();
    target.setDate(target.getDate() + days);
    const yyyy = target.getFullYear();
    const mm = String(target.getMonth() + 1).padStart(2, '0');
    const dd = String(target.getDate()).padStart(2, '0');
    const dateStr = `${yyyy}-${mm}-${dd}`;

    const inputDate = document.getElementById('inputSprintDate');
    if (inputDate) {
      inputDate.value = dateStr;
      window.calculateRemainingDays();
    }
  };

  window.openSprintDeadlineModal = function() {
    const modal = document.getElementById('sprintDeadlineModal');
    if (!modal) return;

    const inputDate = document.getElementById('inputSprintDate');
    const inputGoal = document.getElementById('inputSprintGoal');

    // Retrieve saved date & goal or default to +5 days
    let savedDate = localStorage.getItem(`teamup_deadline_date_${roomId}`);
    if (!savedDate) {
      const defaultTarget = new Date();
      defaultTarget.setDate(defaultTarget.getDate() + 5);
      savedDate = `${defaultTarget.getFullYear()}-${String(defaultTarget.getMonth() + 1).padStart(2, '0')}-${String(defaultTarget.getDate()).padStart(2, '0')}`;
    }

    if (inputDate) inputDate.value = savedDate;
    if (inputGoal) inputGoal.value = localStorage.getItem(`teamup_deadline_goal_${roomId}`) || '';

    window.calculateRemainingDays();
    modal.classList.remove('hidden');
  };

  window.closeSprintDeadlineModal = function() {
    const modal = document.getElementById('sprintDeadlineModal');
    if (modal) modal.classList.add('hidden');
  };

  window.saveSprintDeadlineModal = function() {
    const inputDate = document.getElementById('inputSprintDate');
    const inputGoal = document.getElementById('inputSprintGoal');

    if (!inputDate || !inputDate.value) {
      alert('Vui lòng chọn ngày hạn chót.');
      return;
    }

    const dateVal = inputDate.value;
    const goalVal = inputGoal ? inputGoal.value.trim() : '';
    const info = getRemainingDaysInfo(dateVal);

    const formattedText = goalVal 
      ? `${goalVal}: ${info.text}`
      : `Hạn nộp: ${info.text}`;

    if (deadlineTextEl) deadlineTextEl.innerText = formattedText;
    const deadlineMobileEl = document.getElementById('sprintDeadlineMobileText');
    if (deadlineMobileEl) {
      deadlineMobileEl.innerText = info.diffDays >= 0 ? `${info.diffDays} ngày` : 'Quá hạn';
    }

    localStorage.setItem(`teamup_deadline_${roomId}`, formattedText);
    localStorage.setItem(`teamup_deadline_date_${roomId}`, dateVal);
    localStorage.setItem(`teamup_deadline_goal_${roomId}`, goalVal);

    socket.emit('sync-deadline', { roomId, deadline: formattedText, date: dateVal, goal: goalVal });
    window.closeSprintDeadlineModal();
  };

  // Keep promptSprintDeadline as an alias so any existing caller still works
  window.promptSprintDeadline = window.openSprintDeadlineModal;

  socket.on('deadline-updated', ({ deadline, date, goal }) => {
    if (deadline && deadlineTextEl) {
      deadlineTextEl.innerText = deadline;
      const deadlineMobileEl = document.getElementById('sprintDeadlineMobileText');
      if (deadlineMobileEl) {
        deadlineMobileEl.innerText = deadline.includes('Còn ') ? deadline.split('Còn ')[1].split(' (')[0] : '5 ngày';
      }
      localStorage.setItem(`teamup_deadline_${roomId}`, deadline);
      if (date) localStorage.setItem(`teamup_deadline_date_${roomId}`, date);
      if (goal) localStorage.setItem(`teamup_deadline_goal_${roomId}`, goal);
    }
  });

  // Backward compatibility / optional sync
  socket.on('room-joined', (data) => {
    if (data.deadline && deadlineTextEl) {
      deadlineTextEl.innerText = data.deadline;
      localStorage.setItem(`teamup_deadline_${roomId}`, data.deadline);
    }
  });

  // 8. Meeting Control Buttons (Mic, Cam, Screen, Reaction)
  window.toggleMic = function() {
    const isOn = webrtc.toggleMic();
    syncControlButtons(isOn, webrtc.isCamOn);
  };

  window.toggleCam = async function() {
    const res = await webrtc.toggleCam();
    syncControlButtons(webrtc.isMicOn, res.isCamOn);
  };

  window.toggleScreenShare = async function() {
    const btn = document.getElementById('btnScreen');
    const localVideo = document.getElementById('localVideo');
    const localAvatar = document.getElementById('localAvatar');

    const res = await webrtc.toggleScreenShare();
    if (res.isSharing) {
      btn.classList.add('accent');
      if (localVideo) {
        localVideo.srcObject = res.stream;
        localVideo.classList.remove('hidden', '-scale-x-100');
      }
      if (localAvatar) localAvatar.classList.add('hidden');
      setPinnedTile('local');

      // Sync UI when user stops sharing via native browser bar on Mobile / Desktop
      const track = res.stream && res.stream.getVideoTracks()[0];
      if (track) {
        track.addEventListener('ended', () => {
          btn.classList.remove('accent');
          if (!webrtc.isCamOn) {
            if (localVideo) localVideo.classList.add('hidden');
            if (localAvatar) localAvatar.classList.remove('hidden');
          } else {
            if (localVideo) {
              localVideo.srcObject = webrtc.localStream;
              if (settings.isMirrorCam()) localVideo.classList.add('-scale-x-100');
            }
          }
          if (pinnedTileId === 'local') {
            setPinnedTile(null);
          }
        });
      }
    } else {
      btn.classList.remove('accent');
      if (!webrtc.isCamOn) {
        if (localVideo) localVideo.classList.add('hidden');
        if (localAvatar) localAvatar.classList.remove('hidden');
      } else {
        if (localVideo) {
          localVideo.srcObject = webrtc.localStream;
          if (settings.isMirrorCam()) localVideo.classList.add('-scale-x-100');
        }
      }
      if (pinnedTileId === 'local') {
        setPinnedTile(null);
      }
    }
  };

  window.toggleReactionMenu = function() {
    const menu = document.getElementById('reactionMenu');
    if (menu) menu.classList.toggle('hidden');
  };

  window.sendReaction = function(emoji) {
    const menu = document.getElementById('reactionMenu');
    if (menu) menu.classList.add('hidden');

    socket.emit('send-reaction', { roomId, emoji, senderName: userName });
    renderReaction(emoji);
  };

  function renderReaction(emoji) {
    const el = document.createElement('div');
    el.className = 'floating-reaction';
    el.innerText = emoji;
    videoStage.appendChild(el);
    setTimeout(() => el.remove(), 2000);
  }

  socket.on('reaction-received', ({ emoji }) => {
    renderReaction(emoji);
  });

  // 9. Side Panel Drawer & Tabs (Kanban / In-call Chat / Members)
  let sidePanelOpen = true;
  let currentActiveTab = 'kanban';
  let unreadChatCount = 0;

  function updateChatBadge() {
    const badgeTab = document.getElementById('chatUnreadBadge');
    const badgeBottom = document.getElementById('bottomChatUnreadBadge');
    if (unreadChatCount > 0) {
      const displayCount = unreadChatCount > 99 ? '99+' : unreadChatCount;
      if (badgeTab) {
        badgeTab.innerText = displayCount;
        badgeTab.classList.remove('hidden');
      }
      if (badgeBottom) {
        badgeBottom.innerText = displayCount;
        badgeBottom.classList.remove('hidden');
      }
    } else {
      if (badgeTab) badgeTab.classList.add('hidden');
      if (badgeBottom) badgeBottom.classList.add('hidden');
    }
  }

  function clearChatBadge() {
    unreadChatCount = 0;
    updateChatBadge();
  }

  window.toggleSidePanel = function() {
    sidePanelOpen = !sidePanelOpen;
    const panel = document.getElementById('sidePanel');
    if (panel) {
      if (sidePanelOpen) {
        panel.classList.remove('hidden');
        if (currentActiveTab === 'chat') clearChatBadge();
      } else {
        panel.classList.add('hidden');
      }
    }
    updateSidePanelButtonStates();
  };

  window.openSideTab = function(tab) {
    const panel = document.getElementById('sidePanel');
    if (panel) {
      if (!sidePanelOpen || currentActiveTab !== tab) {
        panel.classList.remove('hidden');
        sidePanelOpen = true;
      } else {
        panel.classList.add('hidden');
        sidePanelOpen = false;
      }
    }
    setSideTab(tab);
    if (tab === 'chat' && sidePanelOpen) clearChatBadge();
    updateSidePanelButtonStates();
  };

  function updateSidePanelButtonStates() {
    const btnSidePanel = document.getElementById('btnSidePanelToggle');
    if (btnSidePanel) {
      if (sidePanelOpen) {
        btnSidePanel.classList.add('accent');
      } else {
        btnSidePanel.classList.remove('accent');
      }
    }
  }

  window.setSideTab = function(tab) {
    currentActiveTab = tab;
    ['ai', 'kanban', 'chat', 'members'].forEach(t => {
      const panel = document.getElementById(`panel-${t}`);
      const btn = document.getElementById(`tabBtn-${t}`);
      if (panel && btn) {
        if (t === tab) {
          panel.classList.remove('hidden');
          btn.className = 'flex-1 py-2.5 px-2 font-medium border-b-2 border-primary-var text-primary-var flex items-center justify-center gap-1.5 relative shrink-0';
        } else {
          panel.classList.add('hidden');
          btn.className = 'flex-1 py-2.5 px-2 font-medium border-b-2 border-transparent text-slate-400 hover:text-slate-200 flex items-center justify-center gap-1.5 relative shrink-0';
        }
      }
    });
    if (tab === 'chat') clearChatBadge();
    if (tab === 'members') updateMembersList();
    updateSidePanelButtonStates();
  };

  // Chat message send & receive
  window.sendChatMessage = function() {
    const input = document.getElementById('chatInputText');
    const msg = input ? input.value.trim() : '';
    if (!msg) return;
    socket.emit('send-chat', {
      roomId,
      message: msg,
      senderName: userName,
      senderAvatar: userAvatar,
      senderRole: isCurrentHost ? 'Chủ phòng' : 'Thành viên'
    });
    input.value = '';
    input.focus();
  };

  function formatDisplayTime(item) {
    if (item && item.createdAt) {
      try {
        return new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      } catch (e) {}
    }
    if (item && item.timestamp) {
      if (typeof item.timestamp === 'number') {
        try {
          return new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        } catch (e) {}
      }
      return item.timestamp;
    }
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  socket.on('chat-received', (item) => {
    const container = document.getElementById('chatMessagesContainer');
    if (!container) return;
    const isMe = item.senderId === socket.id;
    const msgEl = document.createElement('div');
    msgEl.className = `flex gap-2.5 ${isMe ? 'flex-row-reverse' : ''} text-xs`;
    
    const senderColor = getUserAvatarColor(item.senderName);
    const avatarHtml = item.senderAvatar 
      ? `<img src="${item.senderAvatar}" class="w-7 h-7 rounded-full object-cover shrink-0">`
      : `<div class="w-7 h-7 rounded-full text-white flex items-center justify-center font-bold text-[10px] shrink-0" style="background-color: ${senderColor.bg}; color: ${senderColor.text};">${getInitials(item.senderName)}</div>`;

    function escapeHtml(str) {
      return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }

    msgEl.innerHTML = `
      ${avatarHtml}
      <div class="max-w-[78%] space-y-1">
        <div class="flex items-center gap-1.5 ${isMe ? 'justify-end' : ''} text-[10px] text-slate-400">
          <span class="font-semibold text-slate-200">${isMe ? 'Bạn' : item.senderName}</span>
          <span>•</span>
          <span>${formatDisplayTime(item)}</span>
        </div>
        <div class="p-2.5 rounded-2xl ${isMe ? 'bg-[#1a73e8] text-white rounded-tr-none' : 'bg-[#303134] text-slate-100 rounded-tl-none'} break-words">
          ${escapeHtml(item.message)}
        </div>
      </div>
    `;
    container.appendChild(msgEl);
    container.scrollTop = container.scrollHeight;

    // Increment unread chat notification badge if user is not currently viewing the chat
    if (!isMe) {
      const isChatVisible = sidePanelOpen && currentActiveTab === 'chat';
      if (!isChatVisible) {
        unreadChatCount++;
        updateChatBadge();
      }
    }
  });

  // Members list synchronization with Host Powers
  function updateMembersList() {
    const container = document.getElementById('membersListContainer');
    const countBadge = document.getElementById('memberCountBadge');
    if (!container) return;

    const allMembers = [];
    allMembers.push({
      id: socket.id || 'me',
      name: `${userName}`,
      role: isCurrentHost ? 'Chủ phòng' : 'Thành viên',
      isHost: isCurrentHost,
      avatar: userAvatar,
      isMe: true
    });

    peerMetadata.forEach((info, pid) => {
      const isPeerHost = (pid === currentHostId) || (info && !!info.isHost);
      allMembers.push({
        id: pid,
        name: info.name,
        role: isPeerHost ? 'Chủ phòng' : 'Thành viên',
        isHost: isPeerHost,
        avatar: info.avatar,
        isMe: false
      });
    });

    if (countBadge) countBadge.innerText = `${allMembers.length} người`;

    container.innerHTML = allMembers.map(m => {
      const memberColor = getUserAvatarColor(m.name);
      const avatarHtml = m.avatar 
        ? `<img src="${m.avatar}" class="w-9 h-9 rounded-full object-cover shrink-0">`
        : `<div class="w-9 h-9 rounded-full text-white flex items-center justify-center font-bold text-xs shrink-0" style="background-color: ${memberColor.bg}; color: ${memberColor.text};">${getInitials(m.name)}</div>`;

      const roleBadge = m.isHost
        ? '<span class="text-[10px] px-1.5 py-0.2 rounded font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">Chủ phòng</span>'
        : '<span class="text-[10px] text-slate-400 font-mono">Thành viên</span>';

      // Host control actions for remote members
      const hostActions = (isCurrentHost && !m.isMe)
        ? `
          <div class="flex items-center gap-1">
            <button onclick="hostMuteMember('${m.id}')" title="Tắt mic thành viên" class="p-1.5 rounded-lg hover:bg-amber-500/20 text-slate-400 hover:text-amber-400 transition text-xs">
              <i class="fa-solid fa-microphone-slash"></i>
            </button>
            <button onclick="hostKickMember('${m.id}', '${m.name}')" title="Mời ra khỏi phòng" class="p-1.5 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition text-xs">
              <i class="fa-solid fa-user-xmark"></i>
            </button>
          </div>
        `
        : '';

      return `
        <div class="flex items-center justify-between p-2.5 rounded-xl border border-[#3c4043] bg-[#292a2d]/60 text-xs">
          <div class="flex items-center gap-2.5 overflow-hidden">
            ${avatarHtml}
            <div class="overflow-hidden">
              <div class="font-semibold text-white truncate flex items-center gap-1.5">
                <span>${m.name}</span>
                ${m.isMe ? '<span class="text-[9px] px-1 py-0.2 rounded bg-blue-500/20 text-[#a8c7fa]">Bạn</span>' : ''}
              </div>
              <div class="mt-0.5">${roleBadge}</div>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            ${hostActions}
            <span class="w-2 h-2 rounded-full bg-emerald-400" title="Trực tuyến"></span>
          </div>
        </div>
      `;
    }).join('');
  }

  // Global Host Actions
  window.hostMuteMember = function(targetId) {
    if (!isCurrentHost) return alert('Chỉ Chủ phòng mới có quyền tắt mic thành viên.');
    const info = peerMetadata.get(targetId);
    const targetName = info ? info.name : 'thành viên';
    if (confirm(`Bạn có chắc muốn tắt mic của ${targetName}?`)) {
      socket.emit('host-mute-peer', { roomId, targetId });
    }
  };

  window.hostKickMember = function(targetId, targetName) {
    if (!isCurrentHost) return alert('Chỉ Chủ phòng mới có quyền kích thành viên.');
    if (confirm(`⚠️ Bạn có chắc chắn muốn mời "${targetName || 'thành viên này'}" ra khỏi phòng họp?`)) {
      socket.emit('host-kick-peer', { roomId, targetId });
    }
  };

  // 10. AI Actions Trigger Binding
  window.runAutoDecompose = async function() {
    const text = document.getElementById('taskInputText').value.trim();
    if (!text) return alert('Vui lòng nhập nội dung đề tài bài tập lớn!');

    const btn = document.getElementById('btnDecompose');
    const orig = btn.innerHTML;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> AI đang phân việc...';
    btn.disabled = true;

    try {
      const tasks = await copilot.decomposeTask(text);
      kanban.setTasks(tasks, true);
    } catch (e) {
      alert('Lỗi: ' + e.message);
    } finally {
      btn.innerHTML = orig;
      btn.disabled = false;
    }
  };

  window.runSOSDebugger = async function() {
    const text = document.getElementById('errorInputText').value.trim();
    if (!text) return alert('Vui lòng dán log lỗi StackTrace!');

    const btn = document.getElementById('btnDebug');
    const orig = btn.innerHTML;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> Đang soi bug...';
    btn.disabled = true;

    try {
      const solution = await copilot.runSOSDebugger(text);
      const resBox = document.getElementById('sosResultBox');
      const solEl = document.getElementById('sosSolution');
      if (solEl) solEl.innerText = solution;
      if (resBox) resBox.classList.remove('hidden');
    } catch (e) {
      alert('Lỗi: ' + e.message);
    } finally {
      btn.innerHTML = orig;
      btn.disabled = false;
    }
  };

  window.runGitGuard = async function() {
    const text = document.getElementById('gitInputText').value.trim();
    if (!text) return alert('Vui lòng dán commit diff!');

    const btn = document.getElementById('btnGitScan');
    const orig = btn.innerHTML;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> Đang quét...';
    btn.disabled = true;

    try {
      const result = await copilot.runGitGuard(text);
      const leakEl = document.getElementById('gitLeakMessage');
      const sumEl = document.getElementById('gitGenZSummary');
      const alertBox = document.getElementById('gitAlertBox');

      if (result.has_leak) {
        leakEl.className = 'p-2.5 rounded-lg border border-rose-600 bg-rose-950/80 text-rose-200 text-xs';
        leakEl.innerHTML = `<b>🚨 CẢNH BÁO BẢO MẬT:</b> ${result.leak_details}`;
      } else {
        leakEl.className = 'p-2.5 rounded-lg border border-emerald-600 bg-emerald-950/80 text-emerald-200 text-xs';
        leakEl.innerHTML = `✅ Commit an toàn, không có secret bị lộ.`;
      }

      if (sumEl) sumEl.innerText = result.genz_summary || 'Đã cập nhật code mới.';
      if (alertBox) alertBox.classList.remove('hidden');
    } catch (e) {
      alert('Lỗi: ' + e.message);
    } finally {
      btn.innerHTML = orig;
      btn.disabled = false;
    }
  };

  // Samples
  window.loadSampleSyllabus = function() {
    document.getElementById('taskInputText').value = 
`ĐỀ TÀI: Xây dựng ứng dụng quản lý phòng tập Gym thông minh (Smart Gym App).
Yêu cầu:
1. Thiết kế CSDL học viên, gói tập, lịch tập.
2. Xây dựng API xác thực JWT (Login, Register).
3. Làm giao diện ReactJS xem lịch tập và đặt lịch trực tuyến.
4. Tích hợp cổng thanh toán VNPay / MoMo.
5. Viết tài liệu kiểm thử và triển khai AWS.`;
  };

  window.loadSampleError = function() {
    document.getElementById('errorInputText').value = 
`TypeError: Cannot read properties of undefined (reading 'split')
    at authMiddleware (D:\\TeamUp\\server\\middleware\\auth.js:14:38)
Code:
const token = req.headers['authorization'].split(' ')[1];`;
  };

  window.loadSampleCommit = function() {
    document.getElementById('gitInputText').value = 
`commit 8f3a1d9b
Author: minh_dev <minh@teamup.io>
diff --git a/config/db.js b/config/db.js
+ const DB_URI = "mongodb+srv://admin:SuperSecretPass123@cluster0.abc.mongodb.net/gym_db";
+ const STRIPE_KEY = "sk_live_51M0abcdef1234567890XYZ";`;
  };

  // 12. Live Collaborative AI Advisor Thread (Tất cả thành viên + Cố Vấn AI cùng trò chuyện)
  window.quickAskAdvisor = function(promptText) {
    if (!sidePanelOpen || currentActiveTab !== 'ai') {
      openSideTab('ai');
    }
    const input = document.getElementById('advisorInput');
    if (input) input.value = promptText;
    submitAdvisorQuestion();
  };

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  window.submitAdvisorQuestion = function() {
    const input = document.getElementById('advisorInput');
    const question = input ? input.value.trim() : '';
    if (!question) {
      if (input) input.focus();
      return;
    }

    // 1. XÓA NGAY LẬP TỨC Ô NHẬP & XỬ LÝ FOCUS ĐÚNG CHO MOBILE (TRÁNH ZOOM iOS)
    input.value = '';
    if (window.innerWidth < 768) {
      input.blur();
    } else {
      input.focus();
    }

    // 2. Gửi qua socket để TẤT CẢ mọi người trong phòng cùng nhận và AI cùng trả lời
    socket.emit('send-advisor-msg', {
      roomId,
      message: question,
      senderName: userName,
      senderAvatar: userAvatar,
      senderRole: isCurrentHost ? 'Chủ phòng' : 'Thành viên'
    });
  };

  // Socket: Nhận tin nhắn trong luồng Cố Vấn AI (của bất kỳ ai hoặc của AI)
  socket.on('advisor-msg-received', (item) => {
    const defaultView = document.getElementById('advisorDefaultView');
    const messagesContainer = document.getElementById('advisorChatMessages');
    const outputArea = document.getElementById('advisorOutputArea');
    const btnReset = document.getElementById('btnResetAdvisorChat');

    if (btnReset) btnReset.classList.remove('hidden');
    if (defaultView) defaultView.classList.add('hidden');
    if (!messagesContainer) return;

    const isMe = item.senderId === socket.id;

    if (item.isAi) {
      // Tin nhắn từ Cố Vấn Kỹ Thuật AI
      const aiMsgEl = document.createElement('div');
      aiMsgEl.className = 'flex justify-start gap-2.5 items-start select-text animate-in fade-in duration-200';
      const answerId = 'ans_' + Date.now();

      aiMsgEl.innerHTML = `
        <div class="w-7 h-7 rounded-full bg-gradient-to-br from-[#1a73e8] to-purple-600 flex items-center justify-center text-white text-xs shrink-0 mt-0.5 shadow">
          <i class="fa-solid fa-brain"></i>
        </div>
        <div class="max-w-[92%] bg-[#1e1f20] border border-[#3c4043] text-slate-200 rounded-2xl rounded-tl-sm p-3.5 text-xs leading-relaxed space-y-2 shadow-sm">
          <div class="flex items-center justify-between pb-1.5 border-b border-[#3c4043] text-[10px] text-slate-400">
            <div class="flex items-center gap-1.5">
              <span class="font-bold text-[#8ab4f8] flex items-center gap-1">
                <i class="fa-solid fa-sparkles text-amber-400"></i> ${item.senderName}
              </span>
              <span class="px-1.5 py-0.2 rounded font-mono text-[9px] bg-purple-500/20 text-purple-300">${item.senderRole}</span>
            </div>
            <div class="flex items-center gap-2">
              <span class="text-[9px] text-slate-500 font-mono">${formatDisplayTime(item)}</span>
              <button onclick="copySpecificAnswer('${answerId}')" class="hover:text-white transition flex items-center gap-1" title="Sao chép">
                <i class="fa-regular fa-copy"></i>
              </button>
            </div>
          </div>
          <div id="${answerId}" class="whitespace-pre-wrap font-sans text-slate-200">${escapeHtml(item.message)}</div>
        </div>
      `;
      messagesContainer.appendChild(aiMsgEl);
    } else {
      // Tin nhắn từ Thành viên người thật trong phòng họp
      const userMsgEl = document.createElement('div');
      userMsgEl.className = isMe 
        ? 'flex justify-end gap-2 items-start select-text animate-in fade-in duration-150'
        : 'flex justify-start gap-2 items-start select-text animate-in fade-in duration-150';

      const advisorUserColor = getUserAvatarColor(item.senderName);
      const avatarHtml = item.senderAvatar 
        ? `<img src="${item.senderAvatar}" class="w-7 h-7 rounded-full object-cover shrink-0 mt-0.5 border border-white/20">`
        : `<div class="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0 mt-0.5" style="background-color: ${advisorUserColor.bg}; color: ${advisorUserColor.text};">${getInitials(item.senderName)}</div>`;

      if (isMe) {
        userMsgEl.innerHTML = `
          <div class="flex flex-col items-end max-w-[85%] space-y-1">
            <div class="flex items-center gap-1.5 text-[10px] text-slate-400">
              <span class="font-bold text-slate-300">Bạn</span>
              <span class="px-1.5 py-0.2 rounded font-mono text-[9px] border text-primary-var bg-primary-light" style="border-color: var(--primary-border);">${item.senderRole}</span>
              <span class="text-[9px] text-slate-500 font-mono">${formatDisplayTime(item)}</span>
            </div>
            <div class="bg-[#1a73e8] text-white rounded-2xl rounded-tr-sm px-3.5 py-2 text-xs leading-relaxed shadow-sm">
              ${escapeHtml(item.message)}
            </div>
          </div>
          ${avatarHtml}
        `;
      } else {
        userMsgEl.innerHTML = `
          ${avatarHtml}
          <div class="flex flex-col items-start max-w-[85%] space-y-1">
            <div class="flex items-center gap-1.5 text-[10px] text-slate-400">
              <span class="font-bold text-white">${item.senderName}</span>
              <span class="px-1.5 py-0.2 rounded font-mono text-[9px] border text-primary-var bg-primary-light" style="border-color: var(--primary-border);">${item.senderRole}</span>
              <span class="text-[9px] text-slate-500 font-mono">${formatDisplayTime(item)}</span>
            </div>
            <div class="bg-[#292a2d] border border-[#3c4043] text-slate-200 rounded-2xl rounded-tl-sm px-3.5 py-2 text-xs leading-relaxed shadow-sm">
              ${escapeHtml(item.message)}
            </div>
          </div>
        `;
      }
      messagesContainer.appendChild(userMsgEl);
    }

    if (outputArea) {
      setTimeout(() => {
        outputArea.scrollTop = outputArea.scrollHeight;
      }, 50);
    }
  });

  // Socket: Trạng thái AI đang suy luận
  socket.on('advisor-thinking', ({ isThinking, senderName }) => {
    const messagesContainer = document.getElementById('advisorChatMessages');
    const outputArea = document.getElementById('advisorOutputArea');
    const existingLoader = document.getElementById('advisor_thinking_bubble');

    if (isThinking) {
      if (!existingLoader && messagesContainer) {
        const loadingEl = document.createElement('div');
        loadingEl.id = 'advisor_thinking_bubble';
        loadingEl.className = 'flex justify-start gap-2.5 items-start animate-pulse';
        loadingEl.innerHTML = `
          <div class="w-7 h-7 rounded-full bg-gradient-to-br from-[#1a73e8] to-purple-600 flex items-center justify-center text-white text-xs shrink-0 mt-0.5">
            <i class="fa-solid fa-brain"></i>
          </div>
          <div class="bg-[#1e1f20] border border-[#3c4043] text-slate-400 rounded-2xl rounded-tl-sm px-3.5 py-2 text-xs flex items-center gap-2">
            <i class="fa-solid fa-circle-notch fa-spin text-[#8ab4f8]"></i>
            <span>Cố vấn AI đang suy luận phản hồi cho ${senderName ? escapeHtml(senderName) : 'cả phòng'}...</span>
          </div>
        `;
        messagesContainer.appendChild(loadingEl);
      }
    } else {
      if (existingLoader) existingLoader.remove();
    }

    if (outputArea) outputArea.scrollTop = outputArea.scrollHeight;
  });

  window.copySpecificAnswer = function(id) {
    const el = document.getElementById(id);
    if (el) {
      navigator.clipboard.writeText(el.innerText);
      alert('✅ Đã sao chép câu trả lời của Cố Vấn AI vào bộ nhớ tạm!');
    }
  };

  window.resetAdvisorChat = function() {
    if (confirm('Làm mới đoạn chat Cố Vấn AI cho cả phòng?')) {
      socket.emit('clear-advisor-chat', { roomId });
    }
  };

  socket.on('advisor-chat-cleared', () => {
    const defaultView = document.getElementById('advisorDefaultView');
    const messagesContainer = document.getElementById('advisorChatMessages');
    const btnReset = document.getElementById('btnResetAdvisorChat');
    const input = document.getElementById('advisorInput');

    if (messagesContainer) messagesContainer.innerHTML = '';
    if (defaultView) defaultView.classList.remove('hidden');
    if (btnReset) btnReset.classList.add('hidden');
    if (input) {
      input.value = '';
      input.focus();
    }
  });

  window.copyAdvisorAnswer = function() {
    const lastAns = document.querySelector('#advisorChatMessages [id^="ans_"]');
    if (lastAns && lastAns.innerText) {
      navigator.clipboard.writeText(lastAns.innerText);
      alert('✅ Đã sao chép giải pháp của Cố Vấn AI vào bộ nhớ tạm.');
    }
  };

  window.resetAdvisorView = window.resetAdvisorChat;

  // 13. Meeting Minutes & Accountability Report
  window.openMeetingMinutesModal = function() {
    const modal = document.getElementById('meetingMinutesModal');
    const previewEl = document.getElementById('meetingMinutesPreview');
    if (!modal || !previewEl) return;

    if (!kanban || !kanban.tasks || kanban.tasks.length === 0) {
      alert('Vui lòng tạo hoặc phân việc các thẻ Kanban trước khi xuất Biên Bản Họp.');
      return;
    }

    const reportMarkdown = kanban.generateMinutesMarkdown();
    previewEl.innerText = reportMarkdown;
    modal.classList.remove('hidden');
  };

  window.closeMeetingMinutesModal = function() {
    const modal = document.getElementById('meetingMinutesModal');
    if (modal) modal.classList.add('hidden');
  };

  window.copyMeetingMinutesText = function() {
    const previewEl = document.getElementById('meetingMinutesPreview');
    if (previewEl && previewEl.innerText) {
      navigator.clipboard.writeText(previewEl.innerText);
      alert('✅ Đã sao chép Biên Bản Họp (Markdown) vào bộ nhớ tạm! Bạn có thể dán vào Zalo, Notion hoặc Word.');
    }
  };

  window.downloadMeetingMinutesFile = function() {
    const previewEl = document.getElementById('meetingMinutesPreview');
    if (!previewEl || !previewEl.innerText) return;
    const blob = new Blob([previewEl.innerText], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BienBanHop_${roomId}_${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // 14. Full 3-Column Kanban Board
  window.openFullKanbanModal = function() {
    const modal = document.getElementById('fullKanbanModal');
    if (!modal) return;
    if (kanban) kanban.renderFullBoard();
    modal.classList.remove('hidden');
  };

  window.closeFullKanbanModal = function() {
    const modal = document.getElementById('fullKanbanModal');
    if (modal) modal.classList.add('hidden');
  };

  window.promptAddNewTask = function() {
    const title = prompt('Nhập tên nhiệm vụ mới:');
    if (!title || !title.trim()) return;

    const assignee = prompt('Người phụ trách (hoặc Role):', 'Frontend / Backend');
    const pts = prompt('Độ khó Story Points (1, 2, 3, 5):', '3');

    const newTask = {
      id: 'task_' + Date.now(),
      title: title.trim(),
      description: 'Nhiệm vụ được thêm trực tiếp trong buổi họp.',
      assignee: assignee ? assignee.trim() : 'Chưa gán',
      story_points: parseInt(pts) || 3,
      status: 'TODO'
    };

    if (kanban) {
      kanban.tasks.push(newTask);
      kanban.setTasks(kanban.tasks, true);
    }
  };

  window.shareMeetingLink = async function() {
    const meetUrl = `${window.location.origin}/room?room=${encodeURIComponent(roomId)}`;
    const shareData = {
      title: 'Tham gia phòng họp TeamUp AI',
      text: `Tham gia phòng họp TeamUp AI cùng tôi!\n🔑 Mã phòng: ${roomId}\n🔗 Liên kết: ${meetUrl}`,
      url: meetUrl
    };

    if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err.name === 'AbortError') return;
      }
    }

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(meetUrl);
      } else {
        const ta = document.createElement('textarea');
        ta.value = meetUrl;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      alert(`Đã sao chép liên kết phòng họp:\n\n🔗 ${meetUrl}\n🔑 Mã phòng: ${roomId}\n\nĐã sao chép vào bộ nhớ tạm. Hãy gửi mã hoặc liên kết này cho bạn bè/nhóm để cùng vào phòng!`);
    } catch (e) {
      prompt('Sao chép đường link tham gia phòng họp bên dưới:', meetUrl);
    }
  };

  window.copyMeetingLink = window.shareMeetingLink;

  window.leaveCall = function() {
    if (confirm('Bạn có chắc chắn muốn rời phòng họp TeamUp AI?')) {
      window.location.href = '/';
    }
  };
});
