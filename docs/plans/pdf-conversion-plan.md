# Plan: Convert sách sang PDF, giữ nguyên file gốc

## 1. Flow upload hiện tại

| Đường vào | Chuỗi xử lý | Sau khi lưu |
| --- | --- | --- |
| Upload trực tiếp | `UploadController` -> `UploadService.upload` -> `storeUpload` -> `createBookRecord` | `processNewBookImportAsync` |
| Upload chunk | `UploadSessionService.complete` -> `uploadForSession` -> `storeUpload` | `finishStoredBook` -> `processStoredUpload` -> `processNewBookImport` |
| Resume sau restart | `UploadSessionService.resumeBookProcessing` | `processNewBookImport` |
| Thêm file vào sách có sẵn | `UploadService.addFileToBook` | chỉ `extractAudioDurationAsync` |
| Book Dock finalize | `createUnitBookRecords` | không đi qua `processNewBookImport` |
| Scanner | `scanner.service.ts` | tự gọi `contentIndex.enqueue` |

`UploadProcessorService.runNewBookImport` đã enqueue content index theo kiểu fire-and-forget. Convert PDF đi theo cùng kiểu: upload chỉ ghi một dòng vào hàng đợi, không bao giờ chờ convert, lỗi convert không làm hỏng upload.

## 2. Quyết định thiết kế

- **PDF là file phái sinh, không thêm vào `book_files`.** Lưu ở `{appDataPath}/.pdf-cache/<bookFileId>/<fileHash>.pdf`. Tránh ảnh hưởng scanner, chọn primary file, Kobo/KOReader, content index và thư viện `book_per_file`. File gốc chỉ được đọc.
- **Calibre chạy ở container `converter` riêng (Debian), giao tiếp qua HTTP:** app stream file nguồn lên, nhận PDF về. Không cần chung volume, không phải map đường dẫn, dev (app chạy native) và production dùng giống nhau.
- **Opt-in:** compose profile `convert`, giống `tts`. Không có `CONVERTER_URL` thì tính năng tắt và UI ẩn nút.
- **Hàng đợi trong PostgreSQL**, mặc định 1 job một lúc, theo mẫu `ContentIndexOrchestrator`.
- **Định dạng:** epub, kepub, mobi, azw, azw3, fb2, cbz, cbr, cb7. Bỏ qua pdf và audio. File có DRM thì `failed`, không thử lại.
- **Tự convert khi upload:** có setting, mặc định tắt (PDF tốn thêm đĩa, truyện tranh đặc biệt lớn). Luôn có nút convert thủ công.

## 3. Các bước

### Bước 1: Container converter
- `docker/converter/Dockerfile`: Debian slim, Calibre ghim version, HTTP server nhỏ.
- `GET /health`, `POST /convert?format=epub` (body là file, trả PDF). Tên file do server tự đặt, format theo allowlist.
- Giới hạn dung lượng, timeout giết cả process, dọn thư mục tạm, chạy non-root, không publish port.
- Thêm service vào `docker-compose.yml` (profile `convert`) và `docker-compose.dev.yml`.
- Xong khi: `curl` convert được một EPUB và một CBZ mẫu. Kiểm tra riêng font tiếng Việt trong PDF.

### Bước 2: Schema và config
- `server/src/db/schema/pdf-conversion.ts`: `pdf_conversion_state` (`bookFileId` PK, FK cascade; `status` pending/processing/ready/failed; `fileHash`; `attemptCount`; `lastError`; `sizeBytes`; `requestedByUserId`; `updatedAt`), index `(status, updatedAt)`.
- Export trong `schema/index.ts`, chạy `pnpm db:generate` rồi `pnpm db:migrate`.
- Typed config: `CONVERTER_URL`, timeout. Cập nhật `server/.env.example`.
- Type trạng thái đặt ở `packages/types`.

### Bước 3: Module `pdf-conversion`
- `service` (enqueue, trạng thái), `worker` (poll, claim, gọi converter, ghi file tạm rồi rename), `controller`, `module`, `dto/`.
- Enqueue idempotent theo `bookFileId` + `fileHash`. Khi boot, đưa `processing` về `pending`. Tối đa 3 lần thử. Converter không phản hồi thì giữ `pending`, không tính lượt thử.
- Dọn cache mồ côi theo lịch (file hoặc sách đã xóa, hash đã đổi).
- Log theo chuẩn `[book.convert_pdf] [start|end|fail]`.

| API | Quyền |
| --- | --- |
| `POST /api/v1/books/files/:fileId/pdf` | `LibraryDownload` + quyền truy cập file |
| `GET /api/v1/books/files/:fileId/pdf` | như trên |
| `GET /api/v1/books/files/:fileId/pdf/download` | như trên |

Kiểm tra quyền truy cập dùng lại logic của `BookService.getFileInfo` (export qua module, không copy).

### Bước 4: Gắn vào flow upload
- `runNewBookImport`: enqueue cạnh `contentIndex.enqueue` (phủ upload trực tiếp, upload chunk, resume).
- `addFileToBook`: enqueue file vừa thêm sau khi transaction xong.
- Book Dock: enqueue sau khi finalize thành công, không đặt trong `createUnitBookRecords` vì còn có thể rollback.
- Chỉ tự enqueue khi setting bật. Chỉ convert file ebook chính của sách; file khác convert thủ công.

### Bước 5: Client
- Composable `usePdfConversion`: gọi API, poll khi pending/processing, dừng khi unmount.
- `FilesTab.vue`: nút "Convert sang PDF", trạng thái, "Tải PDF", "Thử lại". Ẩn khi thiếu quyền, format không hỗ trợ hoặc tính năng tắt.
- Setting admin bật/tắt tự convert, gated bằng permission.
- Chuỗi i18n gồm tiếng Anh và tiếng Việt. Layout chạy được trên mobile.

### Bước 6: Kiểm tra
- Vitest: enqueue idempotent, retry, quyền (user khác thư viện bị chặn), upload vẫn thành công khi converter chết.
- Test client cho composable và FilesTab.
- Chạy thật: upload EPUB, đợi PDF, tải về, so hash EPUB trước và sau.
- Prettier, ESLint, typecheck.

## 4. Để sau
- Convert hàng loạt thư viện cũ (backfill theo batch, có tiến độ).
- Tự convert cho sách vào qua scanner.
- Gửi PDF qua email, Kobo, OPDS.
- Tùy chọn khổ giấy, lề, cỡ chữ.
- Giới hạn tổng dung lượng cache.

## 5. Thứ tự PR
1. Bước 1-3: converter và API, convert thủ công qua API.
2. Bước 5: UI.
3. Bước 4: tự convert khi upload.
