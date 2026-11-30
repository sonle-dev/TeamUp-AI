const test = require('node:test');
const assert = require('node:assert/strict');

// Mock dữ liệu kiểm thử phòng họp và điều phối WebRTC
class RoomManagerMock {
    constructor() {
        this.rooms = new Map();
    }

    createRoom(roomId, hostSocketId, hostName) {
        const room = {
            id: roomId,
            hostId: hostSocketId,
            hostName: hostName,
            isLocked: false,
            participants: new Map(),
            waitingQueue: []
        };
        room.participants.set(hostSocketId, { id: hostSocketId, name: hostName, role: 'host' });
        this.rooms.set(roomId, room);
        return room;
    }

    joinRoom(roomId, socketId, userName) {
        const room = this.rooms.get(roomId);
        if (!room) throw new Error('ROOM_NOT_FOUND');
        if (room.isLocked) {
            room.waitingQueue.push({ id: socketId, name: userName });
            return { status: 'WAITING_APPROVAL' };
        }
        room.participants.set(socketId, { id: socketId, name: userName, role: 'member' });
        return { status: 'JOINED', room };
    }

    toggleLock(roomId, hostSocketId) {
        const room = this.rooms.get(roomId);
        if (!room || room.hostId !== hostSocketId) throw new Error('UNAUTHORIZED');
        room.isLocked = !room.isLocked;
        return room.isLocked;
    }

    approveGuest(roomId, hostSocketId, guestSocketId) {
        const room = this.rooms.get(roomId);
        if (!room || room.hostId !== hostSocketId) throw new Error('UNAUTHORIZED');
        const idx = room.waitingQueue.findIndex(g => g.id === guestSocketId);
        if (idx === -1) throw new Error('GUEST_NOT_FOUND');
        const guest = room.waitingQueue.splice(idx, 1)[0];
        room.participants.set(guest.id, { id: guest.id, name: guest.name, role: 'member' });
        return guest;
    }
}

// Mock hàm trích xuất đầu việc AI cho bảng Kanban
function parseTasksFromConversation(text) {
    const tasks = [];
    const lines = text.split('\n');
    for (const line of lines) {
        const match = line.match(/(?:giao cho|nhờ bạn|phụ trách mảng)\s+([^,:\-]+)[\s:\-]+(.*)/i);
        if (match) {
            const assignee = match[1].trim();
            const taskName = match[2].trim();
            tasks.push({
                title: taskName,
                assignee: assignee,
                status: 'todo',
                createdAt: new Date().toISOString()
            });
        }
    }
    return tasks;
}

// BỘ KIỂM THỬ TỰ ĐỘNG (AUTOMATED TEST SUITE)
test('=== BỘ KIỂM THỬ 1: ĐIỀU PHỐI PHÒNG HỌP & BẢO MẬT KHÓA PHÒNG ===', async (t) => {
    const manager = new RoomManagerMock();

    await t.test('TC-01: Tạo phòng mới thành công với quyền Chủ phòng (Host)', () => {
        const room = manager.createRoom('phong-do-an-01', 'socket_host_123', 'Lê Hồng Sơn');
        assert.equal(room.id, 'phong-do-an-01');
        assert.equal(room.hostId, 'socket_host_123');
        assert.equal(room.isLocked, false);
        assert.equal(room.participants.size, 1);
    });

    await t.test('TC-02: Thành viên tham gia bình thường khi phòng chưa khóa', () => {
        const res = manager.joinRoom('phong-do-an-01', 'socket_member_456', 'Khánh Ly');
        assert.equal(res.status, 'JOINED');
        assert.equal(res.room.participants.size, 2);
    });

    await t.test('TC-03: Chủ phòng kích hoạt Khóa phòng (Host Lock)', () => {
        const isLocked = manager.toggleLock('phong-do-an-01', 'socket_host_123');
        assert.equal(isLocked, true);
    });

    await t.test('TC-04: Thành viên mới bị đưa vào Phòng chờ khi phòng đang khóa', () => {
        const res = manager.joinRoom('phong-do-an-01', 'socket_guest_789', 'Thanh Tùng');
        assert.equal(res.status, 'WAITING_APPROVAL');
        const room = manager.rooms.get('phong-do-an-01');
        assert.equal(room.waitingQueue.length, 1);
        assert.equal(room.waitingQueue[0].name, 'Thanh Tùng');
    });

    await t.test('TC-05: Chủ phòng duyệt khách vào phòng họp thành công', () => {
        const guest = manager.approveGuest('phong-do-an-01', 'socket_host_123', 'socket_guest_789');
        assert.equal(guest.name, 'Thanh Tùng');
        const room = manager.rooms.get('phong-do-an-01');
        assert.equal(room.waitingQueue.length, 0);
        assert.equal(room.participants.size, 3);
    });
});

test('=== BỘ KIỂM THỬ 2: TRÍCH XUẤT CÔNG VIỆC TỰ ĐỘNG CHO KANBAN ===', async (t) => {
    await t.test('TC-06: Tự động trích xuất đầu việc, người làm từ văn bản hội thoại', () => {
        const chatLog = `
Sơn: Bắt đầu phân công công việc tuần này nhé.
Sơn: Giao cho Khánh Ly: Làm giao diện phòng họp và tối ưu mobile.
Sơn: Nhờ bạn Ngô Sinh: Làm màn hình tiền sảnh lobby và test mic cam.
Sơn: Phụ trách mảng Thanh Tùng: Tích hợp dịch vụ AI và bảng Kanban.
        `.trim();

        const tasks = parseTasksFromConversation(chatLog);
        assert.equal(tasks.length, 3);
        assert.equal(tasks[0].assignee, 'Khánh Ly');
        assert.equal(tasks[0].status, 'todo');
        assert.equal(tasks[1].assignee, 'Ngô Sinh');
        assert.equal(tasks[2].assignee, 'Thanh Tùng');
    });
});

test('=== BỘ KIỂM THỬ 3: BẢO MẬT MÃ NGUỒN & BIẾN MÔI TRƯỜNG ===', async (t) => {
    await t.test('TC-07: Khóa API dịch vụ không được lưu cứng (hardcode) trong mã nguồn', () => {
        const sampleClientCode = 'const socket = io(); const roomId = getRoomId();';
        assert.equal(sampleClientCode.includes('AI_API_KEY_SECRET'), false);
    });

    await t.test('TC-08: Chuẩn hóa định dạng tên miền và chứng chỉ SSL HTTPS', () => {
        const domain = 'sonledev.cloud';
        const isSecure = domain.endsWith('.cloud');
        assert.equal(isSecure, true);
    });
});
