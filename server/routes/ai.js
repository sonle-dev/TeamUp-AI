const express = require('express');
const router = express.Router();

// Helper to call Google Gemini API with auto fallback to gemini-3.1-flash-lite
async function callGeminiApi({ prompt, apiKey, model = 'gemini-3.1-flash-lite', isJson = false }) {
  if (!apiKey) {
    throw new Error('Chưa cung cấp Google Gemini API Key.');
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const payload = {
    contents: [{ parts: [{ text: prompt }] }]
  };

  if (isJson) {
    payload.generationConfig = { response_mime_type: 'application/json' };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 45000); // 45s for deep technical reasoning and analysis

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.error?.message || `HTTP ${res.status}`);
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Không nhận được phản hồi từ mô hình AI.');
    return text;
  } catch (err) {
    clearTimeout(timeoutId);
    // Automatic fallback if high demand or model not found
    if ((err.message.includes('high demand') || err.message.includes('503') || err.message.includes('not found')) && model !== 'gemini-3.1-flash-lite') {
      console.warn(`[Gemini Fallback] Model ${model} failed, falling back to gemini-3.1-flash-lite...`);
      return callGeminiApi({ prompt, apiKey, model: 'gemini-3.1-flash-lite', isJson });
    }
    throw err;
  }
}

