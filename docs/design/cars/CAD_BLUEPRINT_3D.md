# CAD 3D Blueprint & Material Specification (`APEX-25 SPEC`)

Bản vẽ kỹ thuật tọa độ chi tiết làm chuẩn duy nhất để dựng mô hình xe 3D trong `src/renderers/f1CarBuilder.ts` và sinh kết cấu trong `src/renderers/proceduralTextures.ts`.

---

## 1. Mặt cắt thân chính & Mũi xe (`Monocoque + Droop Nose + Coke-Bottle Spine`)

Dựng bằng hàm `buildLoftedShell` (superellipse liên tục từ mũi `+Z` đến đuôi `-Z`, vector pháp tuyến hướng ra ngoài):

| Trạm (Station) | `Z` (m) | Tâm `cy` (m) | Bán rộng `rx` (m) | Cao trên `ryTop` | Cao dưới `ryBot` | Ghi chú hình học |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| S0 — Mũi phẳng | `+2.74` | `0.155` | `0.115` | `0.026` | `0.018` | Tựa sát trên cánh gió trước |
| S1 — Mũi trước | `+2.42` | `0.215` | `0.168` | `0.052` | `0.036` | Vuốt mượt không nhọn kim |
| S2 — Cầu trước | `+1.96` | `0.315` | `0.215` | `0.095` | `0.072` | Neo tay đòn trước |
| S3 — Vách trước | `+1.46` | `0.395` | `0.258` | `0.132` | `0.115` | Đỉnh mặt sàn mũi phẳng |
| S4 — Bulkhead | `+0.98` | `0.425` | `0.300` | `0.160` | `0.165` | Chân trụ trung tâm Halo |
| S5 — Trước khoang lái | `+0.48` | `0.415` | `0.335` | `0.175` | `0.210` | Ôm khoang lái thấp gọn |
| S6 — Giữa khoang lái | `-0.12` | `0.410` | `0.345` | `0.180` | `0.225` | Vị trí mũ bảo hiểm tay đua |
| S7 — Sau khoang lái | `-0.60` | `0.425` | `0.320` | `0.225` | `0.240` | Chuyển tiếp vào nắp máy |
| S8 — Giữa động cơ | `-1.16` | `0.395` | `0.255` | `0.200` | `0.225` | Bắt đầu thắt eo |
| S9 — Thắt eo Coke-Bottle | `-1.70` | `0.345` | `0.175` | `0.155` | `0.175` | Thu hẹp mạnh trước trục sau |
| S10 — Vỏ hộp số | `-2.18` | `0.315` | `0.115` | `0.110` | `0.120` | Neo tay đòn sau |
| S11 — Khung đuôi | `-2.54` | `0.300` | `0.082` | `0.080` | `0.085` | Nối đèn hậu & ống xả |

---

## 2. Sidepod Liền Khối & Gờ Nắp Máy Cannon (`Left / Right Symmetric`)

### A. Sidepod Overbite + Downwash Ramp
- Bắt đầu bằng mép trên *overbite* nhô ra tại `Z = +0.58 m`, `Y = 0.51 m`, rộng ngoài tới `X = ±0.74 m`.
- Mép trong của khối sidepod ăn sâu vào trong monocoque (`|cx| - rx <= 0.14 m`) để **loại bỏ 100% khe hở**, tạo thành một thân vỏ đúc nguyên khối mượt mà.
- Khoang cửa nạp radiator màu carbon đen nhám thụt sâu ngay dưới môi *overbite* tại `Z = +0.44 m`.
- Dốc *downwash* trượt mượt từ `Y = 0.41 m` (`Z = +0.34 m`) xuống `Y = 0.17 m` (`Z = -1.78 m`), nối liền xuống sàn Venturi phía sau.

