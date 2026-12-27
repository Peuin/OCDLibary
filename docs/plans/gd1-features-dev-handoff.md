# GD1: phân tích và bàn giao dev (16 task)

Ngày: 05/12/2026. Đối chiếu với `main` tại `83f0208`.
Phương pháp: đọc code và git log. **Chưa chạy test hay app** (workspace chưa có `node_modules`). Trạng thái "Đã có" nghĩa là code đã tồn tại, chưa phải đã nghiệm thu.

## 0. Đọc trước khi làm

- Tuân thủ `CLAUDE.md` / `AGENTS.md`: multi-user scope, `@RequirePermission` ở backend, Vue `<script setup>`, event handler là bare method reference, i18n, không dùng em dash, migration chỉ sinh bằng `pnpm db:generate`.
- Phần lớn task C đã được tích hợp ngày 27-28/11 (sau feedback Demo 1). **Build lại image / chạy `pnpm dev` trên main mới nhất rồi kiểm tra lại trước khi sửa.** Nếu bản demo vẫn thấy lỗi cũ, khả năng cao là đang chạy bản build cũ.
- Setup: `pnpm install`, `docker compose -f docker-compose.dev.yml up -d`, `cd server && pnpm db:migrate`, `pnpm dev`.
- Không có trong danh sách được giao nhưng bị phụ thuộc: GD1-09, GD1-14, GD1-30, GD1-31.

## 1. Tổng quan

| Task | Sprint | Trạng thái trong code | Việc còn lại |
|---|---|---|---|
| GD1-08 Khối Liên kết | S2 | Chưa thấy | Làm mới |
| GD1-10 Tìm tiếng Việt PDF | S2 | Có sửa một phần | Nghiệm thu với 10 từ khóa, sửa phần hở |
| GD1-06 Quản lý câu trích | S3 | Đã có | Nghiệm thu |
| GD1-11 Tô kết quả PDF | S3 | Đã có | Nghiệm thu bằng mắt |
| GD1-25 Điều tra Word -> EPUB | S3 | Chưa có | Spike |
| GD1-28 Điều tra mục lớn/nhỏ | S3 | Chưa có | Spike (đề xuất sơ bộ ở dưới) |
| GD1-12 Panel tìm EPUB bên trái | S4 | Đã có | Nghiệm thu |
| GD1-13 Thống nhất kiểu tô | S4 | Đã có | Nghiệm thu |
| GD1-16 Ô ghi chú | S5 | Lỗi còn nguyên | Sửa |
| GD1-17 Lỗi highlight khi ghi chú | S5 | Chưa tái hiện | Tái hiện rồi sửa |
| GD1-19 Gỡ liên kết bộ sưu tập | S5 | Đã có | Nghiệm thu |
| GD1-29 Trang chủ theo quyền | S6 | Thiếu phần admin | Chốt phạm vi rồi làm |
| GD1-32 Book Dock chọn mục | S6 | Chưa có | Chờ GD1-28/30/31 |
| GD1-15 EPUB cuộn dọc | S7+ | Đã có (commit GD1-15 P1-P6) | Nghiệm thu |
| GD1-18 Chuột phải chỉnh sửa | S7+ | Chỉ có cho bộ sưu tập | Thêm thư viện, smart scope, cảm ứng |
| GD1-20 Quyền tạo thư mục | S7+ | Phần lớn đã có | Chốt quy tắc, bổ sung test |
| GD1-34 Dọn repo | S7+ | Chưa làm | Làm |

**Thứ tự đề xuất:** (1) nghiệm thu nhóm "Đã có": 06, 11, 12, 13, 15, 19; (2) GD1-16 + GD1-17; (3) GD1-08, GD1-10; (4) GD1-34, GD1-18, GD1-20; (5) spike 25, 28; (6) GD1-29, GD1-32.

## 2. Nhóm đã có code: chỉ nghiệm thu

