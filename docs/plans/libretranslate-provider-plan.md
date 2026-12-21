# Plan: Thêm LibreTranslate làm provider dịch và tự dịch sách sang tiếng Việt

Bổ sung cho [reader-parallel-translation-plan.md](reader-parallel-translation-plan.md). Chỉ là plan, chưa có code.

Chia việc cho 3 agent, không trùng file:

| Agent | File giao việc | Phạm vi |
|---|---|---|
| 1 | [agent-1-provider-layer.md](libretranslate/agent-1-provider-layer.md) | §4.0, §4.2-4.4: bộ giới hạn, backoff, adapter LibreTranslate |
| 2 | [agent-2-schema-jobs.md](libretranslate/agent-2-schema-jobs.md) | §4.1, §4.5-4.8: schema và migration, worker, tự xếp hàng, API, shared types |
| 3 | [agent-3-docker-frontend.md](libretranslate/agent-3-docker-frontend.md) | §5-6: docker compose, giao diện admin, hướng dẫn |

Thứ tự merge: Agent 2 làm phần schema và types trước, sau đó merge Agent 1, Agent 2, rồi Agent 3. Ba agent làm song song được nhờ phần hợp đồng ghi trong từng file.

## 1. Mục tiêu

- Admin chọn được provider kiểu `libretranslate` (tự host, không cần AI trả phí) bên cạnh `openai-compatible`.
- Tự xếp hàng job dịch EPUB mới thêm vào thư viện sang tiếng Việt, từ mọi ngôn ngữ nguồn.
- Chạy từ từ theo thời gian, không làm nghẽn VPS hay người đang đọc.
- Dùng chung PostgreSQL hiện tại: cấu hình, cache đoạn dịch và hàng đợi job đều nằm trong DB BookOrbit.

## 2. Hiện trạng cần biết

- `translation_providers.type` bị khóa bằng check `type = 'openai-compatible'`. Cột `model` là `notNull` và nằm trong khóa cache `translation_segments_cache`.
- `OpenAiTranslationProvider` được inject thẳng vào `TranslationService` và `TranslationAdminService`. Chưa có lớp trừu tượng provider.
- Bộ giới hạn concurrency (`active` map) báo `503 provider busy` ngay khi đầy thay vì chờ. Job nền và người đang đọc dùng chung slot, nên job có thể bị đánh trượt một lần thử.
- Worker chạy 1 job trên toàn hệ thống (advisory lock), gọi provider liên tục, không có nhịp chậm. Gặp 429 chỉ thử lại 1 lần sau 500ms.
- Job chỉ nhận EPUB có `fileHash` (`requireIndexedEpub`). Worker yêu cầu `requestedByUserId` có quyền `ReaderAiTranslate`.
- Ngôn ngữ sách nằm ở `book_metadata.language`, là chuỗi tự do và có thể trống.

## 3. Quyết định thiết kế

| Vấn đề | Quyết định | Lý do |
|---|---|---|
| "Dùng chung DB" | LibreTranslate không cần Postgres. Không bật `LT_API_KEYS` (vì nó dùng SQLite riêng). Mọi trạng thái nằm trong Postgres của BookOrbit. | Container LibreTranslate không giữ trạng thái gì ngoài volume chứa model. |
| Khóa cache khi không có model | Service tự điền `model = 'libretranslate'` cho kiểu này. Giữ `notNull`. | Không phải đổi khóa cache. Đổi provider hay model thì cache cũ không bị dùng nhầm. |
| Gắn vào luồng upload/scanner? | Không. Worker tự quét theo cursor. | Không sửa module `upload`/`scanner` của người khác. Quét theo cursor thì tự giãn tải, chạy lại được và không tạo job trùng. |
| Thứ tự job | Job thủ công chạy trước job tự động. | Người bấm "dịch" không phải chờ sau hàng nghìn job tự động. |
| Backpressure | Số job `auto` đang `pending` không vượt quá `queueLimit`. | 10k sách không biến thành 10k dòng job cùng lúc. |

## 4. Backend

### 4.0 Điều kiện tiên quyết: sửa tải (làm trước LibreTranslate)

Tách bộ giới hạn ra `providers/provider-gate.ts` (`ProviderGate`):

