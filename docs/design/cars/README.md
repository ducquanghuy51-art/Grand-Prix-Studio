# Formula 1 Car Design Sources & Engineering Dossier

Thư mục `docs/design/cars/` lưu trữ toàn bộ nguồn tư liệu tham khảo kỹ thuật, thông số kích thước chuẩn **FIA Formula 1 Technical Regulations (2024–2025 Ground-Effect Era)**, phân tích khí động học của 4 đội đua hàng đầu thế giới, và bản vẽ tọa độ 3D chuẩn CAD dùng để dựng trực tiếp mô hình xe F1 trong `src/renderers/f1CarBuilder.ts`.

---

## 1. Danh mục tài liệu trong thư mục này

| Tệp tài liệu | Nội dung chính |
| :--- | :--- |
| [`FIA_2024_2025_REGULATIONS.md`](./FIA_2024_2025_REGULATIONS.md) | Bảng thông số kích thước chuẩn từng milimet theo Luật Kỹ thuật FIA 2024–2025 và quy đổi sang hệ tọa độ Three.js (mét). |
| [`CONSTRUCTOR_REFERENCES.md`](./CONSTRUCTOR_REFERENCES.md) | Phân tích chi tiết ngôn ngữ thiết kế khí động học của **Ferrari SF-24**, **Red Bull RB20**, **McLaren MCL38**, và **Mercedes-AMG W15**. |
| [`CAD_BLUEPRINT_3D.md`](./CAD_BLUEPRINT_3D.md) | Bản vẽ kỹ thuật 3D chi tiết từng bộ phận (tọa độ X/Y/Z, mặt cắt lofting, góc cánh gió, hệ thống treo, vật liệu PBR và ngân sách Draw Call). |

---

## 2. Nguồn tham khảo thiết kế chính thức (Authoritative Design Sources)

### A. Luật Kỹ thuật & Tiêu chuẩn Kích thước (Regulations & Standards)
1. **FIA Formula 1 Technical Regulations (2024 & 2025 Seasons)** — Fédération Internationale de l'Automobile (`fia.com`)
   - *Article 3 (Aerodynamic Components)*: Khung thể tích tham chiếu (Reference Volumes) cho cánh gió trước (Art. 3.9), cánh gió sau & Beam Wing (Art. 3.10), sàn xe hiệu ứng mặt đất Venturi & ván gỗ trung tâm Plank (Art. 3.5), và giới hạn chiều rộng tổng thể 2,000 mm.
   - *Article 12 & 13 (Safety Structures & Cockpit)*: Kết cấu khung bảo vệ Titan Grade-5 **Halo**, kích thước khoang lái tiêu chuẩn thoát hiểm và khung chống lật Roll Hoop (950 mm).
2. **Pirelli Motorsport F1 18-Inch Tyre Technical Specifications** (`pirelli.com` / FIA Tyre Regulations)
   - Quy chuẩn mâm 18 inch (~457.2 mm), đường kính ngoài lốp khô 720 mm, bề rộng lốp trước 305 mm, bề rộng lốp sau 405 mm, ốp mâm khí động học tiêu chuẩn FIA (Wheel Covers) và mã màu 5 hợp chất P Zero (Soft Red, Medium Yellow, Hard White, Intermediate Green, Full Wet Blue).

### B. Các bản thiết kế xe đua hàng đầu thế giới (Constructor Benchmarks)
3. **Scuderia Ferrari — SF-24 (2024/2025 Evolution)** (`ferrari.com/en-EN/formula1`, Formula1.com Technical Analysis)
   - *Đặc trưng ứng dụng*: Mũi xe phẳng rộng kiểu *spatula droop nose* nối liền tầng cánh chính; hốc gió *underbite* vát sâu kết hợp dốc *downwash ramp* dẫn luồng khí ôm sát sàn xe; khe thoát nhiệt động cơ gọn gàng dọc vai thân xe.