| Task | Code | Cách nghiệm thu |
|---|---|---|
| GD1-06 | `server/src/modules/dashboard/dashboard-quote.controller.ts`, `dashboard-quote-import.parser.ts`, `client/src/features/dashboard/components/DashboardQuotesManager.vue` | CRUD + bật/tắt gated `ManageAppSettings`. Import CSV/TXT (tối đa 1 MB), lỗi trả theo số dòng. Tạo file 100 câu, thêm vài dòng lỗi. Gọi API bằng user thường phải 403. Lưu ý: nguồn trích là bắt buộc (`missing_source`), cần xác nhận khách chấp nhận. |
| GD1-11 | `reader/pdf-v4/utils/searchRects.ts` (`mergeLineRects`), `PdfSearchHighlightLayer.vue`, token `--reader-search-hit` trong `client/src/assets/theme/tokens.css` | Thử 'con tàu', 'Giáo Hội' và 3 cụm nhiều dấu khác ở nhiều mức zoom, cả light/dark. Nếu vẫn tách khối: xem ngưỡng gộp `0.6 * line height`. |
| GD1-12 | `ReaderSearchPanel.vue` (dock trái từ `md`, bottom sheet trên mobile), `ReaderView.vue` dịch container `left-80` | Mở/đóng, bấm kết quả nhảy đúng đoạn, nội dung không bị che. Hỏi khách bottom sheet trên mobile có chấp nhận không. |
| GD1-13 | `reader/shared/lib/reader-search-highlight.ts`, gán vào `view.drawSearchAnnotation` trong `useFoliate.ts` | So EPUB và PDF cùng theme. Đổi theme khi đang tìm. Thử cả paginated và scrolled. (Khung viền đỏ cũ là fallback `Overlayer.outline` trong `view.js`.) |
| GD1-15 | `client/public/assets/foliate/paginator.js` (windowed scrolled mode), `virtual-scroll.spec.ts`, `windowed-overlays.spec.ts` | Cuộn qua nhiều chương, TOC, tìm kiếm, TTS, thoát rồi mở lại đúng vị trí. Đối chiếu với kết luận GD1-14. |
| GD1-19 | `dashboard-shelf-book-materializer.ts`, `dashboard-shelf-book.service.ts` (`relink`), confirm trong `DashboardShelvesManager.vue`; xóa bộ sưu tập cũng materialize (`collection.service.ts`) | Liên kết kệ, ẩn 1 cuốn, gỡ liên kết: danh sách giữ nguyên, sách ẩn không quay lại. Kệ có giới hạn `DASHBOARD_SHELF_BOOKS_MAX`, bộ sưu tập lớn hơn sẽ bị cắt: xác nhận chấp nhận. |

Chạy: `cd client && npx vitest run reader-search-highlight searchRects foliate-search DashboardQuotesManager DashboardShelvesManager virtual-scroll windowed-overlays` và `cd server && npx vitest run src/modules/dashboard`.

## 3. Task cần dev

### GD1-08 Khối 'Liên kết' trong 'Giới thiệu chung' (S2)

Hiện trạng: không tìm thấy trong client khối "Giới thiệu chung" hay danh sách liên kết nào. **Cần hỏi:** "Giới thiệu chung" là khu vực nào (khối trên Dashboard, trang mới, hay một kệ đã tạo bằng dữ liệu)? Danh sách đầy đủ 8 liên kết kèm URL (task chỉ nêu tên 3). Không tự đoán URL.

Đề xuất (nếu là khối trên Dashboard), bám mẫu `dashboard-quote`:
- Schema `server/src/db/schema/dashboard-links.ts`: `id, title, url, display_order, enabled, created_at, updated_at`; export ở `schema/index.ts`; `pnpm db:generate`.
- API `dashboard/links`: `GET` cho mọi user đăng nhập; `POST/PATCH/DELETE/reorder` gated `@RequirePermission(Permission.ManageAppSettings)`; giới hạn số lượng.
- DTO: URL chỉ `http`/`https` (`@IsUrl` với `protocols`), chặn `javascript:` / `data:`.
- Type chung trong `packages/types/src/dashboard.ts`.
- UI: component khối liên kết trên `DashboardView.vue`; quản lý trong tab mới của `DashboardSettingsSheet.vue` (ẩn theo `hasPermission('manage_app_settings')`). Link: `target="_blank" rel="noopener noreferrer"`.
- Seed 8 liên kết một lần, idempotent, không ghi đè sau khi admin đã sửa/xóa. Không viết tay SQL migration; xem `server/src/modules/seed`.

AC: user thường gọi POST/PATCH/DELETE nhận 403; link mở tab mới; URL không phải http(s) bị 400. Test controller + service + component.

