# Agent 2: Schema, worker và tự xếp hàng job dịch sang tiếng Việt

Plan gốc: [../libretranslate-provider-plan.md](../libretranslate-provider-plan.md), mục §4.1, §4.5, §4.6, §4.7, §4.8.
Hai agent còn lại: [Agent 1](agent-1-provider-layer.md) (lớp provider), [Agent 3](agent-3-docker-frontend.md) (docker, frontend).

## Mục tiêu

- Thêm schema cho LibreTranslate, nhịp chậm và tự dịch, trong **một migration duy nhất**.
- Worker ưu tiên job thủ công, chạy job theo lát thời gian, và chịu được provider quá tải.
- Tự xếp hàng job dịch EPUB mới sang tiếng Việt theo đợt nhỏ. Không sửa luồng upload hay scanner.

## File được sửa

Chỉ agent này được sửa các file sau:

- `server/src/db/schema/translation.ts`
- Migration mới, tạo bằng `cd server && pnpm db:generate`. Không viết SQL tay. Chỉ agent này được chạy `db:generate`.
- `server/src/modules/translation/translation-job.worker.ts` và test của nó
- `server/src/modules/translation/translation-job.service.ts`, chỉ để thêm `origin` vào `view()` và thứ tự lấy job
- `server/src/modules/translation/epub-translator.service.ts`, chỉ để thêm `looksVietnamese()`
- File mới:
  - `server/src/modules/translation/translation-auto.service.ts`
  - `server/src/modules/translation/translation-auto.controller.ts`
  - `server/src/modules/translation/dto/auto-settings.dto.ts`
  - test của các file trên
- `server/src/modules/translation/translation.module.ts`: chỉ thêm `TranslationAutoService` và `TranslationAutoController` **sau khi** rebase lên nhánh Agent 1.
- `server/src/modules/book/book.service.ts`: thêm một method export, xem phần Hợp đồng. Đây là module dùng chung, nên phải báo trước khi sửa.
- `packages/types/src/translation.ts` (file dùng chung)

## Không được sửa

- `server/src/modules/translation/providers/**`, `translation.service.ts`, `translation-admin.service.ts`, `translation.errors.ts`, `dto/translation.dto.ts`: thuộc Agent 1.
- Module `upload` và `scanner`.
- `docker-compose*.yml` và `client/**`: thuộc Agent 3.

## Schema (một migration)

`translation_providers`:

- Đổi check `translation_provider_type` thành `type in ('openai-compatible','libretranslate')`.
- Thêm `min_delay_ms integer not null default 0` và check `translation_provider_delay`: `min_delay_ms between 0 and 60000`.

`book_translation_jobs`:

- Thêm `origin varchar(10) not null default 'manual'` và check `origin in ('manual','auto')`.
- Đổi index `translation_job_queue` thành `(status, origin, updated_at)`.

Bảng mới `translation_auto_settings`:

| Cột | Kiểu |
|---|---|
| `id` | smallint primary key, check `id = 1` |
| `enabled` | boolean not null default false |
| `target_lang` | varchar(10) not null default 'vi' |
| `run_as_user_id` | integer, FK `users.id` on delete set null |
| `queue_limit` | smallint not null default 3, check 1..50 |
| `cursor_file_id` | integer not null default 0 |
| `enabled_at` | timestamptz |
| `updated_at` | timestamptz, `$onUpdateFn` giống các bảng khác |

Dùng `$inferSelect` cho kiểu dữ liệu. Không viết type tay. Re-export trong `schema/index.ts` nếu cần.

## Hợp đồng với các agent khác

**Từ Agent 1:**

- `ProviderThrottledError` export từ `translation.errors.ts`. Trước khi Agent 1 merge thì tạm kiểm tra theo tên class (`e.name === 'ProviderThrottledError'`) và ghi TODO để thay sau.

**Cho Agent 3:**

Shared types (`packages/types/src/translation.ts`):

```ts
export type TranslationProviderType = "openai-compatible" | "libretranslate";
// TranslationProvider: type: TranslationProviderType; minDelayMs: number;
// TranslationProviderInput: type?: TranslationProviderType; model?: string; minDelayMs?: number;
export type BookTranslationJobOrigin = "manual" | "auto";
// BookTranslationJob: origin: BookTranslationJobOrigin;
export interface TranslationAutoSettings {
  enabled: boolean;
  targetLang: string;
  runAsUserId: number | null;
  queueLimit: number;
  enabledAt: string | null;
  cursorFileId: number;
  pendingAutoJobs: number;
}
export type TranslationAutoSettingsInput = Partial<Pick<TranslationAutoSettings, "enabled" | "targetLang" | "runAsUserId" | "queueLimit">>;
export interface TranslationBackfillResult { estimatedFiles: number }
```

