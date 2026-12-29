import { useEffect, useState } from 'react';
import { Activity, CircleDollarSign, Gamepad2, Monitor, Plus, Settings2, Wifi } from 'lucide-react';

type Health = { status: string; service: string; timestamp: string };

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  return (
    <main className="shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-icon"><Gamepad2 /></span><div><b>ArchGame</b><small>مدیریت گیم‌نت</small></div></div>
        <div className="nav-label">منوی اصلی</div>
        <a className="nav-item active"><Activity size={18} /> داشبورد</a>
        <a className="nav-item"><Monitor size={18} /> دستگاه‌ها</a>
        <a className="nav-item"><CircleDollarSign size={18} /> تعرفه‌ها و آیتم‌ها</a>
        <a className="nav-item"><Settings2 size={18} /> تنظیمات</a>
        <div className="sidebar-bottom"><span className="online-dot" /> شبکه داخلی فعال</div>
      </aside>

      <section className="content">
        <header className="topbar"><div><div className="eyebrow">پنل مدیریت</div><h1>داشبورد</h1></div><div className="top-status"><Wifi size={16} /> {health ? 'ارتباط با سرور برقرار است' : 'در انتظار اتصال سرور'}</div></header>
        <section className="welcome"><div><span className="eyebrow">ARCHGAME CONTROL CENTER</span><h2>مدیریت گیم‌نت، ساده و یکپارچه</h2><p>وضعیت دستگاه‌ها و نشست‌های فعال را از یک نقطه کنترل کنید.</p></div><div className="welcome-mark"><Gamepad2 size={76} /></div></section>
        <div className="section-heading"><div><h3>نمای کلی</h3><p>خلاصه وضعیت مجموعه</p></div><button className="primary" disabled><Plus size={17} /> افزودن دستگاه</button></div>
        <div className="stats">
          <article className="stat-card"><div className="stat-icon purple"><Monitor /></div><span>کل دستگاه‌ها</span><strong>—</strong><small>پس از اتصال دیتابیس نمایش داده می‌شود</small></article>
          <article className="stat-card"><div className="stat-icon green"><Activity /></div><span>جلسات فعال</span><strong>—</strong><small>هنوز داده‌ای ثبت نشده است</small></article>
          <article className="stat-card"><div className="stat-icon orange"><CircleDollarSign /></div><span>درآمد امروز</span><strong>—</strong><small>پس از پیاده‌سازی گزارش‌ها</small></article>
        </div>
        <section className="devices-panel"><div className="panel-title"><div><h3>دستگاه‌ها</h3><p>نمای زنده وضعیت سیستم‌ها</p></div><span className="coming">در حال آماده‌سازی</span></div><div className="empty"><div className="empty-icon"><Monitor size={30} /></div><b>هنوز دستگاهی تعریف نشده</b><p>در مرحله بعد، امکان افزودن دستگاه، تعیین نوع و تعرفه و شروع تایمر را پیاده‌سازی می‌کنیم.</p></div></section>
        <footer><span>ArchGame · نسخه توسعه</span><span>{health ? 'API متصل' : 'API قطع یا در حال راه‌اندازی'}</span></footer>
      </section>
    </main>
  );
}
