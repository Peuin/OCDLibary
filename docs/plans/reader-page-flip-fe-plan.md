# Plan FE: làm lại trình đọc với hiệu ứng "quyển sách thật"

Ngày: 05/12/2026. Tham chiếu hiệu ứng: https://www.khoaverse.fun/ (sách mẫu đã mở: Xứ Cát).

## 0. Quy tắc

- Chỉ tham chiếu **hành vi và thông số** dưới đây. Tự viết lại, **không copy code, ảnh, font, nhạc** của trang tham chiếu.
- Tuân thủ `CLAUDE.md`: Vue `<script setup lang="ts">`, handler là method reference, màu qua token trong `client/src/assets/theme/tokens.css` (không hardcode), icon `lucide`, i18n, responsive, không dùng em dash.
- Chỉ áp dụng cho chế độ **paginated**. Chế độ cuộn dọc (GD1-15) giữ nguyên.
- Có công tắc trong cài đặt đọc; `prefers-reduced-motion` thì tắt toàn bộ chuyển động.

## 1. Hiệu ứng tham chiếu

Nguồn: xem trực tiếp trên desktop (viewport khoảng 1192x789) và đọc CSS/JS của trang. **Phần mobile chỉ đọc từ code, chưa xem bằng mắt** nên cần FE kiểm lại trên điện thoại.

### 1.1 Khung quyển sách
| Thành phần | Thông số |
|---|---|
| Nền | Phủ toàn màn hình, radial gradient tối ấm, tâm ở 50% 35% |
| Cỡ trang desktop | cao `min(72vh, 44vw * 1.4)`, rộng `cao * 0.72` |
| Cỡ trang mobile (<768px) | rộng `min(88vw, 68vh * 0.72)`, cao `rộng / 0.72`, 1 trang |
| Trang | Nền giấy kem; lề trên dưới 9.5% và trái phải 8.5% bề rộng trang; chữ serif cỡ 4.3% bề rộng trang |
| Gáy sách | Gradient ngang trên mỗi trang: 14% sát gáy tối dần |
| Bo góc / bóng | Bo 5px ở cạnh ngoài; bóng lớn `0 40px 80px` đen 50% |
| Mở sách | Nền fade 0.45s; sách từ `scale(.94) translateY(14px)` về 0 trong 0.7s |
| Phụ trợ | Nút mũi tên tròn hai bên, thanh tiến độ 3px trên cùng, thanh công cụ dạng viên thuốc ở đáy, dòng "Trang x - y / tổng · % · còn lại", ruy băng đánh dấu ở mép trên trang, nút A-/A+ góc phải, bìa hiển thị một mình bên phải |

### 1.2 Lật trang desktop (2 trang)
- Container `perspective: 2800px`.
- Tạo một "tờ giấy" tạm rộng 1 trang, `transform-style: preserve-3d`, hai mặt `backface-visibility: hidden`, mặt sau xoay sẵn 180 độ.
- Tới: tờ đặt bên phải, trục là mép trái, xoay `rotateY 0 -> -180deg`. Mặt trước = trang phải hiện tại (n+1), mặt sau = trang trái mới (n+2). Nền dưới = trang trái cũ (n) và trang phải mới (n+3).
- Lui: đối xứng (trục mép phải, `0 -> 180deg`).
- Thời lượng **900ms**, easing `cubic-bezier(.55, .05, .25, 1)`.
- Đang lật thì khóa lệnh lật mới. Xong thì dựng lại 2 trang đích và gỡ tờ tạm.
- Nhảy xa (hơn 1 lượt, ví dụ mục lục) hoặc mobile thường: không lật 3D, dùng trượt + mờ: ra 180ms ease-in lệch 40px, vào 260ms ease-out.