API (mọi route có `@RequirePermission(Permission.ManageAppSettings)`):

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/api/v1/admin/translation/auto-settings` | | `TranslationAutoSettings` |
| PATCH | `/api/v1/admin/translation/auto-settings` | `TranslationAutoSettingsInput` | `TranslationAutoSettings` |
| POST | `/api/v1/admin/translation/auto-settings/backfill` | | `TranslationBackfillResult` |

- `PATCH` bật `enabled` lần đầu thì đặt `enabled_at = now()` nếu đang null.
- `runAsUserId` phải là superuser hoặc user có `ReaderAiTranslate`. Sai thì trả `400`.
- `backfill` đặt `enabled_at = null` và `cursor_file_id = 0`, rồi trả số EPUB ước tính (dùng count, không load danh sách).

**Method mới trong `BookService`** (module khác không được query `book_files` trực tiếp):

```ts
listContentFilesAfter(opts: { afterId: number; createdAfter: Date | null; format: 'epub'; limit: number }):
  Promise<{ id: number; bookId: number; fileHash: string; absolutePath: string; language: string | null }[]>
countContentFiles(opts: { createdAfter: Date | null; format: 'epub' }): Promise<number>
```

Cả hai chỉ lấy file `role = 'content'`, có `fileHash`, sắp xếp theo `id` tăng dần, và chỉ select đúng các cột cần.

## Việc cần làm

1. Schema và migration. Chạy `pnpm db:migrate` trên DB local đang có dữ liệu.
2. Shared types theo hợp đồng ở trên. Push sớm để Agent 3 dùng.
3. **Worker:**
   - Lấy job với `order by (origin = 'auto'), updated_at, id`.
   - Bắt `ProviderThrottledError`: trả job về `pending` với `errorCode = 'provider_throttled'`, **không** tăng `attemptCount` (trừ lại phần đã tăng lúc claim).
   - Chạy job theo lát thời gian: sau mỗi chương, nếu đã chạy quá `JOB_SLICE_MS = 10 phút` và có job `pending` khác, thì trả job về `pending` mà không tăng `attemptCount`. Lượt sau đi tiếp nhờ cache đoạn dịch.
4. **`TranslationAutoService.enqueue()`**: chạy `@Interval(60_000)` trong cùng advisory lock của worker. Các bước:
   1. Đọc settings. Thiếu `enabled`, `runAsUserId` hoặc provider mặc định thì bỏ qua.
   2. Tính `slots = queueLimit - số job auto đang pending/processing`. Nếu `slots <= 0` thì dừng.
   3. Lấy file bằng `listContentFilesAfter({ afterId: cursor, createdAfter: enabledAt, format: 'epub', limit: 50 })`.
   4. Bỏ qua file nếu:
      - đã có job cho `targetLang`;
      - `language` chuẩn hóa ra là tiếng Việt (`vi`, `vie`, `vi-VN`, `vietnamese`, `tiếng việt`, không phân biệt hoa thường);
      - `language` trống và `looksVietnamese(path)` trả true.
   5. `insert ... on conflict do nothing` với `origin = 'auto'` và `requestedByUserId = runAsUserId`. Cập nhật `cursor_file_id` trong cùng transaction.
   6. Log `[translation.auto_enqueue] [end] scanned=.. queued=.. skippedVi=.. skippedExisting=.. durationMs=..`. Có lỗi thì log `[fail]`.
5. **`looksVietnamese(path)`**:
   - Đọc chương đầu của spine, tối đa 16 KB văn bản. Không load cả sách.
   - Tính tỉ lệ ký tự chỉ tiếng Việt mới có (ă â đ ê ô ơ ư và các nguyên âm có dấu thanh tiếng Việt). Vượt ngưỡng thì trả true.
   - Ngưỡng lấy bằng thực nghiệm trên book #8 (tiếng Việt) và book #4 (tiếng Anh) trong thư viện local.

## Tiêu chí xong

- Migration được tạo bằng Drizzle Kit và áp dụng sạch trên DB đang có dữ liệu.
- **Test:**
  - Cursor tiến đúng.
  - `queueLimit` được tôn trọng.
  - Sách tiếng Việt (theo metadata, và theo `looksVietnamese`) bị bỏ qua.
  - Chạy `enqueue` 2 lần liên tiếp không tạo job trùng.
  - Job `manual` được lấy trước job `auto`.
  - `provider_throttled` không tăng `attemptCount`.
  - Lát thời gian trả job về `pending` khi có job khác đang chờ.
  - `runAsUserId` không có quyền thì trả 400.
- Test của module `book` vẫn pass. Prettier, ESLint và typecheck sạch.

## Quy tắc chung

- Làm trên nhánh riêng, ví dụ `BO-<issue>-translation-auto-queue`. Không push, merge hay deploy.
- Không thêm trailer `Co-authored-by`. Không dùng em dash.
- Cần sửa file ngoài danh sách thì báo trước, không tự sửa.
