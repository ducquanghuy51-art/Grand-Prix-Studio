# Grand Prix Studio

Android 1.0.0 (1) · `com.ducquanghuy51.grandprixstudio`

React 19, Vite, Three.js/WebGL2 và Web Audio. Capacitor 8 đóng gói cùng mã đua, mô hình, shader, vật lý và camera. Game có Grand Prix, Sprint, Mùa giải, Time Trial và Thử thách trên Monza, Monaco, Spa, Suzuka và Singapore. Đua với AI hoặc chạy tính giờ, không có chế độ hai người cùng máy.

## Chạy web

Cài Node.js 24 và npm. Từ thư mục dự án chạy lần lượt

```sh
npm ci
npm run dev
```

Mở http://localhost:3000 hoặc http://localhost:3000/?autostart=1 để đua ngay. Dùng WASD hoặc mũi tên, Space cho DRS, Shift cho ERS, B vào pit, C đổi camera, R tua lại, P tạm dừng. Bản web giữ PWA.

```sh
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:gpu
```

`npm test` gọi `tsx --test src/core/core.test.ts`. Bài kiểm thử trình duyệt dùng bản dist vừa dựng và lưu ảnh vào screens. SwiftShader dùng nhánh phần mềm của bản web gốc, không dùng kết quả này để suy ra tốc độ hoặc độ trung thực của bóng trên GPU thật.

## Build và tải từ GitHub

1. Push nhánh lên GitHub hoặc chạy **Actions → Android 3D → Run workflow** trên nhánh có workflow.
2. Chọn lần chạy thành công đúng commit, tìm **Artifacts → grand-prix**. Đăng nhập GitHub để tải ZIP và giải nén. Gói review chứa ảnh kiểm thử. CI kiểm tra từng tệp trong dist Android so với assets/public trong APK.
3. Trên Galaxy Tab S10 FE, mở app-debug.apk bằng My Files. Cho phép ứng dụng quản lý tệp cài từ nguồn này nếu cần, sau đó thu hồi quyền. APK debug chỉ dành cho thử nghiệm.
4. Với máy đã ghép đôi ADB qua Wi-Fi, chạy `adb devices -l` rồi `adb -s IP:PORT install -r app-debug.apk`. Thay IP:PORT bằng địa chỉ kết nối đang hiển thị. Nếu khác chữ ký, cần dùng lại khóa ký cũ để giữ dữ liệu. Gỡ ứng dụng sẽ xóa dữ liệu. Khóa debug mặc định của các máy CI có thể khác nhau.

## Build APK/AAB bằng Android Studio hoặc dòng lệnh

1. Cài JDK 21, Android Studio, SDK Platform 36, Build Tools 36 và Platform Tools. Đặt JAVA_HOME và ANDROID_HOME.
2. Chạy `npm ci` rồi `npm run android:sync`. Lệnh này dựng Vite ở chế độ android, tạo dự án Gradle chuẩn trong android/ qua Capacitor lần đầu, áp dụng icon, splash, manifest và MainActivity từ scripts/android.mjs, rồi đồng bộ dist. Thay đổi phần native do script quản lý ngay trong script. Chạy lại android:sync sau khi đổi mã.
3. Với Android Studio chạy `npm run android:open`, đợi Gradle sync, chọn Build APK hoặc Generate Signed Bundle / APK. Chọn Android App Bundle và khóa phát hành khi phân phối.
4. Với dòng lệnh Linux/macOS chạy `cd android`, `chmod +x gradlew`, `./gradlew assembleDebug bundleRelease`. Trên Windows dùng `.\gradlew.bat assembleDebug bundleRelease`.
5. Lấy APK ở android/app/build/outputs/apk/debug/app-debug.apk và AAB chưa ký ở android/app/build/outputs/bundle/release/app-release.aab. AAB không dùng để cài trực tiếp.

## Checklist trên thiết bị thật

- Dùng WebView cập nhật và GPU WebGL2. Bản Android yêu cầu OpenGL ES 3, tăng tốc phần cứng và giữ khử răng cưa, DPR tối đa 1,5, bóng PCFSoft 512 × 512 và môi trường RoomEnvironment/PMREM gốc. Khi phát hiện dựng hình phần mềm, ứng dụng báo lỗi thay vì tự giảm chất lượng.
- Mở lần đầu khi không có mạng. Chữ Việt, tiếng động cơ, turbo, phanh, radio và năm đường đua phải hoạt động. Fontsource nằm trong APK. Mô hình, texture, môi trường và âm thanh được tạo bằng mã cục bộ. Android không đăng ký service worker.
- Xoay Tab và thử điện thoại ngang. Nếu hệ thống ép cửa sổ dọc, WebView tự xoay nội dung và tọa độ chạm. Vuốt cạnh để gọi thanh hệ thống. Kiểm tra HUD, tốc độ, vòng, thứ hạng, bản đồ, thời gian và các nút ở hai bên.
- Giữ ga bên phải và đánh lái trái/phải. Thêm phanh rồi thả phanh khi vẫn giữ ga. Thử nhấc từng ngón theo thứ tự khác nhau, chuyển ứng dụng và quay lại. Không được kẹt phím. Trong Setup & Hỗ trợ, thử tự ga, nút lái, thanh trượt, gyro, rung và độ nhạy. AI mặc định giữ tốc độ gốc, tùy chọn khác áp dụng ở chặng tiếp theo.
- Thử DRS tại vùng hợp lệ, ERS, pit, đổi 5 camera, cán kerb, phanh gấp và va chạm. So sánh phản xạ sơn, bóng xe, khán đài, mặt đường, trời, mưa, bụi nước, khói, tia lửa, vệt phanh với cùng điều kiện trên web.
- Back đóng bảng thiết lập, tạm dừng/tiếp tục cuộc đua, trở về Paddock từ kết quả hoặc thu nhỏ ở trang chủ. Chuyển nền phải ngắt tiếng, dừng mô phỏng và vòng vẽ. Khi mất WebGL, đợi khôi phục rồi tiếp tục. Kiểm tra kỷ lục, kết quả từng chặng, mùa giải và cài đặt sau khi mở lại. Phiên đang đua được giữ trong bộ nhớ khi chuyển nền, không khôi phục sau khi hệ điều hành hủy tiến trình.
