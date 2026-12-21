# Agent 1: Lớp provider (bộ giới hạn, backoff, adapter LibreTranslate)

Plan gốc: [../libretranslate-provider-plan.md](../libretranslate-provider-plan.md), mục §4.0, §4.2, §4.3, §4.4 (phần provider).
Hai agent còn lại: [Agent 2](agent-2-schema-jobs.md) (schema, job, tự xếp hàng), [Agent 3](agent-3-docker-frontend.md) (docker, frontend).

## Mục tiêu

Mọi lần gọi provider dịch đều đi qua một lớp chung. Lớp này:

- chờ slot thay vì báo lỗi;
- giãn nhịp giữa các lần gọi;
- lùi dần khi provider báo quá tải;
- chọn adapter theo `type`, gồm `openai-compatible` có sẵn và `libretranslate` mới.

## File được sửa

Chỉ agent này được sửa các file sau:

- `server/src/modules/translation/providers/` (toàn bộ thư mục), gồm:
  - `provider-gate.ts` (mới)
  - `provider-backoff.ts` (mới)
  - `translation-engine.ts` (mới: interface và registry)
  - `libretranslate.provider.ts` (mới)
  - `openai-compatible-translation.provider.ts` (sửa)
  - test của các file trên
- `server/src/modules/translation/translation.service.ts`
- `server/src/modules/translation/translation-admin.service.ts`
- `server/src/modules/translation/translation.errors.ts`
- `server/src/modules/translation/dto/translation.dto.ts`, chỉ phần `ProviderDto` / `UpdateProviderDto`
- `server/src/modules/translation/translation.module.ts`. Agent này sửa trước. Agent 2 sẽ thêm 2 dòng của mình khi rebase.
- Các test có sẵn: `translation.test.ts` và test của provider.

## Không được sửa

- `server/src/db/schema/**` và thư mục migrations: thuộc Agent 2.
- `translation-job.worker.ts`, `translation-job.service.ts`, `epub-translator.service.ts`: thuộc Agent 2.
- `packages/types/**`: thuộc Agent 2.
- `docker-compose*.yml` và `client/**`: thuộc Agent 3.

## Hợp đồng với các agent khác

**Agent 2 sẽ thêm cột `translation_providers.min_delay_ms`** (field Drizzle là `minDelayMs: number`) và mở check `type` cho `'libretranslate'`.

- Trước khi Agent 2 merge, đọc giá trị bằng `(p as { minDelayMs?: number }).minDelayMs ?? 0`, gom vào một hàm `delayOf(p)` duy nhất.
- Sau khi Agent 2 merge, bỏ ép kiểu.

**Export từ `translation.errors.ts`** để Agent 2 dùng trong worker:

```ts
export class ProviderThrottledError extends Error {} // hết lượt backoff do 429/5xx/timeout
```

Khi provider vẫn quá tải sau khi đã backoff hết lượt:

- `TranslationService.translateBatch(..., jobProvider)` ném `ProviderThrottledError` nếu được gọi từ job.
- Với request của người đang đọc thì vẫn trả `503 ServiceUnavailableException`.

**DTO provider:**

- `type`: `IsIn(['openai-compatible','libretranslate'])`.
- `model`: bắt buộc khi `type` là `openai-compatible`. Khi là `libretranslate` thì service ghi `model = 'libretranslate'`.
- `minDelayMs`: tùy chọn, số nguyên 0..60000.
- **Response giữ nguyên các trường cũ**, chỉ thêm `type` và `minDelayMs`.

**Admin test** trả thêm mã lỗi `language_not_loaded`, dùng khi LibreTranslate không có `vi` trong `targets`. Agent 3 hiển thị mã này.

## Việc cần làm

1. **`ProviderGate`**, thay cho map `active` trong adapter OpenAI. Hàm chính là `acquire(provider, kind: 'interactive' | 'job', signal) → release`.
   - Hàng đợi FIFO cho mỗi `providerId`. Giới hạn bằng `maxConcurrency`.
   - `kind = 'job'` không được lấy slot cuối khi `maxConcurrency >= 2`.
   - Giữa hai lần bắt đầu gọi cùng một provider phải cách ít nhất `delayOf(p)` ms.
   - `interactive` chờ tối đa 10s rồi ném 503. `job` chờ vô hạn, nhưng huỷ được qua `signal`.
2. **Backoff**: thử lại khi gặp 429, 5xx hoặc timeout với khoảng chờ 1s, 2s, 4s, 8s, 16s (tối đa 30s). Có header `Retry-After` thì theo header. Hết lượt thì ném `ProviderThrottledError`.
3. **`TranslationEngine` và `TranslationEngineRegistry.for(p)`**. Chuyển `OpenAiTranslationProvider` sang implement interface này, và bỏ phần giới hạn concurrency bên trong nó.
4. **`LibreTranslateProvider`**:
   - Gọi `POST {baseUrl}/translate` với body `{ q: string[], source: source ?? 'auto', target, format: 'text', api_key? }`, kết quả là `{ translatedText: string[] }`.
   - Mỗi request tối đa 10 đoạn và 2.000 ký tự. Timeout 60s. Dùng `redirect: 'error'`.
   - Kết quả phải là mảng cùng độ dài với input, mọi phần tử là chuỗi không rỗng. Nếu sai thì chia đôi batch và gửi lại.
   - Map lỗi: 400 → `invalid_response`, 403 → `unauthorized`, 429 → backoff, lỗi mạng → `connect_failed`, abort → `timeout`.
   - `test(p)`: gọi `GET {baseUrl}/languages`, kiểm tra có `vi`, sau đó dịch thử `"Hello world"`.
5. `TranslationService` và `TranslationAdminService.test` gọi provider qua registry và gate.
6. Log theo đúng format trong CLAUDE.md:
   - `[translation.provider_call] [start|end|fail] providerId=.. type=.. segments=.. durationMs=..`
   - `[translation.provider_backoff] [fail] providerId=.. attempt=.. waitMs=.. errorClass=..`
   - Không log `apiKey` hay nội dung sách. Chuỗi trong dấu ngoặc kép phải đi qua `sanitizeLogValue()`.

## Tiêu chí xong

- **Unit test (Vitest, `.test.ts`)**:
  - `maxConcurrency=2`: một job đang chạy và người đọc gửi 2 request liên tiếp thì người đọc không nhận 503.
  - Gate tôn trọng `minDelayMs` (dùng fake timer).
  - 429 có `Retry-After: 3` thì chờ 3s. Hết lượt thì ném `ProviderThrottledError`.
  - LibreTranslate: `q` dạng mảng, kết quả sai độ dài, 403, 500, timeout, chia đôi batch.
  - DTO: `libretranslate` không cần `model`, còn `openai-compatible` thiếu `model` thì trả 400.
- Toàn bộ test cũ của module translation vẫn pass.
- `cd server && npx prettier --write` các file đã sửa, `npx eslint src/modules/translation` sạch, typecheck pass.

## Quy tắc chung

- Làm trên nhánh riêng, ví dụ `BO-<issue>-translation-provider-gate`. Không push, merge hay deploy.
- Không thêm trailer `Co-authored-by`. Không dùng em dash.
- Cần sửa file ngoài danh sách thì báo trước, không tự sửa.