### B. Rãnh Nắp Máy "Cannon / Bazooka" (Red Bull RB20 / Ferrari SF-24)
- Hai khối vai thuôn dài đặt ở `X = ±0.21 m`, chạy từ sau ống nạp khí (`Z = -0.52 m, Y = 0.62 m`) vuốt dài tới đuôi xe (`Z = -1.96 m, Y = 0.43 m`), tạo rãnh khí động học rõ nét hai bên vây cá mập trung tâm.

### C. Roll Hoop Airbox, Shark Fin & T-Cam
- **Airbox Fairing**: Đỉnh cao đúng chuẩn FIA **`Y = 0.950 m`** tại `Z = -0.34..-0.48 m`, mặt trước có hốc nạp khí tam giác/oval màu carbon tối.
- **Dorsal Shark Fin**: Dải vây mỏng dày `18 mm` chạy từ `Z = -0.58 m` tới `Z = -2.06 m`.
- **T-Cam**: Chân gắn carbon cao `0.09 m` đặt trên đỉnh airbox, cụm camera ngang rộng `0.38 m` ở cao độ `Y = 1.055 m`.

---

## 3. Hệ thống Cánh gió, Sàn xe & Bánh xe (Chính xác 1:1 FIA)

### A. Cánh gió trước 4 tầng (`Z = +2.84 .. +2.24 m`, Rộng `2.000 m`)
- **Element 1 (Mainplane)**: `halfSpan = 0.985 m`, `zCenter = 2.71 m`, `yCenter = 0.082 m`, `chord = 0.25 -> 0.19 m`, `sweepBack = 0.14 m`, `AoA = 0.07 rad`.
- **Element 2 (Mid-Flap 1)**: `halfSpan = 0.980 m`, `zCenter = 2.55 m`, `yCenter = 0.125 m`, `chord = 0.20 -> 0.16 m`, `sweepBack = 0.12 m`, `AoA = 0.16 rad`.
- **Element 3 (Mid-Flap 2)**: `halfSpan = 0.975 m`, `zCenter = 2.41 m`, `yCenter = 0.175 m`, `chord = 0.16 -> 0.13 m`, `sweepBack = 0.10 m`, `AoA = 0.25 rad`.
- **Element 4 (Upper Gurney Flap)**: `halfSpan = 0.965 m`, `zCenter = 2.30 m`, `yCenter = 0.220 m`, `chord = 0.11 -> 0.10 m`, `sweepBack = 0.08 m`, `AoA = 0.33 rad`.
- **Endplates + Diveplanes**: Căn chính xác `Z = 2.18 .. 2.70 m` tại `X = ±0.988 m`, nghiêng nhẹ ra ngoài `-0.09 rad`, kèm 4 cặp thanh *flap adjusters* nối giữa các tầng cánh.

### B. Cánh gió sau (`Z = -2.30 .. -2.76 m`, Rộng `950 mm`)
- **Beam Wing**: `halfSpan = 0.460 m`, `zCenter = -2.52 m`, `yCenter = 0.415 m`.
- **Mainplane (Spoon Curve)**: `halfSpan = 0.468 m`, `zCenter = -2.52 m`, `yCenter = 0.805 m`.
- **DRS Top Flap**: Trục xoay tại `Z = -2.66 m, Y = 0.925 m`, `halfSpan = 0.460 m`, mở góc `-0.50 rad` khi DRS kích hoạt.
- **Rear Endplates**: Đặt tại `X = ±0.475 m`, phủ chính xác `Z = -2.30 .. -2.76 m`, cao `Y = 0.34 .. 0.98 m`, kèm tấm sơn đội đua áp sát mặt ngoài.