### 1.3 Gấp trang theo ngón tay (mobile, chế độ toàn màn hình)
- Lớp tạm gồm: trang đích nằm dưới, trang hiện tại nằm trên, một dải "mép gấp".
- Với tiến độ `t` từ 0 đến 1: vị trí mép `edge = (1 - t) * 100%`; độ nghiêng `tilt = sin(t * π) * 4%`.
- Trang trên bị cắt bằng `clip-path: polygon` với đường chéo từ `edge + tilt` (trên) đến `edge - tilt` (dưới).
- Dải gấp rộng `sin(t * π) * 16%`, nghiêng theo đúng đường cắt (`skewX`), tô gradient: trong suốt -> bóng nhẹ -> màu mặt sau giấy -> sáng -> viền tối.
- Lật lui thì lấy đối xứng.
- Cử chỉ: bỏ qua dưới 9px ngang; hủy nếu kéo dọc hơn 12px và dọc > ngang, hoặc đang bôi chọn chữ, hoặc hai ngón.
- Thả tay: lật nếu `t > 0.25`, hoặc `t > 0.08` và vuốt nhanh dưới 280ms. Chạy nốt 180ms ease-out cubic (reduced motion: tức thì).
- Chạm đôi: thoát toàn màn hình. Ngoài toàn màn hình: vuốt hơn 45px thì chuyển trang.

## 2. Hiện trạng trong repo

| Định dạng | Code | Ghi chú |
|---|---|---|
| EPUB | `client/public/assets/foliate/paginator.js` | Mỗi section là 1 iframe, chia cột CSS, 2 trang là 2 cột của **cùng một** khung cuộn. Lật hiện tại (SCRUM-104, `#triggerPageFlip`) chỉ nghiêng cả khung 5 độ trong 450ms, không phải lật tờ giấy |
| PDF | `reader/pdf-v4/` (EmbedPDF) | Viewport cuộn; đã có spread và `findAdjacentPage` |
| Comic | `reader/cbz/` (`spread-layout.ts`) | Trang là ảnh, dễ làm lật nhất |
| Vỏ trình đọc | `reader/ReaderView.vue`, `ReaderHeader`, `ReaderFooter` | `ReaderView.vue` đã rất lớn: **không** thêm logic vào đây, tách composable/component |

## 3. EPUB: phương án đã chốt (double buffer)

**Quyết định của chủ sản phẩm (05/12/2026): mặt sau tờ giấy bắt buộc hiện chữ.** Vì vậy loại View Transitions (mặt sau trơn) và rasterize canvas (sai font, chậm). Dùng **bản sao trang bằng View phụ** trong paginator.

### 3.1 Dựa trên code hiện có
- `View` trong `paginator.js` đã đóng gói 1 iframe: `load(src, afterLoad, beforeRender)`, `render(layout)`, `columnize`. Dùng lại class này cho bản sao, không dựng thêm cả renderer.
- Cùng `src`, cùng `layout` (width, height, gap, columnWidth), cùng style thì chia cột giống nhau. Một "trang" của paginator là cả khung nhìn (`#size`), spread 2 cột; mỗi mặt giấy là nửa trái hoặc nửa phải của khung đó.
- Overlayer (highlight, kết quả tìm) là SVG ở document cha, có thể `cloneNode` sang mặt giấy với cùng offset.

### 3.2 Lật tới, từ spread p sang p+1
| Lớp | Nội dung | Nguồn |
|---|---|---|
| Nền trái (che tạm) | nửa trái của p | bản sao 1 |
| Mặt trước tờ giấy (bên phải) | nửa phải của p | bản sao 2 |
| Mặt sau tờ giấy | **nửa trái của p+1** | bản sao 3 |
| Nền phải | nửa phải của p+1 | renderer thật, đã nhảy tức thì sang p+1 dưới lớp che |

Trình tự: chuẩn bị 3 bản sao -> hiện lớp phủ -> renderer thật sang p+1 (không animate) -> xoay tờ giấy -> gỡ lớp phủ. Lật lui đối xứng.