### GD1-10 Tìm kiếm tiếng Việt trong PDF (S2)

Hiện trạng: `PdfSearchPanel.vue` (`searchWithUnicodeFallback`) + `usePdfTextForm.ts` dò NFC/NFD, tìm dạng ưu tiên, chỉ thử dạng còn lại khi **0 kết quả**.

Chỗ hở có thể xảy ra (giả thuyết, cần kiểm chứng):
- PDF trộn NFC và NFD: có kết quả ở dạng ưu tiên thì bỏ sót dạng kia.
- Form chỉ dò trên tối đa 20 trang đầu.
- Không tìm bỏ dấu, trong khi EPUB có `foldedSearch` (`public/assets/foliate/search.js`).
- PDF scan không có lớp chữ, hoặc font mã cũ (VNI/TCVN3): sửa tìm kiếm không giải quyết được, phải báo rõ.
- Từ bị ngắt dòng.

Cần: kết luận GD1-09, 10 từ khóa và ít nhất 3 file PDF từ khách. Trước tiên lập bảng pass/fail trên code hiện tại, chỉ sửa chỗ fail. Xem thêm `docs/plans/content-search-analysis.md`.

AC: 10 từ khóa ra đúng trong 3 file PDF. Thêm test cho `usePdfTextForm` / `PdfSearchPanel`.

### GD1-16 Ô ghi chú nhỏ và mất khi bấm ra ngoài (S5)

Nguyên nhân đã xác định trong code:
- `reader/shared/components/NoteDialog.vue`: `max-w-sm`, `rows="4"`, `resize-none`; `handleBackdropClick` phát `cancel`.
- PDF: `usePdfHighlights.cancelNoteDialog()` xóa `noteText`.
- EPUB: `ReaderView.vue` đóng dialog khi cancel; lần mở sau `openNoteDialog` ghi đè `noteText` bằng note cũ.

Việc cần làm:
- Rộng hơn (ví dụ `max-w-lg`, `rows="8"`, `resize-y`, full width trên mobile, không bị bàn phím ảo che).
- Bấm ra ngoài / Hủy / Esc khi nội dung đã đổi: hỏi xác nhận (đơn giản hơn lưu nháp). Không đổi thì đóng luôn.
- Logic "dirty" đặt trong component để EPUB và PDF dùng chung. Handler template là method reference (file hiện có `@update:modelValue` inline ở `ReaderView.vue`, sửa luôn).

AC: gõ nhiều dòng thoải mái; bấm ra ngoài không mất nội dung. Thêm `NoteDialog.spec.ts`.

### GD1-17 Lỗi highlight khi ghi chú (S5)

**Chưa có bước tái hiện.** Việc đầu tiên: ghi lại định dạng (EPUB/PDF), thiết bị, thao tác, kết quả mong đợi.

Điểm yếu thấy khi đọc code (chưa chắc là lỗi khách gặp):
1. `useReaderAnnotationActions.handleSaveNote`: đóng dialog và xóa `noteText` kể cả khi `create`/`update` thất bại, mất ghi chú.
2. EPUB không truyền `:saving` cho `NoteDialog`: bấm Lưu 2 lần có thể tạo 2 highlight.
3. Ghi chú trên đoạn mới luôn dùng màu mặc định `#FACC15`.
4. Chọn đoạn chồng một phần lên highlight cũ: `findMatchingCfiRange` / `findOverlappingAnnotation` có thể gán ghi chú vào highlight cũ.
5. PDF: `saveNote` trả `false` nếu `selectionGeneration` đổi trong lúc lưu, dialog không đóng.

Mục 1 và 2 nên sửa chung với GD1-16, có test.

### GD1-18 Chuột phải để chỉnh sửa (chỉ chủ sở hữu) (S7+)

Hiện trạng: `AppSidebar.vue` chỉ gắn `@item-contextmenu` cho collections, lọc bằng `canMutateCollection` (`isOwner`). `SidebarEntitySection` cho libraries và smartScopes chưa gắn.

