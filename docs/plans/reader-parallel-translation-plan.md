# Plan: Đọc song song 2 ngôn ngữ và dịch cả cuốn sách bằng AI (API key)

Đọc `CLAUDE.md` trước khi làm. Mọi quy ước ở đó (logging, permission, multi-user, không em dash, không hand-write migration, `@click` bare handler) đều bắt buộc.

## 1. Mục tiêu

1. **Split view song ngữ:** trong EPUB reader, user bật chế độ đọc song song. Bên trái là bản gốc, bên phải là bản dịch sang ngôn ngữ user chọn. Lật trang bên nào thì bên kia đi theo.
2. **Song ngữ xen kẽ (mobile):** trên màn hình nhỏ, thay vì 2 cột thì hiển thị 2 tab (Gốc / Dịch) hoặc chế độ mỗi đoạn gốc kèm đoạn dịch ngay bên dưới.
3. **Convert cả cuốn:** user bấm "Dịch cả sách sang X", server chạy job nền, xong thì có một EPUB bản dịch đọc được trong reader và tải về được.

Ngoài phạm vi (để sau): PDF, CBZ, audiobook, Kobo sync file bản dịch.

## 2. Hiện trạng cần biết

| Thứ | Vị trí | Ghi chú |
| --- | --- | --- |
| EPUB reader | `client/src/features/reader/ReaderView.vue` (~1870 dòng) | Đã rất lớn, không nhét thêm logic vào đây. Tạo component/composable riêng. |
| Foliate wrapper | `client/src/features/reader/epub/composables/useFoliate.ts` | Event `load` (dòng ~219) trả về `doc` của từng section, `relocate` (dòng ~286) trả CFI và fraction. |
| Dịch đoạn bôi đen | `epub/composables/useTranslation.ts`, `epub/services/google-translate.ts`, `azure-translate.ts` | Gọi thẳng từ client, giới hạn 500 ký tự. **Giữ nguyên**, không phá. |
| Pattern provider có API key | `server/src/modules/tts/` + `server/src/db/schema/tts.ts` | `tts_providers` có `baseUrl`, `apiKey`, admin CRUD gate bằng `Permission.ManageAppSettings`. Làm translation provider theo đúng mẫu này. |
| Pattern job nền + file phái sinh | `server/src/modules/pdf-conversion/` + `docs/plans/pdf-conversion-plan.md` | Hàng đợi trong PostgreSQL, worker `@Interval`, file lưu ở `{appDataPath}/.xxx-cache/`, **không** thêm vào `book_files`. Bản dịch cả cuốn làm y như vậy. |
| Permission enum | `packages/types/src/permissions.ts` | Thêm permission mới ở đây kèm label. |

## 3. Quyết định thiết kế

- **Gọi AI ở server, không bao giờ ở client.** API key chỉ nằm trong DB server, không trả về client (API trả `hasApiKey: boolean`). Client chỉ gọi `/api/v1/translation/*`.
- **Provider kiểu OpenAI-compatible** (`baseUrl`, `apiKey`, `model`): một implementation dùng được cho OpenAI, Gemini (endpoint OpenAI-compatible), DeepSeek, OpenRouter, Ollama, LM Studio. Dùng `fetch` gọi `POST {baseUrl}/chat/completions`. Không thêm SDK.
- **Đơn vị dịch là "segment" = một block text** (`p`, `h1`-`h6`, `li`, `blockquote`, `figcaption`, `td`). Gửi theo batch dạng JSON array để model trả về đúng thứ tự và đúng số phần tử.
- **Cache dùng chung** cho split view và convert: đã dịch thì không gọi API lại. Khóa cache theo hash nội dung nên không phụ thuộc user, nhưng việc **kích hoạt** dịch phải qua permission vì tốn tiền.
- **Bản dịch giữ nguyên cấu trúc DOM:** chỉ thay text node, không đổi thẻ. Nhờ vậy CFI của bản gốc và bản dịch trùng nhau, đồng bộ 2 bên bằng `view.goTo(cfi)`.
- **Bounded:** chỉ dịch section đang hiển thị + prefetch 1 section kế tiếp. Không bao giờ dịch cả cuốn từ client.

## 4. Backend

### 4.1 Schema mới: `server/src/db/schema/translation.ts` (re-export trong `index.ts`)

