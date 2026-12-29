# ArchGame
سامانه مدیریت گیم‌نت روی شبکه داخلی (LAN)، با رابط فارسی و محاسبه صورتحساب بر اساس زمان واقعی سرور.

## امکانات فعلی
- ثبت دستگاه و تعرفه ساعتی مستقل
- شروع و پایان نشست مشتری و نمایش تایمر و مبلغ لحظه‌ای
- محاسبه هر دقیقه شروع‌شده به‌عنوان یک دقیقه کامل
- ثبت اقلام جانبی (نوشیدنی، خوراکی، دسته اضافه و ...) با شرح، مبلغ و تعداد؛ بدون انبارداری
- ذخیره ریز اقلام در صورتحساب و محاسبه جمع نهایی
- پایگاه داده PostgreSQL با نگهداری داده‌ها در volume داکر

## معماری و پورت‌ها
- Frontend: React + TypeScript + Vite، خروجی Nginx
- Backend: NestJS + Prisma
- Database: PostgreSQL 16
- تنها پورت منتشرشده روی میزبان: `8080` (پنل و API از مسیر یکسان)
- مسیر API: `/api`

## قانون محاسبه
- هر دقیقه شروع‌شده کامل محاسبه می‌شود: `billableMinutes = ceil(elapsedSeconds / 60)`
- مبلغ استفاده: `ceil(billableMinutes * hourlyRate / 60)`
- تعرفه در لحظه شروع نشست ذخیره می‌شود و تغییر تعرفه دستگاه، نشست باز را تغییر نمی‌دهد.
- زمان شروع و پایان با ساعت سرور ثبت می‌شود، نه ساعت مرورگر.
- مبالغ به صورت عدد صحیح در واحد پول تنظیم‌شده توسط مدیر وارد می‌شوند. در این نسخه برچسب واحد پول قابل تنظیم در پنل هنوز اضافه نشده؛ هنگام ورود مبالغ، همه اپراتورها باید از یک واحد ثابت (مثلاً تومان) استفاده کنند.
- مبلغ اقلام جانبی برابر مجموع `unitPrice × quantity` است و به مبلغ استفاده اضافه می‌شود.

---

## بخش اول: اجرای آزمایشی روی سیستم توسعه Garuda / Arch Linux

### پیش‌نیازها
1. Git
2. Docker Engine و Docker Compose plugin
3. دسترسی اینترنت برای دریافت imageها و بسته‌های npm
4. حداقل چند گیگابایت فضای آزاد برای imageها و دیتابیس

در Garuda/Arch، Docker را نصب و سرویس را فعال کنید (اگر قبلاً نصب نیست):
```bash
sudo pacman -S --needed git docker docker-compose
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"
```
پس از افزودن کاربر به گروه docker، یک‌بار از نشست کاربری خارج و دوباره وارد شوید. تا آن زمان می‌توانید دستورهای Docker را با `sudo` اجرا کنید.

### دریافت سورس
```bash
git clone --branch develop https://github.com/archclb/ArchGame.git
cd ArchGame
```
برای تست آخرین نسخه پایدار منتشرشده از `main` استفاده کنید:
```bash
git switch main
git pull
```

### تنظیم محیط
فایل نمونه را کپی کنید:
```bash
cp .env.example .env
```
یک رمز قوی برای PostgreSQL بسازید و در `.env` قرار دهید. مقدار `DATABASE_URL` باید با نام کاربری، رمز، نام دیتابیس و سرویس `db` هماهنگ باشد. نمونه:
```dotenv
POSTGRES_DB=archgame
POSTGRES_USER=archgame
POSTGRES_PASSWORD=یک-رمز-قوی-و-طولانی
DATABASE_URL=postgresql://archgame:یک-رمز-قوی-و-طولانی@db:5432/archgame?schema=public
WEB_PORT=8080
```
اگر رمز شامل کاراکترهای رزروشده URL مانند `@`, `/`, `:`, `#` یا فاصله است، آن را در DATABASE_URL به‌درستی URL-encode کنید. ساده‌ترین راه، انتخاب رمز تصادفی با حروف و اعداد و بدون این کاراکترهاست.