- `acquire(providerId, maxConcurrency, kind: 'interactive' | 'job', signal)` chờ trong hàng đợi thay vì báo lỗi.
- Job nền không bao giờ dùng slot cuối cùng khi `maxConcurrency >= 2`, để dành cho người đang đọc.
- Nhịp chậm: giữa hai lần gọi cùng provider phải cách ít nhất `minDelayMs`.
- Request của người đang đọc chờ tối đa khoảng 10 giây rồi mới trả 503, để giao diện không bị treo.

Backoff dùng chung cho mọi adapter:

- Lỗi 429/5xx/timeout được thử lại 1s, 2s, 4s, 8s, tối đa 30s, có đọc header `Retry-After`.
- Hết số lần thử thì worker trả job về `pending` mà **không** tăng `attemptCount` (thêm mã lỗi `provider_throttled`).

### 4.1 Schema (`server/src/db/schema/translation.ts`, sau đó chạy `pnpm db:generate`)

`translation_providers`:

- Check `translation_provider_type`: `type in ('openai-compatible','libretranslate')`.
- Thêm `min_delay_ms integer not null default 0`, check `between 0 and 60000`.

`book_translation_jobs`:

- Thêm `origin varchar(10) not null default 'manual'`, check `origin in ('manual','auto')`.
- Đổi index `translation_job_queue` thành `(status, origin, updated_at)`, để worker lấy job theo `order by (origin = 'auto'), updated_at, id`.

Bảng mới `translation_auto_settings`, chỉ có 1 dòng (`id smallint primary key`, check `id = 1`):

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `enabled` | boolean, default false | Mặc định tắt |
| `target_lang` | varchar(10), default `'vi'` | |
| `run_as_user_id` | integer, FK `users.id`, `on delete set null` | Tài khoản admin chạy job tự động |
| `queue_limit` | smallint, default 3, check 1..50 | Backpressure |
| `cursor_file_id` | integer, default 0 | `book_files.id` lớn nhất đã quét |
| `enabled_at` | timestamptz, nullable | Chỉ quét file tạo sau mốc này, trừ khi backfill |
| `updated_at` | timestamptz | |

### 4.2 Adapter LibreTranslate (`providers/libretranslate.provider.ts`)

- Gọi `POST {baseUrl}/translate` với body `{ q: string[], source: sourceLang ?? 'auto', target, format: 'text', api_key? }`. Kết quả mong đợi là `{ translatedText: string[] }`.
- Mỗi request tối đa 10 đoạn / 2.000 ký tự, vì LibreTranslate chạy trên CPU và chậm hơn LLM.
- Kiểm tra dữ liệu trả về: `translatedText` phải là mảng cùng độ dài, mọi phần tử là chuỗi không rỗng. Sai thì chia đôi batch, giống cách làm của adapter OpenAI.
- Lỗi được map như sau: 400 → `invalid_response`, 403 → `unauthorized`, 429 → `throttled`, `fetch` lỗi → `connect_failed`, abort → `timeout` (60s). Log theo format `[translation.provider_call] [start|end|fail]`.
- Test kết nối: `GET /languages`, kiểm tra có mục `vi` trong `targets`. Thiếu `vi` thì báo `language_not_loaded`, gợi ý cấu hình `LT_LOAD_ONLY`.

### 4.3 Chọn provider theo `type` (`providers/translation-engine.ts`)

- Interface `TranslationEngine { translate(p, texts, target, source?): Promise<string[]>; test(p): Promise<...> }`.
- `TranslationEngineRegistry.for(p)` trả về adapter theo `p.type`.
- `TranslationService.translateBatch` và `TranslationAdminService.test` gọi qua registry, không inject `OpenAiTranslationProvider` trực tiếp nữa.
- `ProviderGate` và backoff bọc ngoài registry, nên mọi adapter đều được hưởng.

### 4.4 DTO (`dto/translation.dto.ts`)

- `type`: `@IsIn(['openai-compatible','libretranslate'])`.
- `model`: bắt buộc khi `type === 'openai-compatible'`. Với `libretranslate` thì bỏ qua, service tự điền.
- `minDelayMs`: tùy chọn, `@IsInt() @Min(0) @Max(60000)`.
- `AutoSettingsDto` (mọi trường tùy chọn): `enabled`, `targetLang` (dùng danh sách `codes`), `runAsUserId`, `queueLimit`.

### 4.5 Tự xếp hàng job (`translation-auto.service.ts`)

