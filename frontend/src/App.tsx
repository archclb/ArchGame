import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, CircleDollarSign, Clock3, Gamepad2, Monitor, Plus, RefreshCw, Wifi, X, Play, Square, AlertCircle, Coffee } from 'lucide-react';

type Session = {
  id: string; customerName: string | null; startedAt: string; hourlyRateSnapshot: number;
  status: 'ACTIVE' | 'FINISHED'; addonsAmount: number; addons?: SessionAddon[];
};
type SessionAddon = { id: string; name: string; unitPrice: number; quantity: number };
type Device = {
  id: string; name: string; type: string; hourlyRate: number;
  status: 'AVAILABLE' | 'IN_USE' | 'DISABLED'; sessions: Session[];
};
type Quote = { durationSeconds: number; billableMinutes: number; usageAmount: number; totalAmount: number };
type HistorySession = Session & { endedAt: string | null; durationSeconds: number | null; usageAmount: number | null; totalAmount: number | null; device: { id: string; name: string; type: string } };
const money = (value: number) => new Intl.NumberFormat('fa-IR').format(value);
const duration = (seconds: number) => {
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  return [h, m, s].map(v => String(v).padStart(2, '0')).join(':');
};
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch('/api' + path, {
    ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.message || 'ارتباط با سرور ناموفق بود.');
  return data as T;
}