### اجرا
از ریشه پروژه:
```bash
docker compose up --build -d
docker compose ps
docker compose logs -f api
```
در مرورگر باز کنید:
- روی همان سیستم: http://localhost:8080
- API health: http://localhost:8080/api/health

برای توقف:
```bash
docker compose down
```
این دستور volume دیتابیس را حذف نمی‌کند. **از `docker compose down -v` استفاده نکنید** مگر آنکه عمداً بخواهید تمام داده‌های دیتابیس را پاک کنید.

### تست دستی پیشنهادی
1. پنل را باز کنید و یک دستگاه با نام `PC-01` بسازید.
2. نوع دستگاه و تعرفه ساعتی را وارد کنید.
3. روی «شروع بازی» بزنید؛ نام مشتری اختیاری است.
4. یک قلم جانبی مانند نوشیدنی با مبلغ و تعداد ثبت کنید.
5. تایمر و مبلغ لحظه‌ای را بررسی کنید.
6. «پایان جلسه و تسویه» را بزنید و نتیجه را در دیتابیس بررسی کنید.
7. کانتینرها را متوقف و دوباره روشن کنید؛ دستگاه‌ها و سوابق باید باقی مانده باشند.

### اجرای تست‌های کد
برای تست‌های CI، Node.js 22 لازم است:
```bash
cd backend
npm install
npx prisma generate
npm run test:pricing
cd ../frontend
npm install
npm run build
```
تست تعرفه مرزهای ثانیه/دقیقه و گردکردن مبلغ را پوشش می‌دهد؛ build فرانت‌اند نیز TypeScript و Vite را بررسی می‌کند.

---

## بخش دوم: نصب روی کامپیوتر سرور گیم‌نت (Windows 11 Pro)

پیشنهاد می‌شود یک کامپیوتر همیشه‌روشن داخل گیم‌نت را سرور قرار دهید. سایر سیستم‌ها فقط با مرورگر به IP داخلی آن متصل می‌شوند و نیازی به نصب ArchGame روی تک‌تک کلاینت‌ها نیست.

### ۱. آماده‌سازی Windows
1. Windows 11 Pro را به‌روزرسانی کنید.
2. برای کامپیوتر سرور یک IP ثابت در شبکه داخلی تنظیم کنید؛ بهتر است DHCP Reservation در مودم/روتر انجام شود. نمونه آدرس: `192.168.1.10`.
3. از حساب ویندوزی با دسترسی Administrator استفاده کنید.
4. Docker Desktop را از وب‌سایت رسمی Docker نصب کنید و در نصب، گزینه استفاده از WSL 2 backend را فعال نگه دارید.
5. در صورت درخواست نصب/فعال‌سازی WSL 2 و راه‌اندازی مجدد ویندوز را انجام دهید.
6. Docker Desktop را اجرا کنید و منتظر بمانید وضعیت آن Running شود.

### ۲. دریافت پروژه
Git for Windows را نصب کنید؛ سپس PowerShell را باز کنید:
```powershell
git clone --branch main https://github.com/archclb/ArchGame.git
cd ArchGame
```
اگر هنوز تغییرات جدید در main ادغام نشده‌اند و قصد تست شاخه توسعه را دارید، به‌جای دستور اول از `--branch develop` استفاده کنید.

### ۳. ساخت فایل تنظیمات
```powershell
Copy-Item .env.example .env
notepad .env
```
مقادیر نمونه را با رمز قوی خودتان تنظیم کنید:
```dotenv
POSTGRES_DB=archgame
POSTGRES_USER=archgame
POSTGRES_PASSWORD=یک-رمز-قوی-و-طولانی
DATABASE_URL=postgresql://archgame:یک-رمز-قوی-و-طولانی@db:5432/archgame?schema=public
WEB_PORT=8080
```
در فایل واقعی، رمز نمونه را جایگزین کنید. فایل `.env` را در اختیار دیگران قرار ندهید و در Git commit نکنید.