Chạy trong worker mỗi 60 giây, dưới cùng advisory lock:

1. Đọc settings. Bỏ qua nếu `enabled = false`, chưa có `runAsUserId`, hoặc chưa có provider mặc định.
2. `slots = queueLimit - count(pending/processing có origin = 'auto')`. Nếu `slots <= 0` thì dừng.
3. Gọi `BookService.listContentFilesAfter({ afterId: cursor, createdAfter: enabledAt, format: 'epub', limit: 50 })`. Đây là method mới export từ module `book` và chỉ trả `id, bookId, fileHash, language`. Theo CLAUDE.md, module khác không được query bảng `book_files` trực tiếp.
4. Với từng file, bỏ qua nếu:
   - đã có job cho `targetLang`;
   - `language` chuẩn hóa ra là tiếng Việt (`vi`, `vie`, `vietnamese`, `tiếng việt`);
   - `language` trống và `EpubTranslatorService.looksVietnamese(path)` trả true. Hàm này chỉ đọc khoảng 16 KB văn bản đầu, rồi tính tỉ lệ ký tự đặc trưng tiếng Việt (ă â đ ê ô ơ ư và dấu thanh).
5. Tạo job `origin = 'auto'` bằng `insert ... on conflict do nothing` cho tới khi hết `slots`. Cập nhật `cursor_file_id` trong cùng transaction.
6. Log: `[translation.auto_enqueue] [end] scanned=50 queued=2 skippedVi=7 skippedExisting=1 durationMs=...`.

Backfill thư viện cũ: endpoint riêng đặt `enabled_at = null` và `cursor_file_id = 0`. Chỉ chạy khi admin bấm.

### 4.6 Worker

- Lấy job với `order by (origin = 'auto'), updated_at, id`.
- Chia job theo lát thời gian: sau khi xong một chương, nếu job đã chạy quá `JOB_SLICE_MS` (ví dụ 10 phút) và có job khác đang chờ, thì trả job về `pending` mà không tăng `attemptCount`. Lượt sau đi tiếp nhờ cache đoạn dịch.
- Thay transaction giữ lock suốt job bằng lease: thêm cột `lease_until`, gia hạn sau mỗi chương. Phần này có thể tách sang một PR sau.

### 4.7 API

| Method | Path | Quyền |
|---|---|---|
| GET | `/api/v1/admin/translation/auto-settings` | `ManageAppSettings` |
| PATCH | `/api/v1/admin/translation/auto-settings` | `ManageAppSettings` |
| POST | `/api/v1/admin/translation/auto-settings/backfill` | `ManageAppSettings` |

- `runAsUserId` phải trỏ tới user có `ReaderAiTranslate` hoặc là superuser. Không đạt thì trả `400`.
- Provider CRUD giữ nguyên route. Chỉ mở rộng DTO và response (thêm `type`, `minDelayMs`).

### 4.8 Shared types (`packages/types/src/translation.ts`, file dùng chung)

- `TranslationProvider.type: 'openai-compatible' | 'libretranslate'`, thêm `minDelayMs`.
- Thêm `TranslationAutoSettings` và `TranslationAutoSettingsInput`.
- Thêm `origin` vào view của job.

## 5. Docker (file dùng chung)

`docker-compose.yml`, opt-in giống `kokoro`:

```yaml
  # Opt-in: add `--profile translate`. BookOrbit reaches it at http://libretranslate:5000.
  libretranslate:
    container_name: bookorbit-libretranslate
    image: ${LIBRETRANSLATE_IMAGE:-libretranslate/libretranslate:latest}
    profiles: ["translate"]
    restart: unless-stopped
    init: true
    expose:
      - "5000"
    environment:
      LT_LOAD_ONLY: ${LT_LOAD_ONLY:-en,vi,fr,de,es,zh,ja,ko,ru}
      LT_DISABLE_WEB_UI: "true"
      LT_THREADS: ${LT_THREADS:-2}
    volumes:
      - libretranslate-models:/home/libretranslate/.local
    mem_limit: ${LT_MEM_LIMIT:-3g}
    cpus: ${LT_CPUS:-1.5}
    security_opt:
      - no-new-privileges:true
    healthcheck:
      test: ["CMD-SHELL", "python -c \"import urllib.request;urllib.request.urlopen('http://127.0.0.1:5000/languages')\""]
      interval: 30s
      timeout: 10s
      retries: 5
      start_period: 300s
```

