# ArchGame
سامانه مدیریت گیم‌نت تحت شبکه داخلی (LAN).

## معماری
- Frontend: React + TypeScript + Vite
- Backend: NestJS + Prisma
- Database: PostgreSQL
- Runtime: Docker Compose

## اجرای محلی
1. فایل `.env.example` را به `.env` کپی کنید.
2. مقدار `POSTGRES_PASSWORD` را با یک رمز قوی جایگزین کنید.
3. اجرا: `docker compose up --build`
4. پنل: `http://localhost:8080`
5. دستگاه‌های دیگر شبکه با IP داخلی کامپیوتر سرور و پورت 8080 متصل شوند.

## قوانین صورتحساب
- هر دقیقه شروع‌شده، یک دقیقه کامل محاسبه می‌شود.
- تعرفه ساعتی هنگام شروع جلسه snapshot می‌شود؛ تغییر تعرفه بعدی روی جلسه فعال اثر ندارد.
- مبلغ استفاده از فرمول `ceil(billableMinutes * hourlyRate / 60)` محاسبه می‌شود.
- مبلغ‌ها عدد صحیح در واحد پول انتخاب‌شده هستند.
- زمان شروع و پایان فقط از ساعت سرور گرفته می‌شود، نه ساعت مرورگر.
- آیتم‌های اضافه در مبلغ کل لحاظ می‌شوند؛ انبارداری فعلاً خارج از محدوده است.

## API فعلی
- `GET /api/health`
- `GET /api/devices`
- `POST /api/devices` با بدنه `{ "name": "PC-01", "type": "PC", "hourlyRate": 120000 }`
- `POST /api/devices/:deviceId/sessions` با بدنه اختیاری `{ "customerName": "..." }`
- `GET /api/sessions/:sessionId/quote`
- `POST /api/sessions/:sessionId/finish`

## تست موتور تعرفه
در پوشه backend اجرا کنید: `npm run test:pricing`.

## نکات عملیاتی
- برای دسترسی LAN، پورت 8080 را فقط برای شبکه Private در Windows Firewall مجاز کنید.
- از volume دیتابیس به‌طور منظم backup بگیرید.
- این نسخه اسکلت و گردش‌کار اولیه دستگاه/جلسه است؛ احراز هویت و مدیریت نقش اپراتورها هنوز پیاده‌سازی نشده است.
