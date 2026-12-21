# Agent 3: Docker LibreTranslate và giao diện admin

Plan gốc: [../libretranslate-provider-plan.md](../libretranslate-provider-plan.md), mục §5 và §6.
Hai agent còn lại: [Agent 1](agent-1-provider-layer.md) (lớp provider), [Agent 2](agent-2-schema-jobs.md) (schema, job, tự xếp hàng).

## Mục tiêu

- Chạy được LibreTranslate dưới dạng service tùy chọn trong compose, có giới hạn CPU và RAM.
- Admin cấu hình được provider `libretranslate` và mục "Tự dịch sách mới".
- Người dùng phân biệt được job `Tự động` và `Thủ công`.

## File được sửa

Chỉ agent này được sửa các file sau:

- `docker-compose.yml`, `docker-compose.dev.yml`, `docker-compose.local.yml`
- `server/.env.example`: chỉ thêm biến `LT_*`, có chú thích
- `client/src/features/settings/TranslationProviderSettings.vue` và test của nó
- File mới `client/src/features/settings/TranslationAutoSettings.vue` và test của nó
- File mới `client/src/features/settings/composables/useTranslationAutoSettings.ts`, hoặc đặt theo đúng cấu trúc đang có trong `features/settings`
- `client/src/features/reader/BookTranslationsPanel.vue`: chỉ để hiển thị nhãn `origin`
- `client/src/features/reader/parallel/api/translation.api.ts`: thêm hàm gọi API auto-settings, và chuyển các type đang khai báo trùng sang import từ `@bookorbit/types`
- File locale: chỉ thêm key mới, không sửa key cũ
- Trang hướng dẫn (README hoặc `docs/`): mục "Bật LibreTranslate"

## Không được sửa

- `server/**`: thuộc Agent 1 và Agent 2.
- `packages/types/**`: Agent 2 thêm type. Nếu cần thêm hay đổi thì nhắn Agent 2.
- Các file EPUB/PDF reader khác, và mọi thay đổi chưa commit của agent khác trong working tree.

## Hợp đồng dùng (Agent 2 định nghĩa, Agent 1 bổ sung mã lỗi)

**Types** trong `@bookorbit/types`:

- `TranslationProviderType`
- `TranslationProvider.minDelayMs`
- `TranslationAutoSettings`, `TranslationAutoSettingsInput`, `TranslationBackfillResult`
- `BookTranslationJob.origin`

**API**, đều cần quyền `ManageAppSettings`. Ở frontend dùng `usePermissions().hasPermission(...)`, không dùng `isSuperuser`:

| Method | Path |
|---|---|
| GET / PATCH | `/api/v1/admin/translation/auto-settings` |
| POST | `/api/v1/admin/translation/auto-settings/backfill`, trả `{ estimatedFiles }` |
| Provider CRUD | giữ route cũ `/api/v1/admin/translation/providers`. Body thêm `type`, `minDelayMs`; `model` không bắt buộc với `libretranslate` |

**Mã lỗi mới** của nút test provider: `language_not_loaded`. Nội dung hiển thị gợi ý thêm `vi` vào `LT_LOAD_ONLY`.

Lưu ý: backend từ chối mọi trường lạ (`forbidNonWhitelisted`). Body gửi lên chỉ được chứa đúng các trường có trong hợp đồng.

## Việc cần làm

### 1. Docker

Thêm service theo mẫu `kokoro` trong `docker-compose.yml`:

- profile `translate`; image `${LIBRETRANSLATE_IMAGE:-libretranslate/libretranslate:<tag cụ thể>}`, không dùng `latest`;
- `expose: 5000`, không publish cổng ra host;
- environment: `LT_LOAD_ONLY=${LT_LOAD_ONLY:-en,vi,fr,de,es,zh,ja,ko,ru}`, `LT_DISABLE_WEB_UI=true`, `LT_THREADS=${LT_THREADS:-2}`;
- volume `libretranslate-models:/home/libretranslate/.local`;
- giới hạn `mem_limit: ${LT_MEM_LIMIT:-3g}` và `cpus: ${LT_CPUS:-1.5}`;
- `security_opt: no-new-privileges:true`;
- healthcheck gọi `/languages` với `start_period: 300s`, vì lần đầu phải tải model.

Hai file compose còn lại:

- `docker-compose.dev.yml`: cùng service nhưng publish `127.0.0.1:5000:5000` cho server chạy native.
- `docker-compose.local.yml`: theo cách project `bookorbit-local` đang cấu hình các service khác.

Kiểm tra: `docker compose --profile translate up -d`, sau đó `curl -s localhost:5000/languages` (bản dev) có `vi`.

### 2. TranslationProviderSettings

- Thêm select `type`. Khi chọn `libretranslate` thì ẩn ô `model`, gợi ý Base URL `http://libretranslate:5000` (Docker) hoặc `http://localhost:5000` (dev).
- Thêm ô `minDelayMs` (ms, 0..60000) kèm giải thích ngắn: "giãn nhịp để giảm tải máy chủ".
- Hiển thị mã lỗi `language_not_loaded`.

### 3. TranslationAutoSettings (mục mới, ngay dưới phần provider)

- Các điều khiển:
  - công tắc bật/tắt;
  - ngôn ngữ đích, mặc định `vi`;
  - chọn tài khoản chạy job: chỉ liệt kê user có quyền dịch, dùng API user có sẵn và có phân trang;
  - `queueLimit` (1..50).
- Hiển thị `pendingAutoJobs` và `enabledAt`.
- Nút "Dịch cả thư viện cũ":
  - Hộp xác nhận ghi rõ số EPUB ước tính, kèm cảnh báo về thời gian và dung lượng.
  - Chỉ gọi `backfill` khi người dùng xác nhận.

### 4. BookTranslationsPanel

Hiển thị badge `Tự động` cho job có `origin === 'auto'`.

### 5. Hướng dẫn

Viết mục "Bật LibreTranslate": bật profile, chọn ngôn ngữ, ước tính RAM và ổ đĩa, tạo provider, bật tự dịch.

## Quy ước frontend (bắt buộc, xem CLAUDE.md)

- `<script setup lang="ts">`. Event handler phải là tên hàm, không viết biểu thức inline.
- Dùng `fetch` qua `api-json` có sẵn. Chỉ dùng Tailwind với token màu, không hardcode màu. Icon dùng `lucide-vue-next`.
- Select native dùng chung rule mũi tên trong `main.css`. Không thêm `appearance-none` trừ khi tự vẽ icon.
- Phải chạy được trên cả desktop và mobile.

## Tiêu chí xong

- Test component:
  - đổi `type` thì ẩn hoặc hiện ô `model`;
  - body gửi lên đúng hợp đồng, không có trường lạ;
  - nút backfill chỉ gọi API sau khi xác nhận;
  - mục auto-settings bị ẩn khi thiếu quyền.
- `npx vue-tsc --noEmit -p tsconfig.app.json`, Prettier và ESLint sạch.
- Chạy thật: admin tạo provider LibreTranslate, bấm Kiểm tra thì `ok`. Bật tự dịch, upload 1 EPUB tiếng Anh, job `Tự động` xuất hiện. Phần này chỉ chạy được sau khi Agent 1 và Agent 2 merge.

## Quy tắc chung

- Làm trên nhánh riêng, ví dụ `BO-<issue>-translation-admin-ui`. Không push, merge hay deploy.
- Không thêm trailer `Co-authored-by`. Không dùng em dash.
- Cần sửa file ngoài danh sách thì báo trước, không tự sửa.