### 3.3 Yêu cầu kỹ thuật
- Iframe **không được chuyển cha trong DOM** (sẽ tải lại). Vị trí các slot cố định, chỉ đổi section, offset cột và `transform` của wrapper.
- Làm nóng trước khi rảnh: sau mỗi lần relocate, chuẩn bị bản sao cho hướng tới; hướng lui chuẩn bị khi cần. Giới hạn tối đa 3-4 bản sao.
- Lật qua ranh giới chương: nạp section kề qua `sections[i].load()`, quản lý `unload` theo đếm tham chiếu như phần prefetch cuộn dọc (`#pendingSlots`), tránh thu hồi blob đang dùng.
- Đợi `load`, `fonts.ready`, ảnh decode. So số trang của bản sao với renderer thật; **lệch hoặc chưa sẵn sàng sau khoảng 150ms thì fallback trượt + mờ**, không để người đọc chờ.
- Đồng bộ lại bản sao khi đổi font, cỡ chữ, theme, lề, kích thước cửa sổ.
- Bản sao: `pointer-events: none`, `aria-hidden`, không nhận selection, TTS, relocate, không ghi tiến độ.
- Kéo theo tay rồi hủy: renderer thật chỉ chuyển khi commit; khi đang kéo dùng thêm 1 bản sao cho trang đích.
- Fixed-layout (`foliate-fxl`), chữ dọc: fallback trượt trong đợt này. RTL: làm sau khi LTR ổn.
- Tách logic ra file riêng (ví dụ `foliate/page-curl.js`), không nhồi thêm vào `paginator.js`.

### 3.4 Rủi ro cần spike trả lời (FE-0)
1. Safari / iOS: iframe trong `preserve-3d` + `backface-visibility: hidden` có thể nháy hoặc không ẩn mặt sau. Thử đầu tiên. Dự phòng: tự đổi `visibility` 2 mặt tại mốc 90 độ.
2. Bản sao có chia cột trùng khít renderer thật với EPUB tiếng Việt, font tùy chỉnh, nhiều ảnh không.
3. RAM và fps trên điện thoại tầm trung với 3-4 iframe.

Nếu spike không đạt ở rủi ro nào, báo lại chủ sản phẩm trước khi làm FE-6.

## 4. Kế hoạch

Thứ tự: FE-0 chạy trước (gỡ rủi ro EPUB), song song dựng phần dùng chung, chạy thử trên Comic, rồi PDF và EPUB. Giờ là ước lượng thô, chưa duyệt.

| # | Task | Nội dung | Giờ |
|---|---|---|---|
| FE-0 | Spike EPUB | Prototype double buffer (mục 3) lật 1 spread có chữ ở cả 2 mặt; trả lời 3 rủi ro mục 3.4 | 8-12 |
| FE-1 | Khung quyển sách | `reader/shared/components/BookStage.vue`: nền, cỡ trang, gáy, bóng, hiệu ứng mở sách, nút hai bên. Token mới `--reader-paper`, `--reader-paper-back`, `--reader-spine-shade`, `--reader-backdrop` cho light/dark/sepia | 8 |
| FE-2 | Lật 3D desktop | `PageFlipSheet.vue` (slot front/back) + `usePageFlip.ts` (trạng thái idle/animating, khóa, hủy, reduced motion, trượt + mờ khi nhảy xa). Web Animations API | 8-10 |
| FE-3 | Gấp trang mobile | `lib/page-fold-geometry.ts` (hàm thuần tính polygon/dải gấp, có unit test) + `usePageFoldGesture.ts` (ngưỡng mục 1.3) | 8-10 |
| FE-4 | Gắn vào Comic | Nối `CbzReaderView` + `useCbz`; preload ảnh trang kế/trước, giải phóng ảnh xa | 6 |
| FE-5 | Gắn vào PDF | Render trang kế/trước ra bitmap qua engine EmbedPDF, cache tối đa vài trang; khi zoom lớn hơn vừa trang thì tắt lật | 10-14 |
| FE-6 | Gắn vào EPUB | Theo mục 3: bản sao trang, làm nóng, qua chương, đồng bộ style và overlayer, fallback. Thay `#triggerPageFlip`; điều phối với `#onTouchMove` / `#onTouchEnd` | 28-40 |
| FE-7 | Phụ trợ | Thanh tiến độ 3px, ruy băng bookmark, dòng thông tin trang, toolbar viên thuốc (dùng lại header/footer hiện có, không mất chức năng) | 8 |
| FE-8 | Cài đặt | Tùy chọn "Hiệu ứng chuyển trang": Lật giấy / Trượt / Không. Lưu vào reader settings; nếu thêm field thì sửa `packages/types/src/reader-settings.ts` **và** DTO backend | 4 |
| FE-9 | QA | Xem mục 6 | 8 |