- Libraries: không có chủ sở hữu cá nhân, điều kiện là `hasPermission('manage_libraries')`.
- Smart scope: `scope.isOwner` (xác nhận superuser có được sửa scope người khác không, theo `SmartScopeService`).
- Menu gọi lại các dialog sửa/xóa sẵn có, không viết luồng mới. Tách composable chung thay vì nhân 3 lần trong `AppSidebar.vue`.
- Cảm ứng: thêm nút "..." trên item (iOS Safari không phát `contextmenu` khi giữ). Chú ý xung đột với kéo sắp xếp (`delay-on-touch-only`).
- Kiểm tra `CollectionsView.vue`, trang index thư viện và smart scope, và chế độ rail thu gọn.

AC: chuột phải mở menu; người không phải chủ không thấy; mobile có nút thay thế; backend vẫn trả 403 cho người không có quyền (thêm test).

### GD1-20 Quyền tạo đường dẫn thư mục khi tạo thư viện (S7+)

Hiện trạng sau khi siết rule: Docker cố định `LIBRARY_BROWSE_ROOT=/books`, mount từ `BOOKS_HOST_PATH` (mặc định `./books` trên host); native dev mặc định `<project>/local/books`. Thiếu env không còn fallback `/`; cấu hình trỏ vào `/` hoặc thư mục hệ thống bị từ chối. `PathPolicyService` chặn path ngoài root, `..` và symlink thoát ra ngoài; tạo/sửa thư viện kiểm tra cả `folders` và `localFolders`.

Việc còn lại cho FE: lấy `GET /path/config` làm đỉnh picker, chỉ chọn/tạo trong root, ẩn nút tạo nếu không có `ManageLibraries`, hiển thị lỗi 403. Backend giữ quyền `ManageLibraries` cho tạo thư mục con.

### GD1-29 Trang chủ theo phân quyền (S6)

Hiện trạng: widget dashboard đã lấy theo `@CurrentUser()`. Hoạt động người dùng đã có trang admin `settings/admin/account-activity` (`ViewUserActivity`), audit log (`ViewAuditLog`). Trang chủ chưa có khu vực admin riêng.

**Cần chốt:** "duyệt" là duyệt gì (Book Request `ManageBookRequests`, Book Dock `ManageBookDock`, hay khác); "xóa" ngay trên trang chủ hay chỉ lối tắt; "các mục chính" của user thường gồm gì; "admin" là superuser hay theo từng quyền (CLAUDE.md yêu cầu theo từng quyền).

Đề xuất: khu "Quản trị" trên `DashboardView.vue`, mỗi thẻ hiện theo đúng quyền, dùng lại API sẵn có (`account-activity/summary`, book request, book dock), chỉ lấy số đếm + vài mục mới nhất, có link sang trang đầy đủ. Không tạo endpoint gộp mới nếu không cần. Tôn trọng cài đặt chia sẻ reading insights (`shared-reading-insights`), không bỏ qua consent.

AC: kiểm bằng 1 tài khoản admin và 1 tài khoản thường; user thường gọi API admin nhận 403; endpoint dashboard không trả dữ liệu người khác (thêm e2e trong `server/test/`).

### GD1-34 Dọn repo (S7+)

- `git ls-files packages/types/dist` hiện ra **255** file (task ghi 252).
- `scratch.js` đang được track dù đã nằm trong `.gitignore`. Nó là script kiểm tra ICU cho `vi.json`.
- Làm: `git rm -r --cached packages/types/dist`, thêm `packages/types/dist/` vào `.gitignore`, `git rm scratch.js`.
- Phụ thuộc build: `packages/types/package.json` trỏ `main` vào `dist`. Vite và Vitest alias thẳng vào `src`; `server` có `prebuild` build types. Cần kiểm clone sạch: `pnpm install && pnpm --filter server run build`, typecheck client, `pnpm dev` (watcher types chạy song song với server, có thể race lần đầu: nếu có thì build types trước), `docker build .`.
- CI hiện chỉ có `.github/workflows/ghcr.yml` (build Docker image).
- Ghi phiên bản BookOrbit gốc: `package.json` các workspace chỉ có `0.0.x`, git bắt đầu bằng commit "ok" (22/09/2026), chỉ có remote `origin`. **Cần chủ repo cung cấp** tag/commit gốc từ `bookorbit/bookorbit`. Viết `docs/UPSTREAM.md`: phiên bản gốc, cách `git remote add upstream`, quy trình merge, danh sách vùng đã tùy biến.