4. **Oracle Red Bull Racing — RB20 (2024/2025 Championship Benchmark)** (`redbullracing.com`, RacingNews365 Technical Analysis)
   - *Đặc trưng ứng dụng*: Mép trên cửa nạp *overbite* che chắn luồng khí nhiễu động; cặp rãnh vai *cannon/bazooka gullies* chạy dọc nắp động cơ dẫn khí sạch ra cánh sau; eo thắt *Coke-Bottle* cực gắt phía sau; hệ thống treo trước *pull-rod* và trụ cánh sau cổ thiên nga (*swan-neck pylons*).
5. **McLaren Racing — MCL38 (2024 Constructors' Champion)** (`mclaren.com/racing`, Giorgio Piola Technical Illustrations)
   - *Đặc trưng ứng dụng*: Cánh gió trước 4 tầng thích ứng với các tấm chỉnh góc cánh (*flap adjusters*); vách hướng dòng *Venturi inlet fences* 3 tầng dưới mép sàn trước; cánh biên sàn (*floor edge wing*) cuộn xoáy bịt kín gầm xe.
6. **Mercedes-AMG PETRONAS F1 Team — W15** (`mercedesamgf1.com`, Formula1.com Aero Breakdown)
   - *Đặc trưng ứng dụng*: Bố cục tay đòn kép carbon trước/sau thanh mảnh kết hợp hốc làm mát phanh (*carbon brake ducts*) gọn gàng; cánh hướng dòng trên bánh trước (*over-wheel wake deflectors*) và gương chiếu hậu khí động học 2 chân thanh mảnh.

### C. Phân tích & Bản vẽ Kỹ thuật Chuyên ngành (Technical Illustration & Telemetry Sources)
7. **Formula1.com — Tech Tuesday & Aero Analysis** (`formula1.com`) — Tài liệu phân tích cấu trúc sàn Venturi, Beam Wing, DRS Actuator và cách các đội quản lý luồng xoáy bánh trước (*front tyre wake*).
8. **Giorgio Piola Design & Motorsport.com Technical Drawings** (`giorgiopioladesign.com`) — Tham khảo tỷ lệ hình chiếu đứng/bằng/cạnh của bộ khuếch tán sau (Diffuser), ống xả trung tâm + van xả wastegate, và chi tiết vô-lăng bướm OLED carbon.
9. **TracingInsights FIA Dimension Database** (`tracinginsights.com`) — Xác thực tỷ lệ chiều dài cơ sở tối đa 3,600 mm, tổng chiều rộng 2,000 mm và tỷ lệ dài/rộng đặc trưng `2.80 : 1` của xe F1 kỷ nguyên 2022–2025.

---

## 3. Quy tắc kiểm chứng khi chuyển sang 3D (`f1CarBuilder.ts`)
- **Đúng tỷ lệ 1:1 (không bị lùn, béo hay ngắn cụt)**: Dài tổng `5.60 m`, chiều dài cơ sở `3.60 m`, rộng tổng `2.00 m` (tính cả mép ngoài lốp!), cao khung chống lật `0.95 m`.
- **Gầm thấp bám đường chuẩn hiệu ứng mặt đất**: Sàn xe và mép dưới cánh gió trước đặt ở độ cao `0.065–0.075 m` so với mặt đường nhựa.
- **Không dùng hình khối sơ khai thô kệch**: Toàn bộ thân vỏ, mũi xe, sidepod, nắp máy cannon và cánh gió đều dựng bằng lưới mặt cắt cong (*superellipse lofted shells*) và biên dạng khí động học (*cambered swept airfoils*) với vector pháp tuyến hướng ra ngoài đã kiểm chứng toán học.
- **Giữ hiệu năng 60–120 FPS**: Toàn bộ các bộ phận tĩnh được gộp thành đúng 4 mesh theo vật liệu (`primary`, `secondary`, `accent`, `carbon`) để giữ tổng số draw call cực thấp cho cả 20 xe trên đường đua.