### C. Bánh xe, Hệ thống treo & Hốc phanh
- **Bánh trước**: Tâm `(±0.8475, 0.360, +1.840)`, đường kính `0.720 m`, rộng `0.305 m`.
- **Bánh sau**: Tâm `(±0.7975, 0.360, -1.760)`, đường kính `0.720 m`, rộng `0.405 m`.
- **Hốc gió phanh carbon (*Brake Ducts*)**: Cụm khí động học gắn cố định vào cụm moay-ơ không xoay tại mặt trong mỗi bánh xe (ôm đĩa phanh phát sáng khi phanh gấp).
- **Cánh hướng dòng bánh trước**: Dải carbon cong ôm sát phía trên mép trong lốp trước tại `X = ±0.665 m`.

---

## 4. Vật liệu PBR & Ngân sách Hiệu năng (Performance Budget)

| Nhóm vật liệu | Loại vật liệu Three.js | Metalness | Roughness | Clearcoat | Ghi chú tối ưu |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Primary Body** (Xe người chơi) | `MeshPhysicalMaterial` | `0.58` (Metallic) | `0.18` | `1.0` (`0.08`) | Gộp toàn bộ thân sơn chính vào **1 Mesh** |
| **Primary Body** (19 Xe AI) | `MeshStandardMaterial` | `0.54` | `0.24` | — | Nhẹ GPU gấp 2×, vẫn phản chiếu `RoomEnvironment` sắc nét |
| **Secondary Trim** | `MeshStandardMaterial` | `0.38` | `0.38` | — | Gộp vây cá mập, cánh chính, ống xả thành **1 Mesh** |
| **Accent Aero** | `MeshStandardMaterial` | `0.55` | `0.24` | — | Gộp sọc đua, mép cánh trên, T-Cam thành **1 Mesh** |
| **Carbon Fiber Aero** | `MeshStandardMaterial` | `0.26` | `0.46` | — | Vân Carbon dệt chéo 2×2 + bump map; gộp sàn, Halo, treo, hốc phanh, khe tản nhiệt 6 nan thành **1 Mesh** |
| **Brushed Titanium / Machined Alloy** | `MeshStandardMaterial` | `0.94` | `0.18` | — | Nhóm tĩnh thứ 5 (`envMapIntensity: 1.4`): ống Pitot đa nhánh, thanh chống sàn chống porpoising, cụm ống xả trung tâm + 2 wastegate, cần kéo DRS, gương kính, lá chỉnh cánh trước, khe cánh gió sau |
| **Conformal Livery Decal Atlas** | `MeshStandardMaterial` | `0.22` | `0.34` | — | Bản đồ UV 4 vùng (`1024×512` anisotropic, `polygonOffset`): số mũi xe + huy hiệu, logo hông sidepod, banner cánh gió DRS, số vây cá mập |
| **Pirelli Tire Rubber (Tread)** | `MeshStandardMaterial` | `0.05` | `0.86` | — | Cao su slick sinh thủ công có vân micro-grain + đường khuôn đúc giữa + `bumpMap` tương phản sâu với mâm bóng |
| **Tire Sidewall + Wheel Cover** | `MeshStandardMaterial` | `0.20` | `0.48` | — | 1 vật liệu dùng chung cho cả 4 bánh mỗi xe (`512×512` anisotropic): 10 cánh rãnh ốp khí động học, đinh tán titan viền vành, ốc khóa trung tâm lục giác CNC |

---

## 5. Gói Nâng Cấp Chi Tiết Đỉnh Cao (`APEX-25 FLAGSHIP SPEC`)

Mọi chi tiết cơ khí, khí động học và đồ họa buồng lái được nâng cấp toàn diện nhưng vẫn giữ nguyên kỷ luật gộp bộ đệm tĩnh (**~13–14 draw calls / xe người chơi**, AI nhẹ hơn cho tốc độ khung hình 60–120 FPS):

