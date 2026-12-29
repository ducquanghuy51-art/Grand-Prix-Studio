# FIA Formula 1 Technical Regulations (2024–2025) — Master Dimensional Spec

Tài liệu này chốt bảng kích thước tiêu chuẩn theo **FIA Formula 1 Technical Regulations (2024–2025 Ground-Effect Era)** và ánh xạ chính xác `1:1` sang hệ tọa độ không gian 3D của game (`1.0 unit = 1.0 meter`).

---

## 1. Hệ quy chiếu tọa độ 3D của xe (Car Local Coordinate System)

- **Gốc tọa độ `(0, 0, 0)`**: Nằm trên mặt phẳng mặt đường nhựa (`Y = 0`), chính giữa chiều ngang xe (`X = 0`), gần trọng tâm khoang lái (`Z = 0`).
- **Trục `+Z`**: Hướng về phía trước mũi xe (Forward).
- **Trục `-Z`**: Hướng về phía đuôi xe & cánh gió sau (Rearward).
- **Trục `+Y`**: Hướng thẳng đứng lên trời (Up, mặt đường = `0.000 m`).
- **Trục `±X`**: Trái (`-X`) và Phải (`+X`) đối xứng qua mặt phẳng trung tâm.

---

## 2. Bảng kích thước tiêu chuẩn FIA (Millimeters → Three.js Meters)

| Hạng mục kỹ thuật | Chuẩn FIA 2024–2025 (mm) | Giá trị 3D (m) | Tọa độ áp dụng trong `f1CarBuilder.ts` |
| :--- | :--- | :--- | :--- |
| **Tổng chiều dài xe (Overall Length)** | `5,550 – 5,630 mm` | **`5.600 m`** | Mũi cánh trước `Z = +2.84 m` → Mép sau cánh gió sau `Z = -2.76 m` |
| **Chiều dài cơ sở (Wheelbase)** | Tối đa `3,600 mm` | **`3.600 m`** | Trục bánh trước `Z = +1.84 m`, Trục bánh sau `Z = -1.76 m` |
| **Tổng chiều rộng xe (Overall Width)** | Tối đa `2,000 mm` | **`2.000 m`** | Mép ngoài cùng bánh xe & cánh gió trước `X = ±1.000 m` |
| **Tỷ lệ Dài / Rộng (Aspect Ratio)** | `2.80 : 1` | **`2.80 : 1`** | Tạo dáng dài, thấp, sắc lẹm chuẩn F1 ngoài đời thực |
| **Chiều cao khung Roll Hoop / Airbox** | `950 mm` | **`0.950 m`** | Đỉnh vỏ ống nạp khí `Y = 0.950 m` (T-Cam đỉnh `Y = 1.055 m`) |
| **Khoảng sáng gầm sàn xe (Ride Height)** | `30 – 70 mm` (động) | **`0.068 m`** | Mặt dưới sàn Venturi `Y = 0.068 m`, ván Plank trung tâm `Y = 0.055 m` |

---

## 3. Kích thước Lốp & Mâm 18-Inch Pirelli (FIA Tyre Spec)

| Thông số lốp | Chuẩn Pirelli FIA (mm) | Giá trị 3D (m) | Vị trí tâm trục bánh (`X, Y, Z`) |
| :--- | :--- | :--- | :--- |
| **Đường kính ngoài lốp (Outer Diameter)** | `720 mm` | **`0.720 m`** (`r = 0.360 m`) | Tâm trục bánh `Y = 0.360 m` (tiếp đất khít tại `Y = 0.000 m`) |
| **Đường kính mâm 18-inch (Rim Diameter)** | `457.2 mm` (63.5% đường kính lốp) | **`0.457 m`** (`r = 0.229 m`) | Ốp mâm khí động học chuẩn FIA phủ kín mặt ngoài |
| **Bề rộng lốp trước (Front Tire Width)** | `305 mm` | **`0.305 m`** | Tâm bánh `X = ±0.8475 m` → Mép ngoài `0.8475 + 0.1525 = 1.000 m` |
| **Bề rộng lốp sau (Rear Tire Width)** | `405 mm` | **`0.405 m`** | Tâm bánh `X = ±0.7975 m` → Mép ngoài `0.7975 + 0.2025 = 1.000 m` |

