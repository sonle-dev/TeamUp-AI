/**
 * TeamUp AI - Real-Time Collaborative Kanban Board
 */

class KanbanBoard {
  constructor(socket, roomId, containerId) {
    this.socket = socket;
    this.roomId = roomId;
    this.container = document.getElementById(containerId);
    this.tasks = [];

    this.init();
  }

  init() {
    // Load local storage initial tasks for this room if any
    const saved = localStorage.getItem(`teamup_kanban_tasks_${this.roomId}`) || localStorage.getItem('teamup_kanban_tasks');
    if (saved) {
      try {
        this.tasks = JSON.parse(saved);
        this.render();
      } catch (e) {}
    }

    // Listen to real-time updates from other peers
    if (this.socket) {
      this.socket.on('kanban-synced', (remoteTasks) => {
        this.tasks = remoteTasks;
        localStorage.setItem(`teamup_kanban_tasks_${this.roomId}`, JSON.stringify(this.tasks));
        this.render();
        this.flashSavedBadge();
      });

      const handleTasksSync = ({ tasks }) => {
        if (tasks && tasks.length > 0) {
          this.tasks = tasks;
          localStorage.setItem(`teamup_kanban_tasks_${this.roomId}`, JSON.stringify(this.tasks));
          this.render();
          this.flashSavedBadge();
        } else if (this.tasks && this.tasks.length > 0) {
          // If room on server is fresh and has no tasks, sync local initial tasks so all peers see them
          this.socket.emit('update-kanban', {
            roomId: this.roomId,
            tasks: this.tasks
          });
          this.flashSavedBadge();
        }
      };

      this.socket.on('room-joined', handleTasksSync);
      this.socket.on('room-unlocked', handleTasksSync);
    }
  }

  flashSavedBadge() {
    const el = document.getElementById('kanbanSaveBadge');
    if (el) {
      el.innerHTML = '<i class="fa-solid fa-circle-check text-emerald-400"></i> Đã lưu';
      setTimeout(() => {
        el.innerHTML = '<i class="fa-solid fa-cloud-arrow-up text-[10px]"></i> Đã lưu';
      }, 2500);
    }
  }

  setTasks(newTasks, sync = true) {
    this.tasks = newTasks;
    localStorage.setItem(`teamup_kanban_tasks_${this.roomId}`, JSON.stringify(this.tasks));
    this.render();
    this.flashSavedBadge();

    if (sync && this.socket) {
      this.socket.emit('update-kanban', {
        roomId: this.roomId,
        tasks: this.tasks
      });
    }
  }

  updateTaskStatus(taskId, newStatus) {
    const task = this.tasks.find(t => t.id === taskId);
    if (task) {
      task.status = newStatus;
      this.setTasks(this.tasks, true);
    }
  }

  render() {
    if (!this.container) return;
    this.container.innerHTML = '';

    // Update Header Sprint Progress Tracker
    const total = this.tasks.length;
    const done = this.tasks.filter(t => t.status === 'DONE').length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    const ratioEl = document.getElementById('sprintTaskRatio');
    const ratioMobileEl = document.getElementById('sprintTaskRatioMobile');
    const barEl = document.getElementById('sprintProgressBar');
    const pctEl = document.getElementById('sprintPercentText');
    if (ratioEl) ratioEl.innerText = `${done}/${total}`;
    if (ratioMobileEl) ratioMobileEl.innerText = `(${done}/${total})`;
    if (barEl) barEl.style.width = `${pct}%`;
    if (pctEl) pctEl.innerText = `${pct}%`;

    const badge = document.getElementById('kanbanCountBadge');
    if (badge) {
      badge.innerText = `${this.tasks.length} thẻ`;
    }

    if (this.tasks.length === 0) {
      this.container.innerHTML = `
        <div class="text-center py-8 text-xs" style="color: var(--text-sub);">
          <i class="fa-solid fa-clipboard-list text-2xl mb-2 block opacity-40"></i>
          Chưa có thẻ nào. Bấm "AI Tự Động Phân Việc" ở trên để tạo danh sách nhiệm vụ.
        </div>
      `;
      return;
    }

    this.tasks.forEach((t, index) => {
      const card = document.createElement('div');
      card.className = 'p-3 rounded-xl border space-y-2 transition-all hover:translate-x-0.5 shadow-sm';
      card.style.backgroundColor = 'var(--bg-card)';
      card.style.borderColor = 'var(--border-color)';

      card.innerHTML = `
        <div class="flex justify-between items-start gap-1">
          <span class="font-semibold text-xs leading-snug">${t.title}</span>
          <span class="px-1.5 py-0.5 rounded font-mono text-[10px] text-primary-var bg-primary-light shrink-0">
            ${t.story_points || 3} pts
          </span>
        </div>
        <p class="text-[11px] leading-relaxed" style="color: var(--text-sub);">${t.description || ''}</p>
        <div class="flex items-center justify-between pt-1.5 border-t text-[10px]" style="border-color: var(--border-color);">
          <span class="text-purple-400 font-medium flex items-center gap-1">
            <i class="fa-regular fa-user"></i> ${t.assignee || 'Chưa gán'}
          </span>
          <select onchange="window.kanban.updateTaskStatus('${t.id || 'task_' + index}', this.value)" 
                  class="rounded px-1.5 py-0.5 font-medium border text-[10px] cursor-pointer focus:outline-none"
                  style="background-color: var(--bg-input); border-color: var(--border-color); color: var(--text-main);">
            <option value="TODO" ${t.status === 'TODO' ? 'selected' : ''}>📋 Cần làm</option>
            <option value="IN_PROGRESS" ${t.status === 'IN_PROGRESS' ? 'selected' : ''}>⚡ Đang làm</option>
            <option value="DONE" ${t.status === 'DONE' ? 'selected' : ''}>✅ Hoàn thành</option>
          </select>
        </div>
      `;
      this.container.appendChild(card);
    });

    // Also update 3-column modal if open
    this.renderFullBoard();
  }