1. **Khí động học & Tản nhiệt chuẩn xưởng FIA**:
   - **Cụm camera truyền hình trên mũi xe**: Hai pod carbon thuôn dài gắn hai bên sống mũi (`Z = +1.52 m`) kèm ống kính thủy tinh/titan phản chiếu hướng về trước.
   - **Ống Pitot đo tốc độ khí động**: Cột cảm biến đa nhánh kim loại đặt trên sống mũi (`Z = +1.30 m`).
   - **Hốc nạp "Ear Scoops" cạnh Roll Hoop**: Hai hốc phụ nạp khí làm mát dầu/ERS ngay hai bên cổ nạp khí động cơ (`X = ±0.165 m, Y = 0.805 m`).
   - **6 nan tản nhiệt Carbon dập nổi (Engine Cooling Louvers)**: 6 lá gió carbon nghiêng 3D xếp lớp trên mỗi vai nắp máy *cannon* giúp phân tách luồng khí nóng chuẩn RB20 / SF-24.
   - **Hốc nạp Radiator có khung vát & lõi tản nhiệt nhôm**: Thay khối phẳng bằng viền carbon vát khí động + lõi nhôm lưới thụt sâu bên trong sidepod.
   - **Thanh chống sàn Titan (*Anti-Porpoising Floor Stays*)**: Thanh giằng kim loại nối giữa nắp máy và mép sàn Venturi phía sau (`X = ±0.64 m`).
   - **Đuôi xe tinh xảo**: Ống xả trung tâm kèm 2 ống phụ *wastegate* phủ titan nhiệt, cần kéo thủy lực DRS nối trụ trung tâm tới mép trên lá gió, gờ *Gurney trim* cho bộ khuếch tán sau, và 4 lá cắt xoáy trên mép sau *rear endplates*.

2. **Cụm phanh & Bánh xe 18-inch chuẩn cơ khí**:
   - **Cụm phanh 6-piston Brembo vàng Anodized**: Cùm phanh điêu khắc ôm sát đĩa phanh phát sáng bên trong cả 4 moay-ơ bánh xe người chơi, kèm vỏ chụp *cake-tin* carbon và ống nạp gió phanh nhiều lớp.
   - **Bề mặt lốp Slick PBR**: Kết cấu gai mòn vi mô (*micro-graining*) + vệt lăn bóng nhẹ ở tâm lốp + `bumpMap` thật, kết hợp thành lốp sắc nét với 10 rãnh ốp vành khí động học và ốc trung tâm CNC.

3. **Buồng lái, Tay đua & Vô-lăng Butterfly Carbon HD**:
   - **Kính chắn gió Polycarbonate trong suốt**: Vòng kính cong mờ thấp đặt ngay mép trước khoang lái (`Z = +0.48 m, Y = 0.625 m`) không che khuất tầm nhìn màn hình OLED.
   - **Mũ bảo hiểm F1 họa tiết đa lớp & kính Iridium**: Kết cấu riêng theo số xe & màu đội (`512×256` kiểu Bell HP77 / Schuberth SF4), kết hợp kính chắn gió `MeshPhysicalMaterial` phủ ánh kim `iridescence: 0.88` và vai áo đua ẩn tự động ở góc nhìn Cockpit POV.
   - **Vô-lăng Butterfly Carbon + Màn hình OLED `512×256`**: Trang bị đầy đủ núm xoay mã hóa màu FIA (đỏ/vàng/xanh lam/xanh lá/cam), lẫy sang số + lẫy côn carbon phía sau, và màn hình OLED HD hiển thị 15 đèn chuyển số, cấp số, tốc độ, RPM, trạng thái DRS, Delta, Brake Bias (`BBAL`) và thanh pin ERS theo thời gian thực.

4. **Hệ thống Decal UV Đúc Áp Sát Thân Xe (Conformal Decal Atlas)**:
   - Tự động tái tạo và đồng bộ trực tiếp khi người chơi đổi màu sơn, tên đội hoặc số xe trong **HSL Livery Studio**: số xe + huy hiệu mũi xe, dòng chữ hông sidepod, banner cánh gió sau di chuyển đồng bộ theo lá DRS khi đóng/mở, và số xe trên vây cá mập.