### ۴. راه‌اندازی سرویس
در PowerShell و ریشه پوشه پروژه:
```powershell
docker compose up --build -d
docker compose ps
docker compose logs -f api
```
اولین اجرا ممکن است به‌دلیل دریافت imageها و نصب وابستگی‌ها چند دقیقه طول بکشد. وقتی سرویس‌ها Running شدند، روی سرور آدرس زیر را باز کنید:
`http://localhost:8080`

### ۵. اجازه دسترسی کلاینت‌های گیم‌نت
1. IP داخلی سرور را با دستور `ipconfig` پیدا کنید (IPv4 کارت شبکه LAN).
2. Windows Defender Firewall with Advanced Security را باز کنید.
3. یک Inbound Rule از نوع Port بسازید.
4. TCP و پورت محلی `8080` را انتخاب کنید.
5. فقط Allow the connection را برای پروفایل **Private** فعال کنید؛ برای Public فعال نکنید.
6. در Scope، در صورت امکان فقط subnet شبکه گیم‌نت را مجاز کنید.
7. از یک کلاینت داخل همان LAN مرورگر را باز کنید و بروید به:
   `http://192.168.1.10:8080`
   به‌جای IP نمونه، IPv4 واقعی سرور را وارد کنید.

اگر صفحه باز نشد، ابتدا مطمئن شوید کلاینت و سرور در یک شبکه هستند، Docker Desktop روشن است و `docker compose ps` سرویس web را در حال اجرا نشان می‌دهد. سپس Rule فایروال و پورت 8080 را بررسی کنید.

### ۶. شروع خودکار و نگهداری
- Docker Desktop را طوری تنظیم کنید که با ورود ویندوز اجرا شود.
- سرویس‌ها در Compose دارای `restart: unless-stopped` هستند و پس از بالا آمدن Docker دوباره اجرا می‌شوند.
- برای به‌روزرسانی نسخه:
  ```powershell
  git pull
  docker compose up --build -d
  ```
- برای مشاهده خطاها:
  ```powershell
  docker compose logs --tail 200 api
  docker compose logs --tail 200 web
  ```

### ۷. پشتیبان‌گیری و بازیابی دیتابیس
پشتیبان‌گیری روزانه را روی دیسک جداگانه یا فضای امن شبکه انجام دهید. نمونه در PowerShell:
```powershell
New-Item -ItemType Directory -Force .\backups
docker compose exec -T db pg_dump -U archgame -d archgame -Fc > .\backups\archgame.dump
```
بازیابی (این عملیات داده‌های فعلی دیتابیس را جایگزین می‌کند؛ قبلش نسخه پشتیبان بگیرید):
```powershell
Get-Content .\backups\archgame.dump -Encoding Byte | docker compose exec -T db pg_restore -U archgame -d archgame --clean --if-exists
```
نام کاربری و دیتابیس را مطابق `.env` خودتان تنظیم کنید. بازیابی را ابتدا روی نسخه آزمایشی تمرین کنید.

---

## امنیت و محدودیت‌های فعلی
- این نسخه برای شبکه خصوصی و قابل‌اعتماد گیم‌نت طراحی شده است؛ پورت را روی اینترنت عمومی باز نکنید و Port Forwarding انجام ندهید.
- احراز هویت اپراتورها و سطح دسترسی کاربران هنوز اضافه نشده است؛ تا زمان اضافه‌شدن آن، دسترسی LAN را فقط به دستگاه‌های مورداعتماد محدود کنید.
- رمز دیتابیس را قوی انتخاب کنید، از پوشه بکاپ محافظت کنید و فایل `.env` را منتشر نکنید.
- برای دسترسی از راه دور، VPN امن شبکه را به‌کار ببرید؛ پورت برنامه را مستقیماً در اینترنت منتشر نکنید.