Tổng khoảng 96-120 giờ. Bản demo sớm cho EPUB desktop: FE-0, FE-1, FE-2, FE-6 (khoảng 52-70 giờ).

Tùy chọn, không làm nếu chưa được yêu cầu: đèn đọc chế độ tối (quầng sáng theo con trỏ), nhạc nền, kệ sách 3D ở trang chủ.

## 5. Tiêu chí nghiệm thu

0. **EPUB desktop 2 trang: trong suốt lúc lật, mặt sau tờ giấy hiện đúng chữ của trang trái kế tiếp, cùng font, cỡ, theme và highlight; không có mặt giấy trắng, chữ không soi ngược.**

1. Desktop 2 trang: bấm mũi tên, phím, hoặc vuốt thì một tờ giấy lật quanh gáy khoảng 900ms; không chớp trắng, không nhảy nội dung sau khi lật xong.
2. Mobile: trang gấp theo ngón tay; thả sớm thì trả về, quá ngưỡng thì lật; cuộn dọc và bôi chọn chữ không kích hoạt lật.
3. Bấm liên tục 10 lần không kẹt, không mất trang.
4. Mục lục, tìm kiếm, bookmark, mở theo CFI: dùng trượt + mờ, tới đúng vị trí.
5. Sau khi lật: bôi chọn, highlight, ghi chú, khung kết quả tìm kiếm đúng vị trí (không còn `transform` / `clip-path` sót lại).
6. TTS và đọc theo audio tự chuyển trang không bị hiệu ứng làm lệch.
7. Tiến độ đọc lưu đúng; hủy gấp trang thì **không** đổi tiến độ.
8. Reduced motion hoặc tùy chọn "Không": không có chuyển động.
9. Light, dark, sepia và theme tùy chỉnh đều đúng màu từ token.
10. Sách hàng nghìn trang: bộ nhớ không tăng theo số trang đã lật.

## 6. Test

- Unit (Vitest): hình học gấp trang tại t = 0, 0.5, 1 cho cả hai chiều; ngưỡng cử chỉ; máy trạng thái `usePageFlip`; hủy khi unmount.
- Giữ pass: `virtual-scroll.spec.ts`, `windowed-overlays.spec.ts`, `useFoliateInput.spec.ts`, `usePdfPagination.spec.ts`, `CbzReaderView.spec.ts`. Cập nhật test của SCRUM-104 nếu thay animation.
- Thiết bị thật: iOS Safari, Android Chrome, desktop Chrome/Safari/Firefox. Riêng RTL, chữ dọc và fixed-layout: nếu không hỗ trợ lật thì fallback trượt.
- Trước khi giao: `npx prettier --write .`, `npx eslint .`, typecheck, test.

## 7. Quyết định và câu hỏi còn mở

Đã chốt: mặt sau tờ giấy khi lật EPUB bắt buộc hiện chữ.

Giả định đang dùng: yêu cầu trên áp dụng cho chế độ 2 trang. Trên mobile 1 trang, khi gấp thấy chữ của trang đích bên dưới, còn dải mép gấp là mặt giấy trơn như trang tham chiếu.

Còn mở:
1. Giả định mobile ở trên có đúng không?
2. Phạm vi định dạng đợt đầu: cả EPUB, PDF, Comic hay chỉ EPUB?
3. Mobile: gấp trang chỉ ở chế độ toàn màn hình như trang tham chiếu, hay luôn bật?
4. "Lật giấy" là mặc định hay người dùng tự bật?
5. Có muốn kèm kệ sách 3D / nhạc nền / đèn đọc không (ngoài phạm vi plan này)?