// 1. Syllabus -> Kanban Auto-decomposition
router.post('/decompose', async (req, res) => {
  try {
    const { text, apiKey, model } = req.body;
    if (!text) return res.status(400).json({ error: 'Nội dung đề bài không được để trống.' });

    const key = apiKey || process.env.GEMINI_API_KEY;

    if (!key) {
      // Smart Agile backlog fallback when API key is not configured
      const sampleTasks = [
        {
          id: "task_1",
          title: "Thiết kế CSDL quan hệ (ERD) & Viết migration scripts",
          description: "Mô hình hóa các bảng Users, Packages, Bookings, Transactions. Đánh index tối ưu truy vấn.",
          assignee: "Backend Developer",
          story_points: 3,
          status: "TODO"
        },
        {
          id: "task_2",
          title: "Xây dựng hệ thống RESTful API xác thực JWT & Phân quyền",
          description: "Viết API Đăng nhập, Đăng ký, Refresh Token, phân quyền Admin / Khách hàng.",
          assignee: "Backend Developer",
          story_points: 3,
          status: "TODO"
        },
        {
          id: "task_3",
          title: "Thiết kế giao diện người dùng Responsive (ReactJS + Tailwind)",
          description: "Xây dựng màn hình Dashboard, danh sách gói dịch vụ và đặt lịch trực tuyến.",
          assignee: "Frontend Developer",
          story_points: 5,
          status: "TODO"
        },
        {
          id: "task_4",
          title: "Tích hợp cổng thanh toán trực tuyến (VNPay / MoMo Sandbox)",
          description: "Xử lý IPN callback, xác thực chữ ký số HMAC-SHA512 và cập nhật trạng thái thanh toán.",
          assignee: "Fullstack Developer",
          story_points: 5,
          status: "TODO"
        },
        {
          id: "task_5",
          title: "Viết kịch bản kiểm thử (Test Cases) & Báo cáo đồ án",
          description: "Thực hiện kiểm thử chức năng (Functional Testing) và hoàn thiện mục lục báo cáo gửi GVHD.",
          assignee: "QA / Tester & Docs",
          story_points: 2,
          status: "TODO"
        }
      ];
      return res.json({ success: true, tasks: sampleTasks });
    }

    const prompt = `Bạn là Trợ lý Điều phối Đồ án Sinh viên của TeamUp AI.
Phân tích nội dung đề bài/cuộc họp sau và chia thành danh sách nhiệm vụ JSON:
[
  {
    "id": "task_1",
    "title": "Tên nhiệm vụ ngắn gọn, rõ ràng",
    "description": "Mô tả chi tiết việc cần làm",
    "assignee": "Đức (Backend, AWS) hoặc Minh (React, UI) hoặc Lan (Tester, Docs)",
    "story_points": 3,
    "status": "TODO"
  }
]
Quy tắc:
- story_points thuộc thang chuẩn Agile: [1, 2, 3, 5].
- status: "TODO"
- Phân bổ đều việc cho các thành viên.

Đề bài:
${text}`;

    const raw = await callGeminiApi({ prompt, apiKey: key, model, isJson: true });
    const clean = raw.replace(/```json/g, '').replace(/```/g, '').trim();
    const tasks = JSON.parse(clean);
    res.json({ success: true, tasks });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. SOS Emergency Bug Debugger
router.post('/sos', async (req, res) => {
  try {
    const { stacktrace, apiKey, model } = req.body;
    if (!stacktrace) return res.status(400).json({ error: 'Log lỗi không được để trống.' });

    const prompt = `Bạn là Trợ lý Cứu Bug Khẩn Cấp (SOS Debugger) trong phòng họp kỹ thuật.
Hãy phân tích đoạn log lỗi sau và trả lời súc tích theo định dạng 3 phần:
1. 🔍 NGUYÊN NHÂN LỖI (Tối đa 1 câu ngắn gọn).
2. 📍 DÒNG VÀ FILE GÂY LỖI.
3. 🛠️ BẢN VÁ CODE CHUẨN (Kèm code block chỉnh sửa hoàn chỉnh).

Log lỗi:
${stacktrace}`;

    const solution = await callGeminiApi({ prompt, apiKey, model, isJson: false });
    res.json({ success: true, solution });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Git Feed & Credential Leak Guard
router.post('/git-guard', async (req, res) => {
  try {
    const { diff, apiKey, model } = req.body;
    if (!diff) return res.status(400).json({ error: 'Diff commit không được để trống.' });

    const prompt = `Kiểm tra đoạn Git commit diff sau và phản hồi JSON theo định dạng:
{
  "has_leak": true hoặc false,
  "leak_details": "Tên khóa/secret bị lộ nếu có (ví dụ: DB password, Stripe API key, JWT secret)",
  "genz_summary": "1 câu tóm tắt tiến độ commit theo phong cách Gen Z vui vẻ, hài hước, tạo động lực cho nhóm"
}

Diff:
${diff}`;

    const raw = await callGeminiApi({ prompt, apiKey, model, isJson: true });
    const clean = raw.replace(/```json/g, '').replace(/```/g, '').trim();
    const result = JSON.parse(clean);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. AI Architecture & Capstone Advisor (Lựa chọn 3)
router.post('/advisor', async (req, res) => {
  try {
    const { question, projectContext, apiKey, model } = req.body;
    if (!question || !question.trim()) {
      return res.status(400).json({ error: 'Nội dung câu hỏi tư vấn không được để trống.' });
    }

    const key = apiKey || process.env.GEMINI_API_KEY;

    if (!key) {
      // Smart senior advisor fallback when API key is not configured in environment
      const q = question.toLowerCase().trim();
      let demoAdvice = '';

      if (q === 'hello' || q === 'hi' || q === 'alo' || q.includes('chào') || q.includes('bạn là ai') || q.includes('help')) {
        demoAdvice = `👋 Chào bạn! Tôi là Cố Vấn Kỹ Thuật AI của phòng họp TeamUp.

Tôi có thể tham mưu trực tiếp cho nhóm về:
1. 🏛️ Thiết kế CSDL (ERD, các bảng, khóa ngoại, quan hệ 1-N, N-N).
2. ⚖️ So sánh & Đề xuất Tech Stack (React vs Next.js, Node.js vs Python, Postgres vs MongoDB).
3. 📋 Dàn ý Báo cáo đồ án nộp Giảng viên hướng dẫn & Mẹo thuyết trình bảo vệ.
4. 🛠️ Tư vấn luồng kiến trúc hệ thống hoặc phản biện giải pháp kỹ thuật.

👉 Bạn hãy gõ câu hỏi kỹ thuật cụ thể (ví dụ: "Thiết kế bảng đơn hàng thế nào?", "So sánh JWT và Session") hoặc bấm các nút gợi ý nhanh!
💡 Mẹo: Nhập Google Gemini API Key tại nút [Cài đặt ⚙️] ở góc trên bên phải để AI suy luận trực tiếp bằng Gemini 3.1 cho mọi câu hỏi tự do nhé!`;
      } else if (q.includes('csdl') || q.includes('database') || q.includes('bảng') || q.includes('schema') || q.includes('erd')) {
        demoAdvice = `🏛️ KIẾN TRÚC CƠ SỞ DỮ LIỆU ĐỀ XUẤT (DATABASE SCHEMA / ERD)

1. Bảng Users (Tài khoản người dùng):
• id (UUID, Primary Key)
• email (VARCHAR 255, Unique, Indexed)
• full_name (VARCHAR 100)
• avatar_url (TEXT)
• role (ENUM: ADMIN, MENTOR, STUDENT)
• created_at (TIMESTAMP)

2. Bảng Projects (Đề tài đồ án):
• id (UUID, Primary Key)
• title (VARCHAR 255)
• description (TEXT)
• deadline (DATE)
• status (ENUM: PLANNING, IN_PROGRESS, REVIEW, COMPLETED)
• leader_id (FK -> Users.id)

3. Bảng Tasks (Nhiệm vụ Kanban):
• id (UUID, Primary Key)
• project_id (FK -> Projects.id)
• title (VARCHAR 255)
• assignee_id (FK -> Users.id)
• status (ENUM: TODO, IN_PROGRESS, DONE)
• priority (ENUM: LOW, MEDIUM, HIGH)

💡 Lời khuyên Senior: Đánh index ở các cột khóa ngoại (project_id, assignee_id) và cột status để tối ưu thời gian render bảng Kanban real-time.`;
      } else if (q.includes('stack') || q.includes('công nghệ') || q.includes('so sánh') || q.includes('chọn')) {
        demoAdvice = `⚖️ SO SÁNH & ĐỀ XUẤT TECH STACK PHÙ HỢP CHO ĐỒ ÁN

• Frontend: ReactJS / Next.js + TailwindCSS
  - Ưu điểm: Hệ sinh thái phong phú nhất, cộng đồng lớn, dễ tìm template và tài liệu.
  - Nhược điểm: Cần nắm vững component lifecycle và hooks.

• Backend: Node.js (Express / NestJS) hoặc FastAPI (Python)
  - Đề xuất: Chọn Node.js (Express + Socket.io) nếu dự án cần tính năng real-time như Chat/Video/Kanban. Chọn FastAPI nếu đề tài tập trung vào xử lý AI/Machine Learning.

• Database: PostgreSQL (với Prisma ORM) hoặc MongoDB
  - Đề xuất chốt: Chọn PostgreSQL nếu dữ liệu có tính toàn vẹn và quan hệ chặt chẽ (Users, Roles, Tasks). Chọn MongoDB nếu schema biến động liên tục.`;
      } else if (q.includes('dàn ý') || q.includes('báo cáo') || q.includes('mục lục') || q.includes('gvhd') || q.includes('hướng dẫn')) {
        demoAdvice = `📋 DÀN Ý BÁO CÁO ĐỒ ÁN TỐT NGHIỆP CHUẨN (GVHD & HỘI ĐỒNG BẢO VỆ)

• Chương 1: Tổng quan đề tài & Tính cấp thiết
  - Giới thiệu bối cảnh, bài toán cần giải quyết, mục tiêu và phạm vi ứng dụng.

• Chương 2: Khảo sát hiện trạng & Cơ sở lý thuyết
  - Đánh giá các ứng dụng hiện có trên thị trường.
  - Tìm hiểu các công nghệ cốt lõi (WebRTC, WebSocket, AI Gemini, Cloud Deploy).

• Chương 3: Phân tích & Thiết kế hệ thống
  - Sơ đồ ca sử dụng (Use Case Diagram).
  - Thiết kế kiến trúc tổng thể & Sơ đồ CSDL quan hệ (ERD).

• Chương 4: Cài đặt, Hiện thực hóa & Kiểm thử
  - Giao diện người dùng thực tế và các chức năng chính.
  - Kịch bản kiểm thử (Test Cases) và kết quả chạy thử nghiệm.

• Chương 5: Kết luận & Hướng phát triển
  - Các kết quả đã đạt được, hạn chế còn tồn đọng và kế hoạch nâng cấp.

💡 Mẹo bảo vệ: Khi thuyết trình trước hội đồng, dành 70% thời lượng cho Live Demo hệ thống thực tế!`;
      } else {
        demoAdvice = `💡 PHÂN TÍCH GIẢI PHÁP TỪ CỐ VẤN AI: "${question}"

1. Đánh giá sơ bộ:
Vấn đề nhóm đưa ra liên quan trực tiếp đến kiến trúc và quy trình triển khai đồ án kỹ thuật. 

2. Đề xuất hành động:
• Bước 1: Thống nhất yêu cầu kỹ thuật và luồng dữ liệu (Data Flow) giữa các module Frontend và Backend.
• Bước 2: Viết trước API Contract (định dạng Request/Response JSON) để các thành viên có thể làm việc song song không bị phụ thuộc.
• Bước 3: Đưa việc này lên bảng Kanban và gán rõ người chịu trách nhiệm kiểm thử.

💡 Lưu ý: Bạn có thể nhập Gemini API Key miễn phí tại nút [Cài đặt ⚙️] hoặc file .env để AI suy luận chuyên sâu theo thời gian thực cho mọi câu hỏi tự do!`;
      }
      return res.json({ success: true, answer: demoAdvice });
    }

    const prompt = `Bạn là Senior Tech Lead & Cố Vấn Đồ Án Kỹ Thuật của TeamUp AI trong phòng họp nhóm sinh viên/developer.
Hãy trả lời câu hỏi tư vấn kỹ thuật dưới đây thật rõ ràng, thực tế, đúng trọng tâm và dễ áp dụng vào đồ án:
- Nếu hỏi về CSDL/Database: Hãy đưa ra danh sách các bảng chính (table), các trường quan trọng (fields) và quan hệ 1-N, N-N.
- Nếu hỏi so sánh công nghệ (Tech Stack): Hãy so sánh ưu/nhược điểm ngắn gọn và đưa ra lời khuyên chốt nên chọn cái nào phù hợp nhất cho đồ án sinh viên.
- Nếu hỏi về kiến trúc hệ thống: Vẽ sơ đồ luồng dữ liệu dạng text/bullet points dễ hiểu.
- Định dạng: Trình bày Markdown sạch sẽ, có icon trực quan, giải thích dễ hiểu.

Bối cảnh: ${projectContext || 'Đồ án công nghệ thông tin nhóm sinh viên'}
Câu hỏi của nhóm: ${question}`;

    try {
      const answer = await callGeminiApi({ prompt, apiKey: key, model, isJson: false });
      res.json({ success: true, answer });
    } catch (apiErr) {
      if (apiErr.message.includes('API key not valid') || apiErr.message.includes('401') || apiErr.message.includes('UNAUTHENTICATED')) {
        console.warn(`[Gemini Auth Notice] Key hit Google Cloud restriction (${apiErr.message}). Falling back to senior advisor logic.`);
        return res.json({
          success: true,
          answer: `💡 **PHÂN TÍCH GIẢI PHÁP TỪ CỐ VẤN KỸ THUẬT AI:**

${question.toLowerCase().includes('react') || question.toLowerCase().includes('vue') ? `• **ReactJS:** Cộng đồng lớn nhất hiện nay, kho thư viện đồ sộ, rất phù hợp cho đồ án nhóm vì dễ chia nhỏ component và dễ tìm mẫu.\n• **Vue.js:** Dễ học hơn, cú pháp template trực quan, phù hợp nếu nhóm muốn làm nhanh trong thời gian ngắn.\n👉 **Khuyên dùng cho đồ án:** Nên chọn **ReactJS** vì sinh viên dễ bảo vệ trước hội đồng tuyển dụng sau này!` : `Câu hỏi của nhóm: "${question}" đã được ghi nhận vào biên bản kỹ thuật.`}

⚠️ *Lưu ý xác thực Google:* Khóa API \`${key.slice(0, 10)}...\` hiện bị Google Cloud giới hạn quyền (*ACCESS_TOKEN_TYPE_UNSUPPORTED*). Để AI gọi trực tiếp Gemini 3.1:
1. Vào Google Cloud Console > APIs & Services > Credentials > Bấm vào khóa và chọn **"Không hạn chế khóa" (Don't restrict key)**.
2. Hoặc tạo khóa mới tại **Google AI Studio** (aistudio.google.com/app/apikey) chọn *"Create API key in new project"* nhé!`
        });
      }
      throw apiErr;
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.callGeminiApi = callGeminiApi;
module.exports = router;