- Thêm `libretranslate-models:` vào phần `volumes:`.
- Ghim tag image cụ thể thay vì `latest` khi lên production.
- `docker-compose.dev.yml`: cùng service nhưng publish `127.0.0.1:5000:5000`, để server chạy native gọi được qua `http://localhost:5000`.
- `cpus` và `mem_limit` là chỗ chính để giữ VPS không bị nghẽn. `minDelayMs` là chỗ thứ hai.

## 6. Frontend (tối thiểu, sau BE)

- `TranslationProviderSettings`: có select `type`, ẩn ô `model` khi chọn `libretranslate`, thêm ô `minDelayMs`. Nút "Kiểm tra" hiển thị lỗi `language_not_loaded`.
- Mục mới "Tự dịch sách mới": công tắc bật/tắt, ngôn ngữ đích, tài khoản chạy job, giới hạn hàng đợi, nút "Dịch cả thư viện cũ" có hộp xác nhận ghi rõ số EPUB ước tính.
- Danh sách job hiển thị nhãn `Tự động` / `Thủ công`.

## 7. Thứ tự làm và tiêu chí xong

| Bước | Nội dung | Kiểm tra |
|---|---|---|
| 1 | §4.0 `ProviderGate` và backoff | Unit test: job không làm người đọc nhận 503 khi `maxConcurrency=2`; 429 có `Retry-After` thì chờ đúng thời gian; `provider_throttled` không tăng `attemptCount` |
| 2 | §4.1 schema và migration | `pnpm db:generate` rồi `pnpm db:migrate` chạy sạch trên DB có dữ liệu cũ |
| 3 | §4.2-4.4 adapter, registry, DTO | Test adapter: q dạng mảng, sai độ dài, 403/429/500, timeout. Test DTO: `libretranslate` không cần `model` |
| 4 | §5 docker | `docker compose --profile translate up -d`, rồi nút "Kiểm tra" trả `ok` với `en→vi` |
| 5 | §4.5-4.7 tự xếp hàng và API | Test: cursor tiến đúng, `queueLimit` được tôn trọng, sách tiếng Việt bị bỏ qua, chạy lại 2 lần không tạo job trùng, job thủ công chạy trước job tự động |
| 6 | §6 frontend | Admin bật tính năng, upload 1 EPUB tiếng Anh, job `auto` xuất hiện và đạt `ready`, mở được trong split view |
| 7 | Đo tải trên VPS 2 vCPU | Ghi lại thời gian dịch 1 cuốn khoảng 100k từ, CPU và RAM, và độ trễ trang đọc khi job đang chạy |

## 8. Rủi ro

- **Chất lượng:** LibreTranslate dịch tiếng Việt yếu, nhất là văn học. Cặp không có tiếng Anh sẽ dịch vòng qua tiếng Anh, nên `LT_LOAD_ONLY` luôn phải có `en`. Nên cho admin đổi sang provider LLM cho từng job.
- **Khối lượng:** dịch lùi cả thư viện hàng chục nghìn cuốn trên CPU có thể mất rất lâu. Backfill phải là thao tác chủ động, và giao diện phải hiện ước tính trước khi chạy.
- **Ổ đĩa:** mỗi bản dịch là một EPUB mới trong `.translation-cache`, tốn thêm dung lượng gần bằng sách gốc. Cần hiện tổng dung lượng trong admin.
- **Nhận diện ngôn ngữ sai:** metadata sai hoặc sách song ngữ sẽ bị dịch nhầm hoặc bị bỏ qua. Admin xóa job hoặc bấm dịch thủ công là đủ để sửa.
- **File dùng chung:** `packages/types/src/translation.ts`, `docker-compose*.yml`, schema `translation.ts`, thư mục migrations và `BookService`. Cần báo agent khác trước khi sửa.

## 9. Câu hỏi còn mở

1. Danh sách ngôn ngữ cho `LT_LOAD_ONLY` mặc định: mỗi ngôn ngữ thêm khoảng 100-200 MB ổ đĩa và RAM.
2. Tài khoản nào làm `runAsUserId` mặc định: superuser đầu tiên, hay bắt admin phải chọn?
3. Có cần khung giờ chạy (ví dụ chỉ chạy 0h-6h) không, hay `cpus` cộng `minDelayMs` là đủ?