```ts
translation_providers
  id serial pk
  name varchar(100) not null
  type varchar(30) not null default 'openai-compatible'   // check in ('openai-compatible')
  baseUrl varchar(500) not null
  apiKey varchar(500)            // không bao giờ trả về client
  model varchar(200) not null
  isDefault boolean not null default false
  maxConcurrency smallint not null default 2
  createdAt / updatedAt timestamptz

translation_segments              // cache
  id bigserial pk
  sourceHash varchar(64) not null  // sha256(normalizedText)
  sourceLang varchar(10)           // null = auto
  targetLang varchar(10) not null
  providerId integer fk -> translation_providers on delete cascade
  model varchar(200) not null
  translatedText text not null
  createdAt timestamptz
  uniqueIndex(sourceHash, targetLang, providerId, model)

translation_user_preferences
  userId fk unique
  targetLang varchar(10) not null default 'vi'
  layout varchar(20) not null default 'split'   // check in ('split','tabs','interleaved')
  syncScroll boolean not null default true

book_translation_jobs              // convert cả cuốn, mẫu theo pdf_conversion_state
  id serial pk
  bookFileId fk -> book_files on delete cascade
  targetLang varchar(10) not null
  providerId fk
  status varchar(20) not null default 'pending'  // pending|processing|ready|failed|cancelled
  sourceKey varchar(64) not null                // fileHash, đổi file gốc thì job cũ stale
  totalSegments integer, doneSegments integer not null default 0
  attemptCount smallint, errorCode varchar(40), lastError text
  sizeBytes bigint
  requestedByUserId fk -> users on delete set null
  updatedAt timestamptz
  uniqueIndex(bookFileId, targetLang)
  index(status, updatedAt)
```

Sau đó chạy `cd server && pnpm db:generate && pnpm db:migrate`. Không viết SQL bằng tay.

### 4.2 Permission (`packages/types/src/permissions.ts`)

- `ReaderAiTranslate = "reader_ai_translate"`: được dùng split view và tạo job convert. Thêm label, thêm vào nhóm phù hợp, thêm i18n nếu permission label có bản dịch.
- Quản lý provider dùng lại `Permission.ManageAppSettings`.

### 4.3 Module `server/src/modules/translation/`

```
translation.module.ts
translation.controller.ts            // user endpoints
translation-admin.controller.ts      // provider CRUD
translation.service.ts               // batch translate + cache
translation-admin.service.ts
translation-job.service.ts           // tạo/huỷ/xem job
translation-job.worker.ts            // mẫu PdfConversionWorker
translation.repository.ts
epub-translator.service.ts           // mở EPUB, dịch, ghi EPUB mới
providers/translation-provider.interface.ts
providers/openai-compatible-translation.provider.ts
dto/*.dto.ts
*.test.ts
```

**Endpoints** (prefix `/api/v1`):

| Method | Path | Guard | Mô tả |
| --- | --- | --- | --- |
| GET | `/admin/translation/providers` | ManageAppSettings | List, trả `hasApiKey`, không trả `apiKey` |
| POST | `/admin/translation/providers` | ManageAppSettings | Tạo |
| PATCH | `/admin/translation/providers/:id` | ManageAppSettings | Sửa. `apiKey` bỏ trống = giữ nguyên |
| DELETE | `/admin/translation/providers/:id` | ManageAppSettings | Xoá |
| POST | `/admin/translation/providers/:id/test` | ManageAppSettings | Dịch thử "Hello world" |
| GET | `/translation/status` | login | `{ enabled: boolean, languages: {code,name}[] }` để UI ẩn/hiện |
| GET/PUT | `/translation/preferences` | login | Preference của user hiện tại |
| POST | `/translation/batch` | ReaderAiTranslate | Dịch segment |
| POST | `/books/:bookId/files/:fileId/translations` | ReaderAiTranslate | Tạo job convert `{ targetLang }` |
| GET | `/books/:bookId/files/:fileId/translations` | login | List job + progress |
| DELETE | `/books/:bookId/files/:fileId/translations/:jobId` | ReaderAiTranslate | Huỷ / xoá |
| GET | `/books/:bookId/files/:fileId/translations/:jobId/download` | login | Stream EPUB bản dịch |

Mọi endpoint gắn với book phải `@CurrentUser()` và kiểm tra user có quyền truy cập library của book đó (dùng lại helper access check mà reader/book module đang dùng). Không truy cập được thì `ForbiddenException`/`NotFoundException`.

**`POST /translation/batch` DTO:**

```ts
{
  bookFileId: number,           // để check access + log
  targetLang: string,           // allowlist
  sourceLang?: string,
  segments: { id: string; text: string }[]   // ArrayMaxSize(80), mỗi text MaxLength(4000), tổng <= 30000 ký tự
}
// response
{ segments: { id: string; text: string; cached: boolean }[] }
```

**`TranslationService.translateBatch` flow:**