AC: CI xanh; clone sạch build được.

## 4. Spike

### GD1-25 Word -> EPUB (S3)

Cần 3 file Word mẫu thật. So sánh Pandoc, LibreOffice headless, Calibre `ebook-convert` (tùy chọn Mammoth + đóng gói EPUB). Tiêu chí: heading -> mục lục, dấu tiếng Việt, footnote, bảng, ảnh, font, kích thước image Docker tăng thêm, license, chạy trong Alpine. Kiểm bằng EPUBCheck và mở trong trình đọc.
Đầu ra: `docs/plans/gd1-25-word-conversion.md` có bảng so sánh và kết luận: chuyển tay trước khi tải lên, hay chuyển tự động trong Book Dock. Không thêm tính năng trong spike.

### GD1-28 Lưu mục lớn / mục nhỏ / subbox (S3)

| Cách | Ưu | Nhược |
|---|---|---|
| A. Bộ sưu tập (thêm `parent_id`) | Dùng lại UI, kéo thả, Kobo sync | `collections` thuộc từng user, `isPublic`; trộn phân loại chung với bộ sưu tập cá nhân; ảnh hưởng unique index và Kobo |
| B. Thư mục vật lý | Không đổi schema, Book Dock đã chọn được thư mục | Một sách một vị trí; đổi tên/di chuyển đụng file; bị scanner và file rename chi phối |
| C. Bảng mới `categories` (cây) + `book_categories` | Đúng ngữ nghĩa, admin quản lý, một sách nhiều mục, không đụng file | Cần schema, API, UI, filter mới |

**Đề xuất sơ bộ: C.** `categories(id, parent_id, name, icon, display_order, timestamps)`, `book_categories(book_id, category_id)` có index hai chiều; giới hạn độ sâu 3; ghi gated bằng quyền quản trị; đọc phải lọc theo thư viện user được xem và content filter; query phân trang.

Spike phải trả lời: "subbox" nghĩa chính xác là gì (cấp 3 hay khối hiển thị); cây chung toàn hệ thống hay theo thư viện; cây mẫu thật (ví dụ Huấn Quyền). Đầu ra kèm estimate GD1-30/31/32. Ước lượng rất thô để tham khảo nếu chọn C: schema + API 8-12h, UI quản lý + duyệt 12-16h, Book Dock 6-8h.

## 5. Task phụ thuộc

### GD1-32 Book Dock chọn đích là mục lớn/nhỏ (S6)

Chờ GD1-28 và GD1-30/31. Hiện `book_dock_files` có `target_library_id`, `target_folder_id`; `book-dock-finalize.service.ts` resolve `override -> row -> default`.

Nếu chọn cách C: thêm `target_category_id` (FK, `set null`); cập nhật DTO, settings mặc định / auto-finalize, `BookDockSetDestinationDialog.vue`, `BookDockFinalizeDialog.vue`, bulk edit; gán `book_categories` trong cùng luồng finalize, idempotent, mục bị xóa giữa chừng thì báo lỗi rõ. Vẫn phải chọn thư viện + thư mục vì file cần chỗ lưu vật lý.

AC: chọn mục lớn hoặc nhỏ, sách xuất hiện đúng mục sau finalize.

## 6. Câu hỏi cần chốt

1. GD1-08: "Giới thiệu chung" ở đâu? Danh sách 8 liên kết và URL?
2. GD1-10: kết luận GD1-09, 10 từ khóa, 3 file PDF?
3. GD1-17: các bước tái hiện?
4. GD1-25: 3 file Word mẫu?
5. GD1-28: định nghĩa "subbox", cây mục mẫu?
6. GD1-29: phạm vi "duyệt / xóa / theo dõi" và ai là admin?
7. GD1-20: ai được tạo thư mục?
8. GD1-34: BookOrbit gốc là tag/commit nào?

## 7. Định nghĩa hoàn thành (mọi task)

- `npx prettier --write` và `npx eslint .` ở workspace đã sửa; typecheck; test liên quan pass.
- API: đối chiếu request FE, DTO, response; type dùng chung ở `packages/types`.
- Có i18n `en` và `vi`; responsive; kiểm bằng user thường và admin.
- Nhánh theo `BO-<issue>-<mô-tả>`; không thêm `Co-authored-by` vào commit.