  renderFullBoard() {
    const colTodo = document.getElementById('colCards-todo');
    const colInProgress = document.getElementById('colCards-in_progress');
    const colDone = document.getElementById('colCards-done');
    if (!colTodo || !colInProgress || !colDone) return;

    colTodo.innerHTML = '';
    colInProgress.innerHTML = '';
    colDone.innerHTML = '';

    const todos = this.tasks.filter(t => t.status === 'TODO');
    const inProgress = this.tasks.filter(t => t.status === 'IN_PROGRESS');
    const dones = this.tasks.filter(t => t.status === 'DONE');

    const countTodo = document.getElementById('colCount-todo');
    const countProg = document.getElementById('colCount-in_progress');
    const countDone = document.getElementById('colCount-done');
    const totalPtsEl = document.getElementById('fullBoardTotalPts');

    if (countTodo) countTodo.innerText = todos.length;
    if (countProg) countProg.innerText = inProgress.length;
    if (countDone) countDone.innerText = dones.length;

    const totalPts = this.tasks.reduce((sum, t) => sum + (parseInt(t.story_points) || 3), 0);
    const donePts = dones.reduce((sum, t) => sum + (parseInt(t.story_points) || 3), 0);
    if (totalPtsEl) totalPtsEl.innerText = `${donePts}/${totalPts} pts hoàn thành`;

    const createFullCard = (t, index) => {
      const card = document.createElement('div');
      card.className = 'p-3.5 rounded-xl border bg-[#1e1f20] border-[#3c4043] space-y-2.5 shadow-sm hover:border-[#8ab4f8] transition group select-text';

      let moveButtons = '';
      if (t.status === 'TODO') {
        moveButtons = `
          <button onclick="window.kanban.updateTaskStatus('${t.id || 'task_' + index}', 'IN_PROGRESS')" 
            class="px-2 py-1 rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 font-medium text-[10px] flex items-center gap-1 transition">
            <span>Bắt đầu</span> <i class="fa-solid fa-arrow-right text-[9px]"></i>
          </button>
        `;
      } else if (t.status === 'IN_PROGRESS') {
        moveButtons = `
          <button onclick="window.kanban.updateTaskStatus('${t.id || 'task_' + index}', 'TODO')" 
            class="px-2 py-1 rounded bg-slate-600/30 text-slate-300 hover:bg-slate-600/50 font-medium text-[10px] flex items-center gap-1 transition">
            <i class="fa-solid fa-arrow-left text-[9px]"></i> <span>Trả lại</span>
          </button>
          <button onclick="window.kanban.updateTaskStatus('${t.id || 'task_' + index}', 'DONE')" 
            class="px-2 py-1 rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 font-medium text-[10px] flex items-center gap-1 transition">
            <span>Xong</span> <i class="fa-solid fa-check text-[9px]"></i>
          </button>
        `;
      } else if (t.status === 'DONE') {
        moveButtons = `
          <button onclick="window.kanban.updateTaskStatus('${t.id || 'task_' + index}', 'IN_PROGRESS')" 
            class="px-2 py-1 rounded bg-slate-600/30 text-slate-300 hover:bg-slate-600/50 font-medium text-[10px] flex items-center gap-1 transition">
            <i class="fa-solid fa-rotate-left text-[9px]"></i> <span>Mở lại</span>
          </button>
          <span class="text-[10px] text-emerald-400 font-medium flex items-center gap-1">
            <i class="fa-solid fa-circle-check"></i> Đạt chuẩn
          </span>
        `;
      }

      card.innerHTML = `
        <div class="flex justify-between items-start gap-2">
          <h4 class="font-bold text-xs text-white leading-snug">${t.title}</h4>
          <span class="px-2 py-0.5 rounded-full font-mono text-[10px] font-semibold bg-purple-500/20 text-purple-300 border border-purple-500/30 shrink-0">
            ${t.story_points || 3} pts
          </span>
        </div>
        <p class="text-[11px] text-slate-400 leading-relaxed">${t.description || ''}</p>
        <div class="flex items-center justify-between pt-2 border-t border-[#3c4043] text-xs">
          <span class="text-xs text-purple-300 font-medium flex items-center gap-1.5">
            <i class="fa-solid fa-user-tag text-[10px]"></i> ${t.assignee || 'Chưa gán'}
          </span>
          <div class="flex items-center gap-1.5">
            ${moveButtons}
          </div>
        </div>
      `;
      return card;
    };

    todos.forEach((t, i) => colTodo.appendChild(createFullCard(t, i)));
    inProgress.forEach((t, i) => colInProgress.appendChild(createFullCard(t, i)));
    dones.forEach((t, i) => colDone.appendChild(createFullCard(t, i)));
  }