1. Normalize text (trim, gộp whitespace), hash sha256.
2. Một query `select ... where sourceHash in (...) and targetLang = ? and providerId = ? and model = ?` lấy cache.
3. Phần thiếu: chia chunk (~20 segment hoặc ~6000 ký tự/chunk), gọi provider với concurrency giới hạn theo `maxConcurrency`.
4. Insert kết quả bằng `onConflictDoNothing`.
5. Trả theo đúng thứ tự `id` client gửi.

**Prompt cho provider** (system):

> You are a literary translator. Translate each item of the JSON array into {targetLangName}. Keep meaning, tone and names. Do not add explanations. Return only a JSON array of strings with exactly the same length and order.

Dùng `response_format: { type: "json_object" }` nếu provider hỗ trợ, bọc array trong `{ "items": [...] }`. Nếu trả sai số phần tử thì retry chunk đó 1 lần, vẫn sai thì chia đôi chunk và thử lại. Lỗi 429/5xx thì backoff. Timeout mỗi request 60s bằng `AbortController`.

**Bảo mật provider:** validate `baseUrl` là http/https. Không log `apiKey`, không log text sách (chỉ log số segment, số ký tự).

**Logging** theo `CLAUDE.md`, ví dụ:

- `[translation.batch] [end] userId=3 bookFileId=12 targetLang=vi segments=40 cached=31 translated=9 durationMs=2210 - batch translated`
- `[translation.provider_call] [fail] providerId=1 durationMs=60012 errorClass=AbortError error="timeout" - provider call failed`
- `[translation.book_job] [start] jobId=7 bookFileId=12 targetLang=vi - book translation started`

### 4.4 Job dịch cả cuốn

- Worker theo mẫu `PdfConversionWorker`: poll 5s, claim 1 job (`FOR UPDATE SKIP LOCKED`), `recoverInterrupted()` khi boot, chỉ chạy khi có provider mặc định.
- `EpubTranslatorService`:
  1. Mở EPUB gốc (dùng thư viện zip/EPUB server đang có sẵn, kiểm tra `server/package.json` trước khi thêm dependency mới).
  2. Duyệt từng XHTML trong spine **lần lượt**, parse DOM (dùng parser server đang có, ví dụ thứ mà `tts-text-extractor.service.ts` / `content-index` dùng), tách segment giống hệt logic client (xem 5.2, nên viết thành hàm dùng chung đặt ở `packages/types` nếu thuần TS và không phụ thuộc DOM API, nếu không thì giữ 2 bản và test cùng fixture).
  3. Gọi `TranslationService.translateBatch` nội bộ (hưởng cache từ split view).
  4. Ghi text đã dịch vào DOM, serialize, ghi vào file zip tạm. Cập nhật `dc:language` trong OPF thành target lang, thêm hậu tố ngôn ngữ vào title.
  5. Cập nhật `doneSegments` sau mỗi section (progress). Section dịch xong thì đã nằm trong cache, nên job bị ngắt chạy lại sẽ rất nhanh (resume nhờ cache).
  6. Xong thì `rename` file tạm thành `{appDataPath}/.translation-cache/<bookFileId>/<targetLang>-<fileHash>.epub`, status `ready`.
- Huỷ job: worker kiểm tra status giữa các section, thấy `cancelled` thì dừng và dọn file tạm.
- Bộ nhớ: xử lý từng section một, không load hết text cả cuốn vào RAM.
- Xoá book file thì cascade xoá job; cleanup định kỳ xoá file cache mồ côi (mẫu `CLEANUP_MS` của pdf-conversion).

## 5. Frontend

### 5.1 Cấu trúc mới

```
client/src/features/reader/parallel/
  ParallelReaderPane.vue           // một foliate view thứ 2, chỉ đọc
  ParallelLayoutToggle.vue         // split | tabs | interleaved
  TranslationLanguagePicker.vue
  composables/useParallelReader.ts // bật/tắt, layout, target lang, đồng bộ vị trí
  composables/useSectionTranslator.ts // tách segment, gọi API, thay text, cache trong session
  lib/segment-extractor.ts         // thuần hàm, có test
  api/translation.api.ts           // fetch tới /api/v1/translation/*
client/src/features/settings/TranslationProviderSettings.vue   // admin
client/src/features/reader/BookTranslationsPanel.vue            // job convert, có thể đặt trong trang book detail
```

`ReaderView.vue` chỉ thêm: nút bật chế độ song song ở `ReaderHeader`, mount `ParallelReaderPane` khi bật, và truyền CFI từ `relocate`. Không viết logic dịch trong `ReaderView.vue`.

### 5.2 Tách segment (`segment-extractor.ts`)

