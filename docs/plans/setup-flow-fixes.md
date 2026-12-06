# Setup flow (first admin account): bug analysis and dev tasks

## Context

Request bị lỗi khi tạo tài khoản admin đầu tiên:

```
POST /api/v1/auth/setup
x-setup-token: 1
{"username":"admin","name":"Peuin","email":"admin@admin.com","password":"admin123"}
```

Môi trường đang chạy: Docker container `bookorbit-app` (image `bookorbit:local`, compose `docker-compose.yml`), `NODE_ENV=production`, port 3000. `GET /api/v1/auth/setup-status` trả về `{"needsSetup":true,"allowRegistration":false}`.

## Reproduce result

Gọi lại đúng request trên:

1. `400 Bad Request` với message `["Password must contain at least one uppercase letter, one lowercase letter, and one digit"]`.
2. Gọi thêm vài lần trong 1 phút: `429 Too Many Requests` với message `"ThrottlerException: Too Many Requests"` (`@Throttle` limit 3 / 60s trên `POST /auth/setup`).

## Root causes

| # | Cause | Where |
|---|-------|-------|
| 1 | Password `admin123` không có chữ hoa. `SetupDto.password` yêu cầu >= 8 ký tự + chữ hoa + chữ thường + chữ số. Đây là đúng thiết kế, không phải bug backend. | `server/src/modules/auth/dto/setup.dto.ts` |
| 2 | Frontend không validate password trước khi submit, nên user chỉ thấy lỗi sau khi gửi request, và mỗi lần thử tốn 1 lượt trong quota 3 lần/phút, rất dễ dính 429. | `client/src/features/auth/SetupPage.vue` (`handleSubmit`) |
| 3 | Lỗi từ server hiển thị thô, tiếng Anh, không qua i18n. Với lỗi validation, `err.message` là mảng, bị `new Error(array)` nối bằng dấu phẩy. Với 429 hiện nguyên chuỗi `ThrottlerException: Too Many Requests`. Với 403 hiện `Invalid setup token`, 409 hiện `Setup already completed`. | `client/src/features/auth/composables/useAuth.ts` (`setup()`, dòng ~166-192) |
| 4 | Ở production, `x-setup-token` phải khớp chính xác với env `SETUP_BOOTSTRAP_TOKEN` của container (so sánh sha256 + `timingSafeEqual`). Nếu giá trị `1` không khớp, request sẽ bị 403 ngay khi password đã hợp lệ. UI chỉ ghi "(bắt buộc trong môi trường triển khai)" nhưng không biết server có đang yêu cầu token hay không. | `server/src/modules/auth/auth.service.ts` (`assertSetupToken`) |

## Immediate workaround (không cần code)

- Dùng password đủ điều kiện, ví dụ `Admin123`.
- Header `x-setup-token` phải bằng giá trị `SETUP_BOOTSTRAP_TOKEN` trong file env dùng để chạy `docker-compose.yml`.
- Nếu đã bị 429, chờ 60 giây rồi thử lại.

## Dev tasks

Theo đúng conventions trong `CLAUDE.md` (Vue `<script setup>`, handler dạng bare method reference, không hardcode màu, i18n qua `t()`, không dùng em dash).

### Task 1: Client-side password validation trên SetupPage

Files: `client/src/features/auth/SetupPage.vue`, có thể tách rule ra `client/src/features/auth/utils/` hoặc composable nếu đã có chỗ phù hợp (kiểm tra `RegisterPage` / form đổi mật khẩu xem đã có rule dùng chung chưa, nếu có thì tái sử dụng).

- Áp dụng cùng rule với backend: min 8, max 1024, regex `/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/`.
- Trong `handleSubmit`, nếu không hợp lệ thì set `error` bằng key i18n và `return` trước khi gọi `setup()` (không tốn lượt throttle).
- Optional: hiển thị inline trạng thái rule dưới ô password (hint hiện tại: `auth.fields.passwordHint`).
- Kiểm tra cả username (min 3, max 100) và name (min 1, max 255) theo `SetupDto`.

Acceptance:
- Nhập `admin123` thì không có request nào gửi đi, hiện lỗi đã localize.
- Nhập `Admin123` thì request được gửi.

### Task 2: Map lỗi setup sang thông báo có i18n

Files: `client/src/features/auth/composables/useAuth.ts`, `client/src/features/auth/SetupPage.vue`, `client/src/locales/en.json`, `client/src/locales/vi.json` (các locale khác: thêm key tiếng Anh hoặc để fallback theo cách project đang làm, kiểm tra cấu hình vue-i18n fallback).

- Tạo `SetupError` (tương tự `LoginError` / `RegisterError` đã có trong `useAuth.ts`) mang `status`, `messages: string[]`, `retryAfterSeconds?` (đọc header `retry-after`).
- Chuẩn hoá `err.message`: nếu là mảng thì giữ mảng, nếu là string thì bọc thành mảng.
- Trong `SetupPage.vue` map theo status:
  - `400`: hiển thị message validation (hoặc key i18n chung `auth.setup.errors.invalidInput` kèm danh sách).
  - `403`: `auth.setup.errors.invalidToken` (gợi ý kiểm tra `SETUP_BOOTSTRAP_TOKEN`).
  - `409`: `auth.setup.errors.alreadyCompleted`, kèm nút/link về `/login`.
  - `429`: `auth.setup.errors.tooManyAttempts` có tham số số giây chờ.
  - khác: `auth.setup.errors.failed` (đã có).
- Không hiển thị chuỗi `ThrottlerException` ra UI.

Acceptance:
- Mỗi status trên hiển thị đúng thông báo tiếng Việt khi locale là `vi`.
- Unit test (Vitest) cho phần parse lỗi trong `useAuth` và cho `SetupPage` (không gọi `setup()` khi password sai). Test hiện có: `client/src/features/auth/__tests__/`.

### Task 3 (optional, cần confirm với owner): báo cho UI biết token có bắt buộc không

- Thêm field `setupTokenRequired: boolean` vào response `GET /api/v1/auth/setup-status` (`true` khi `app.nodeEnv !== 'development'`), lấy logic từ cùng nguồn với `assertSetupToken` để không lệch nhau.
- Cập nhật type response: nếu type đang nằm ở `packages/types/` thì sửa ở đó, không duplicate. Cập nhật `useSetupStatus.ts` và test `useSetupStatus.spec.ts`, `auth.service.test.ts` (case `setupStatus`).
- `SetupPage.vue`: khi `setupTokenRequired` thì ô token `required` và validate rỗng trước khi submit.
- Không thay đổi throttle limit và không nới password policy.

## Out of scope

- Không đổi password policy backend.
- Không đổi throttle `3 / 60s` của `POST /auth/setup`.
- Không log hay echo giá trị setup token.

## Verification checklist

- `cd client && npx vitest run src/features/auth` pass.
- `cd client && npx eslint . && npx prettier --check .` sạch.
- Nếu làm Task 3: `cd server && npx vitest run src/modules/auth` pass, typecheck server + client.
- Manual: mở `/setup`, thử `admin123` (bị chặn ở client), thử token sai (403 localized), thử 4 lần nhanh (429 localized có số giây), thử hợp lệ (vào app).