export default function App() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [starting, setStarting] = useState<Device | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [addonFor, setAddonFor] = useState<Session | null>(null);
  const [addonName, setAddonName] = useState('');
  const [addonPrice, setAddonPrice] = useState('');
  const [addonQuantity, setAddonQuantity] = useState('1');
  const [name, setName] = useState('');
  const [type, setType] = useState('کامپیوتر');
  const [rate, setRate] = useState('120000');
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [now, setNow] = useState(Date.now());
  const [history, setHistory] = useState<HistorySession[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);

  const load = useCallback(async () => {
    try { setDevices(await api<Device[]>('/devices')); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'خطا در دریافت اطلاعات'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); const poll = window.setInterval(load, 10000); return () => window.clearInterval(poll); }, [load]);
  useEffect(() => { const tick = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(tick); }, []);

  const activeSessions = useMemo(() => devices.flatMap(d => d.sessions || []), [devices]);
  useEffect(() => {
    let cancelled = false;
    Promise.all(activeSessions.map(async s => {
      try { return [s.id, await api<Quote>(`/sessions/${s.id}/quote`)] as const; } catch { return null; }
    })).then(results => {
      if (!cancelled) {
        const next: Record<string, Quote> = {};
        for (const item of results) if (item) next[item[0]] = item[1];
        setQuotes(old => ({ ...old, ...next }));
      }
    });
    return () => { cancelled = true; };
  }, [activeSessions]);

  const loadHistory = async (search = historySearch) => {
    try { setHistory(await api<HistorySession[]>(`/sessions${search.trim() ? `?search=${encodeURIComponent(search.trim())}` : ''}`)); }
    catch (e) { setError(e instanceof Error ? e.message : 'دریافت تاریخچه ناموفق بود.'); }
  };
  const editDevice = async (device: Device) => {
    const nextName = window.prompt('نام دستگاه', device.name); if (nextName === null) return;
    const nextType = window.prompt('نوع دستگاه', device.type); if (nextType === null) return;
    const nextRate = window.prompt('تعرفه ساعتی', String(device.hourlyRate)); if (nextRate === null) return;
    setBusy(device.id); setError('');
    try { await api(`/devices/${device.id}`, { method: 'PATCH', body: JSON.stringify({ name: nextName, type: nextType, hourlyRate: Number(nextRate) }) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'ویرایش دستگاه ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const toggleDevice = async (device: Device) => {
    const status = device.status === 'DISABLED' ? 'AVAILABLE' : 'DISABLED';
    if (!window.confirm(status === 'DISABLED' ? 'این دستگاه غیرفعال شود؟' : 'این دستگاه دوباره فعال شود؟')) return;
    setBusy(device.id); setError('');
    try { await api(`/devices/${device.id}`, { method: 'PATCH', body: JSON.stringify({ status }) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'تغییر وضعیت دستگاه ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const editAddon = async (session: Session, item: SessionAddon) => {
    const name = window.prompt('شرح قلم', item.name); if (name === null) return;
    const unitPrice = window.prompt('قیمت هر واحد', String(item.unitPrice)); if (unitPrice === null) return;
    const quantity = window.prompt('تعداد', String(item.quantity)); if (quantity === null) return;
    setBusy(session.id); setError('');
    try { await api(`/sessions/${session.id}/addons/${item.id}`, { method: 'PATCH', body: JSON.stringify({ name, unitPrice: Number(unitPrice), quantity: Number(quantity) }) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'ویرایش قلم ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const removeAddon = async (session: Session, item: SessionAddon) => {
    if (!window.confirm(`قلم «${item.name}» حذف شود؟`)) return;
    setBusy(session.id); setError('');
    try { await api(`/sessions/${session.id}/addons/${item.id}`, { method: 'DELETE' }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'حذف قلم ناموفق بود.'); }
    finally { setBusy(null); }
  };

  const createDevice = async (event: FormEvent) => {
    event.preventDefault(); setBusy('create'); setError('');
    try {
      await api<Device>('/devices', { method: 'POST', body: JSON.stringify({ name, type, hourlyRate: Number(rate) }) });
      setName(''); setRate('120000'); setShowAdd(false); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'ثبت دستگاه انجام نشد.'); }
    finally { setBusy(null); }
  };
  const start = async (event: FormEvent) => {
    event.preventDefault(); if (!starting) return;
    setBusy(starting.id); setError('');
    try {
      await api<Session>(`/devices/${starting.id}/sessions`, { method: 'POST', body: JSON.stringify({ customerName }) });
      setStarting(null); setCustomerName(''); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'شروع جلسه ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const addAddon = async (event: FormEvent) => {
    event.preventDefault(); if (!addonFor) return;
    setBusy(addonFor.id); setError('');
    try {
      await api<Session>(`/sessions/${addonFor.id}/addons`, {
        method: 'POST',
        body: JSON.stringify({ name: addonName, unitPrice: Number(addonPrice), quantity: Number(addonQuantity) }),
      });
      setAddonFor(null); setAddonName(''); setAddonPrice(''); setAddonQuantity('1'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'ثبت قلم ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const finish = async (session: Session) => {
    if (!window.confirm('جلسه پایان یابد و مبلغ نهایی ثبت شود؟')) return;
    setBusy(session.id); setError('');
    try { await api<Session>(`/sessions/${session.id}/finish`, { method: 'POST' }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'پایان جلسه ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const activeCount = activeSessions.length;
  const totalRate = devices.reduce((sum, d) => sum + d.hourlyRate, 0);

  return <main className="shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-icon"><Gamepad2 /></span><div><b>ArchGame</b><small>مدیریت گیم‌نت</small></div></div>
      <div className="nav-label">منوی اصلی</div>
      <a className="nav-item active"><Activity size={18}/> داشبورد</a>
      <a className="nav-item" href="#devices"><Monitor size={18}/> دستگاه‌ها</a>
      <a className="nav-item"><CircleDollarSign size={18}/> تعرفه‌ها</a>
      <div className="sidebar-bottom"><span className="online-dot"/> شبکه داخلی فعال</div>
    </aside>
    <section className="content">
      <header className="topbar"><div><div className="eyebrow">پنل مدیریت</div><h1>داشبورد</h1></div><div className="top-actions"><span className="top-status"><Wifi size={16}/> اتصال به API</span><button className="icon-button" onClick={() => void load()} title="به‌روزرسانی"><RefreshCw size={17}/></button></div></header>
      <section className="welcome"><div><span className="eyebrow">ARCHGAME CONTROL CENTER</span><h2>مدیریت گیم‌نت، ساده و یکپارچه</h2><p>وضعیت دستگاه‌ها و نشست‌های فعال را از یک نقطه کنترل کنید.</p></div><div className="welcome-mark"><Gamepad2 size={76}/></div></section>
      {error && <div className="error-banner"><AlertCircle size={17}/>{error}<button onClick={() => setError('')}><X size={15}/></button></div>}
      <div className="section-heading"><div><h3>نمای کلی</h3><p>خلاصه وضعیت مجموعه</p></div><button className="primary" onClick={() => setShowAdd(true)}><Plus size={17}/> افزودن دستگاه</button></div>
      <div className="stats">
        <article className="stat-card"><div className="stat-icon purple"><Monitor/></div><span>کل دستگاه‌ها</span><strong>{money(devices.length)}</strong><small>دستگاه ثبت‌شده در سیستم</small></article>
        <article className="stat-card"><div className="stat-icon green"><Activity/></div><span>جلسات فعال</span><strong>{money(activeCount)}</strong><small>در حال استفاده</small></article>
        <article className="stat-card"><div className="stat-icon orange"><CircleDollarSign/></div><span>مجموع تعرفه ساعتی</span><strong>{money(totalRate)}</strong><small>مجموع نرخ دستگاه‌ها · واحد پول</small></article>
      </div>
      <section className="devices-panel" id="devices">
        <div className="panel-title"><div><h3>دستگاه‌ها</h3><p>وضعیت زنده و کنترل نشست‌ها</p></div><span className="count-pill">{money(devices.length)} دستگاه</span></div>
        {loading ? <div className="empty"><RefreshCw className="spin" size={25}/><p>در حال دریافت اطلاعات...</p></div> :
          devices.length === 0 ? <div className="empty"><div className="empty-icon"><Monitor size={30}/></div><b>هنوز دستگاهی تعریف نشده</b><p>برای شروع، اولین دستگاه را اضافه و تعرفه ساعتی آن را مشخص کنید.</p><button className="primary" onClick={() => setShowAdd(true)}><Plus size={16}/> افزودن اولین دستگاه</button></div> :
          <div className="device-grid">{devices.map(device => {
            const session = device.sessions?.[0];
            const elapsed = session ? Math.max(0, Math.floor((now - new Date(session.startedAt).getTime()) / 1000)) : 0;
            const quote = session ? quotes[session.id] : undefined;
            return <article className={`device-card ${session ? 'in-use' : ''}`} key={device.id}>
              <div className="device-head"><div className="device-symbol"><Monitor size={22}/></div><span className={`status-pill ${session ? 'busy' : device.status === 'DISABLED' ? 'busy' : 'free'}`}>{session ? 'در حال استفاده' : device.status === 'DISABLED' ? 'غیرفعال' : 'آزاد'}</span></div>
              <h4>{device.name}</h4><div className="device-type">{device.type}</div><div className="device-tools"><button onClick={() => void editDevice(device)} disabled={busy === device.id}>ویرایش</button><button onClick={() => void toggleDevice(device)} disabled={!!session || busy === device.id}>{device.status === 'DISABLED' ? 'فعال‌سازی' : 'غیرفعال‌سازی'}</button></div>
              <div className="device-meta"><span>تعرفه ساعتی</span><b>{money(device.hourlyRate)} <small>واحد</small></b></div>
              {session ? <div className="session-box">
                <div className="session-row"><span>مشتری</span><b>{session.customerName || 'ثبت نشده'}</b></div>
                <div className="timer"><Clock3 size={15}/>{duration(elapsed)}</div>
                {(session.addons || []).length > 0 && <div className="addon-list">{session.addons!.map(item => <div className="session-row" key={item.id}><span>{item.name} × {money(item.quantity)}</span><b>{money(item.unitPrice * item.quantity)}</b><span className="inline-actions"><button onClick={() => void editAddon(session, item)}>ویرایش</button><button onClick={() => void removeAddon(session, item)}>حذف</button></span></div>)}</div>}
                <button className="addon-button full" onClick={() => { setAddonFor(session); setAddonName(''); setAddonPrice(''); setAddonQuantity('1'); }}><Coffee size={15}/> افزودن قلم جانبی</button>
                <div className="session-row"><span>هزینه تا این لحظه</span><b className="amount">{money(quote?.totalAmount ?? 0)} واحد</b></div>
                <button className="danger full" disabled={busy === session.id} onClick={() => void finish(session)}><Square size={15}/>{busy === session.id ? 'در حال ثبت...' : 'پایان جلسه و تسویه'}</button>
              </div> : <button className="start-button full" disabled={device.status !== 'AVAILABLE'} onClick={() => setStarting(device)}><Play size={15}/> شروع بازی</button>}
            </article>;
          })}</div>}
      </section>
      <section className="devices-panel history-panel"><div className="panel-title"><div><h3>تاریخچه جلسات و فاکتورها</h3><p>آخرین ۲۰۰ جلسه · جستجو بر اساس مشتری یا دستگاه</p></div><button className="primary" onClick={() => { setHistoryOpen(v => !v); if (!historyOpen) void loadHistory(); }}>{historyOpen ? 'بستن تاریخچه' : 'نمایش تاریخچه'}</button></div>{historyOpen && <><div className="history-search"><input value={historySearch} onChange={e => setHistorySearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void loadHistory(); }} placeholder="نام مشتری یا دستگاه..."/><button className="primary" onClick={() => void loadHistory()}>جستجو</button></div><div className="history-table-wrap"><table className="history-table"><thead><tr><th>دستگاه</th><th>مشتری</th><th>شروع</th><th>پایان</th><th>مبلغ نهایی</th><th>وضعیت</th></tr></thead><tbody>{history.map(row => <tr key={row.id}><td>{row.device.name}</td><td>{row.customerName || '—'}</td><td>{new Date(row.startedAt).toLocaleString('fa-IR')}</td><td>{row.endedAt ? new Date(row.endedAt).toLocaleString('fa-IR') : 'در حال اجرا'}</td><td>{row.totalAmount == null ? '—' : money(row.totalAmount)}</td><td>{row.status === 'ACTIVE' ? 'فعال' : row.status === 'FINISHED' ? 'تسویه‌شده' : 'لغوشده'}</td></tr>)}</tbody></table>{history.length === 0 && <p className="history-empty">موردی پیدا نشد.</p>}</div></>}</section>
      <footer><span>ArchGame · نسخه توسعه</span><span>به‌روزرسانی خودکار هر ۱۰ ثانیه</span></footer>
    </section>
    {showAdd && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setShowAdd(false); }}><form className="modal" onSubmit={createDevice}>
      <div className="modal-head"><div><h3>افزودن دستگاه</h3><p>مشخصات و تعرفه دستگاه را وارد کنید.</p></div><button type="button" className="icon-button" onClick={() => setShowAdd(false)}><X size={18}/></button></div>
      <label>نام دستگاه<input required autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="مثلاً PC-01"/></label>
      <label>نوع دستگاه<select value={type} onChange={e => setType(e.target.value)}><option>کامپیوتر</option><option>پلی‌استیشن ۵</option><option>پلی‌استیشن ۴</option><option>ایکس‌باکس</option><option>سایر</option></select></label>
      <label>تعرفه ساعتی (واحد پول)<input required type="number" min="1" step="1" value={rate} onChange={e => setRate(e.target.value)}/></label>
      <button className="primary full" disabled={busy === 'create'}>{busy === 'create' ? 'در حال ثبت...' : 'ثبت دستگاه'}</button>
    </form></div>}
    {addonFor && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setAddonFor(null); }}><form className="modal" onSubmit={addAddon}>
      <div className="modal-head"><div><h3>افزودن قلم جانبی</h3><p>برای {addonFor.customerName || 'مشتری'} · مبلغ به فاکتور جلسه اضافه می‌شود.</p></div><button type="button" className="icon-button" onClick={() => setAddonFor(null)}><X size={18}/></button></div>
      <label>شرح قلم<input required autoFocus value={addonName} onChange={e => setAddonName(e.target.value)} placeholder="مثلاً نوشیدنی، خوراکی، دسته اضافه"/></label>
      <label>مبلغ هر واحد<input required type="number" min="1" step="1" value={addonPrice} onChange={e => setAddonPrice(e.target.value)} placeholder="مبلغ به واحد پول سیستم"/></label>
      <label>تعداد<input required type="number" min="1" max="1000" step="1" value={addonQuantity} onChange={e => setAddonQuantity(e.target.value)}/></label>
      <button className="primary full" disabled={busy === addonFor.id}>{busy === addonFor.id ? 'در حال ثبت...' : 'ثبت در صورتحساب'}</button>
    </form></div>}
    {starting && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setStarting(null); }}><form className="modal" onSubmit={start}>
      <div className="modal-head"><div><h3>شروع جلسه</h3><p>{starting.name} · {money(starting.hourlyRate)} واحد در ساعت</p></div><button type="button" className="icon-button" onClick={() => setStarting(null)}><X size={18}/></button></div>
      <label>نام مشتری <span className="optional">(اختیاری)</span><input autoFocus value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="نام مشتری"/></label>
      <button className="start-button full" disabled={busy === starting.id}><Play size={15}/>{busy === starting.id ? 'در حال شروع...' : 'شروع تایمر'}</button>
    </form></div>}
  </main>;
}