- Input: `Document` của section. Output: `{ id, element, text }[]`.
- Chọn block leaf: các thẻ ở mục 3 mà không chứa block con cùng loại. Bỏ qua text rỗng, chỉ số, chỉ ký hiệu.
- `id` = `${sectionIndex}:${thứ tự}`.
- Thay text: nếu element chỉ có 1 text node thì thay trực tiếp. Nếu có inline markup (`em`, `a`, `span`) thì đặt `textContent` của element (chấp nhận mất định dạng inline ở bản dịch, ghi rõ trong code comment vì sao). Không đổi thẻ block để CFI vẫn khớp.

### 5.3 Split view

- Pane phải tạo foliate view thứ 2 bằng chính `useFoliate`, cùng file URL, cùng reader settings (font, theme), tắt annotation/selection/TTS.
- Trong `load` của pane phải: gọi `useSectionTranslator.translate(doc, sectionIndex)`. Trong lúc chờ thì hiện text gốc làm mờ hoặc skeleton, dịch xong thay vào. Đồng thời prefetch section `index + 1` (chỉ gọi API cho cache, không render).
- Đồng bộ: `relocate` bên trái -> `paneRight.goTo(cfi)`. Có cờ `syncing` để tránh vòng lặp khi bên phải relocate ngược lại. Bên phải lật trang thì cũng đồng bộ ngược nếu `syncScroll` bật.
- Huỷ request đang chạy (`AbortController`) khi user lật nhanh qua section khác.
- Layout:
  - Desktop (`lg` trở lên): 2 cột, có thể kéo thanh chia.
  - Mobile: mặc định `tabs` (nút Gốc/Dịch ở header). `interleaved` thì không cần pane thứ 2: chèn một `<p data-bo-translation>` sau mỗi segment trong chính view gốc (chấp nhận CFI không còn khớp với bản không xen kẽ, nên tắt lưu progress từ CFI chèn thêm, chỉ lưu theo element gốc).
- Ẩn toàn bộ tính năng nếu `/translation/status` trả `enabled: false` hoặc user không có `ReaderAiTranslate` (`usePermissions()`).
- Mọi text UI qua i18n (`client/src/i18n`, có cả `vi`), xem `docs/LOCALIZATION.md`.

### 5.4 Admin UI

- Trong settings, section "AI Translation" (hiện theo `hasPermission(ManageAppSettings)`): CRUD provider, nút Test, chọn default. Ô API key dạng password, hiện "Đã lưu" khi `hasApiKey`, để trống khi sửa là giữ key cũ.

### 5.5 Convert cả cuốn

- Ở book detail (và menu trong reader): "Dịch cả sách", chọn ngôn ngữ, tạo job. Hiển thị progress `doneSegments/totalSegments` (poll 5s khi có job đang chạy, dừng poll khi không còn job active).
- Job `ready`: nút "Đọc bản dịch" (mở reader với file bản dịch, cần route/query mới, ví dụ `?translation=<jobId>`, reader lấy file từ endpoint download) và nút "Tải về".

## 6. Thứ tự làm và tiêu chí xong

1. **Backend nền:** schema + migration, permission, provider CRUD, `/translation/batch` với cache. Test: service (cache hit/miss, chia chunk, sai số phần tử thì retry/chia đôi), controller (permission, access check), provider (mock `fetch`).
2. **Admin UI provider.** Tạo provider với API key thật, nút Test trả về bản dịch.
3. **Split view desktop + tabs mobile.** Mở một EPUB, bật song song, bên phải ra tiếng Việt, lật trang 2 bên đi cùng nhau, mở lại section đã dịch thì không gọi API (kiểm tra log `cached=`).
4. **Interleaved mode.**
5. **Job convert cả cuốn** + panel UI + đọc/tải bản dịch. Tắt server giữa chừng, bật lại thì job tiếp tục và nhanh qua phần đã dịch.

Mỗi bước: `pnpm` test liên quan, `npx eslint .` và `npx prettier --write .` ở `server`/`client`, kiểm tra contract API (field DTO khớp body client, response khớp chỗ client destructure).

## 7. Rủi ro cần để ý

- **Chi phí API:** một cuốn ~100k từ có thể tốn đáng kể tiền token. Hiện ước tính số ký tự trước khi tạo job convert, và có rate limit theo user cho `/translation/batch`.
- **Model trả JSON hỏng / sai số lượng:** đã có retry + chia đôi. Không bao giờ ghép kết quả sai thứ tự.
- **Sách có DRM / XHTML lỗi:** job `failed` với `errorCode` rõ ràng, không retry vô hạn (`MAX_ATTEMPTS`).
- **Bản quyền:** bản dịch chỉ lưu nội bộ và phục vụ đúng user có quyền truy cập book, không thêm vào OPDS/Kobo ở giai đoạn này.