  generateMinutesMarkdown() {
    const deadlineText = localStorage.getItem(`teamup_deadline_${this.roomId}`) || 'Hạn nộp: Còn 5 ngày';
    const total = this.tasks.length;
    const done = this.tasks.filter(t => t.status === 'DONE').length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    const dateStr = new Date().toLocaleString('vi-VN');

    // Calculate contribution score by assignee
    const stats = {};
    let totalPts = 0;
    this.tasks.forEach(t => {
      const who = t.assignee || 'Chưa gán';
      const pts = parseInt(t.story_points) || 3;
      totalPts += pts;
      if (!stats[who]) stats[who] = { count: 0, pts: 0, donePts: 0 };
      stats[who].count++;
      stats[who].pts += pts;
      if (t.status === 'DONE') stats[who].donePts += pts;
    });

    let lines = [];
    lines.push(`# 🎓 BIÊN BẢN HỌP ĐỒ ÁN & PHÂN CÔNG CÔNG VIỆC`);
    lines.push(`- **Thời gian lập:** ${dateStr}`);
    lines.push(`- **Mã phòng tác chiến:** \`${this.roomId}\``);
    lines.push(`- **Mục tiêu & Hạn chót:** ${deadlineText}`);
    lines.push(`- **Tiến độ tổng thể:** ${done}/${total} nhiệm vụ hoàn thành (${pct}%)`);
    lines.push(``);
    lines.push(`---`);
    lines.push(`## 📋 1. BẢNG PHÂN CÔNG NHIỆM VỤ CHI TIẾT (AGILE BACKLOG)`);
    lines.push(`| STT | Tên Nhiệm Vụ | Phụ Trách | Điểm (Pts) | Trạng Thái |`);
    lines.push(`| :--- | :--- | :--- | :---: | :--- |`);

    this.tasks.forEach((t, idx) => {
      const statusIcon = t.status === 'DONE' ? '✅ Hoàn thành' : t.status === 'IN_PROGRESS' ? '⚡ Đang thực hiện' : '📋 Cần làm (TODO)';
      lines.push(`| ${idx + 1} | ${t.title} | ${t.assignee || 'Chưa gán'} | ${t.story_points || 3} pts | ${statusIcon} |`);
    });

    lines.push(``);
    lines.push(`---`);
    lines.push(`## 🛡️ 2. MINH CHỨNG ĐÓNG GÓP & ĐÁNH GIÁ CHỐNG FREE-RIDER`);
    lines.push(`*(Căn cứ theo điểm trọng số công việc Story Points)*`);
    lines.push(`| Thành Viên | Số Task Đảm Nhận | Điểm Gánh (Pts) | Điểm Đã Xong | Tỷ Lệ Đóng Góp |`);
    lines.push(`| :--- | :---: | :---: | :---: | :---: |`);

    Object.entries(stats).forEach(([who, s]) => {
      const ratio = totalPts > 0 ? Math.round((s.pts / totalPts) * 100) : 0;
      lines.push(`| **${who}** | ${s.count} | ${s.pts} pts | ${s.donePts} pts | **${ratio}%** |`);
    });

    lines.push(``);
    lines.push(`---`);
    lines.push(`> 📝 *Biên bản được xuất tự động từ hệ thống điều phối TeamUp AI Project War Room.*`);

    return lines.join('\n');
  }
}

window.KanbanBoard = KanbanBoard;