> **Lưu ý hình học quan trọng**: Do bề rộng tổng thể xe bị giới hạn nghiêm ngặt ở `2,000 mm`, tâm bánh sau (`±0.7975 m`) nằm **sâu vào trong hơn** tâm bánh trước (`±0.8475 m`) đúng `50 mm` mỗi bên để mép ngoài của cả 4 lốp đều thẳng hàng chính xác tại `X = ±1.000 m`.

---

## 4. Cánh gió, Sàn xe Venturi & An toàn Khoang lái (Art. 3 & Art. 12)

### A. Cánh gió trước (Front Wing — Article 3.9)
- **Bề rộng tối đa**: `2,000 mm` (`halfSpan = 0.990 m`, kèm tấm biên Endplate đến `±1.000 m`).
- **Số tầng cánh**: Đúng **4 tầng cánh khí động học** (1 Mainplane + 3 Flap xếp chồng, khe hở *slot gap* chuẩn xác, có thanh chỉnh góc cánh *flap adjusters* bằng kim loại).
- **Vị trí dọc trục Z**: Mũi cánh trước `Z = +2.84 m`, vuốt chéo lùi về sau đến `Z = +2.24 m` (cách mép trước lốp `40 mm`).
- **Khoảng sáng mặt đường**: `Y = 0.075 m` ở mép trước trung tâm, nâng nhẹ thành hình muỗng (*spoon arch*) ra hai đầu cánh.
- **Tấm biên Endplate**: Bo cong mềm mại liền mạch từ mép cánh lên trên (đặc trưng luật 2022–2025), nghiêng nhẹ ra ngoài kèm cánh vẩy *diveplane* tạo dòng xoáy *outwash*.

### B. Sàn xe Hiệu ứng Mặt đất (Venturi Floor & Diffuser — Article 3.5)
- **Chiều rộng tối đa sàn**: `1,600 mm` (`X = ±0.800 m`), mép ngoài có cánh biên *floor edge wing* uốn cong tới `±0.835 m`.
- **Mũi sàn (Front Bib / T-Tray)**: Nhô ra phía trước tại `Z = +0.96 m` nằm ngay dưới khung monocoque.
- **Cửa vào đường hầm Venturi**: 3 vách ngăn hướng dòng thẳng đứng (*Venturi inlet fences*) mỗi bên tại `Z = +0.85..+0.48 m`.
- **Bộ khuếch tán sau (Diffuser)**: Hất ngược lên từ `Z = -1.85 m` tới `Z = -2.42 m`, gồm 4 vách dẫn dòng dọc và vòm khuếch tán cao `0.29 m`.

### C. Cánh gió sau & Beam Wing (Rear Wing — Article 3.10)
- **Bề rộng tối đa**: `950 mm` (`X = ±0.475 m`, hẹp và sắc hơn rất nhiều so với cánh trước).
- **Vị trí dọc trục Z**: Tâm cánh `Z = -2.54 m`, tấm biên Endplate trải từ `Z = -2.30 m` tới `Z = -2.76 m`.
- **Chiều cao**:
  - **Beam Wing (cánh phụ tầng dưới)**: `Y = 0.42 m` (hỗ trợ hút khí từ Diffuser).
  - **Mainplane (cánh chính cong hình muỗng)**: `Y = 0.81 m`.
  - **DRS Top Flap (cánh đóng mở DRS)**: Trục xoay bản lề tại `Y = 0.925 m, Z = -2.67 m`, mở góc ~`30°` khi kích hoạt DRS (tạo khe mở `85 mm` đúng chuẩn FIA).
- **Tấm biên Rear Endplate**: Uốn cong liền khối lên mép trên, có khe thoát khí cắt rãnh phía sau (*rear endplate cutout*) và mảng sơn đội đua phẳng áp sát mặt ngoài.

### D. Khoang lái, Halo & Đèn hậu FIA (Article 12 & 14)
- **Khung Titan Halo**: Móc vào thành sau khoang lái (`Z = -0.34 m, Y = 0.66 m`), vươn cong bảo vệ mũ bảo hiểm lên đỉnh `Y = 0.885 m` tại `Z = +0.60 m`, nối xuống mũi khung bằng trụ khí động học trung tâm (*central pylon*).
- **Ống xả & Đèn mưa hậu**: Ống xả trung tâm Ø`90 mm` kèm 2 ống xả phụ *wastegate* mảnh đặt tại `Z = -2.60 m, Y = 0.41 m`; đèn LED nhấp nháy báo mưa/thu hồi ERS hình chữ nhật đứng đặt tại đuôi hộp hấp thụ xung lực (`Z = -2.74 m, Y = 0.28 m`).
