import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, CircleDollarSign, Clock3, Gamepad2, Monitor, Plus, RefreshCw, Wifi, X, Play, Square, AlertCircle, Coffee, Tags, Package, Pencil, Power, Database, Download, Upload, ShieldCheck, AlertTriangle } from 'lucide-react';

type Category = { id: string; name: string; sortOrder: number; active: boolean; _count?: { devices: number } };
type CatalogItem = { id: string; name: string; price: number; stock: number; category: string; sortOrder: number; active: boolean };
type ItemCategory = { id: string; name: string; sortOrder: number; active: boolean };
type DailySales = { date: string; count: number; totalAmount: number; sales: { id: string; itemName: string; unitPrice: number; quantity: number; totalAmount: number; createdAt: string }[]; sessions: { id: string; totalAmount: number | null; endedAt: string | null; device: { name: string } }[] };
type SessionAddon = { id: string; addonId?: string | null; name: string; unitPrice: number; quantity: number };
type Session = { id: string; customerName: string | null; startedAt: string; hourlyRateSnapshot: number; status: 'ACTIVE' | 'FINISHED'; addonsAmount: number; addons?: SessionAddon[] };
type Device = { id: string; name: string; type: string; categoryId: string | null; category?: Category | null; hourlyRate: number; status: 'AVAILABLE' | 'IN_USE' | 'DISABLED'; sessions: Session[] };
type Quote = { durationSeconds: number; billableMinutes: number; usageAmount: number; totalAmount: number };
type HistorySession = Session & { endedAt: string | null; durationSeconds: number | null; usageAmount: number | null; totalAmount: number | null; device: { id: string; name: string; type: string } };
type BackupInfo = { name: string; size: number; createdAt: string; kind: 'manual' | 'automatic' | 'safety' };
type BackupStatus = { configured: boolean; automaticEnabled: boolean; retentionDays: number; backups: BackupInfo[] };
const money = (value: number) => new Intl.NumberFormat('fa-IR').format(value);
const duration = (seconds: number) => [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60].map(v => String(v).padStart(2, '0')).join(':');
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch('/api' + path, { ...init, headers: { 'Content-Type': 'application/json', ...(localStorage.getItem('archgame_token') ? { Authorization: 'Bearer ' + localStorage.getItem('archgame_token') } : {}), ...(init?.headers || {}) } });
  const data = await response.json().catch(() => null);
  if (response.status === 401) { localStorage.removeItem('archgame_token'); window.location.reload(); }
  if (!response.ok) throw new Error(data?.message || 'ارتباط با سرور ناموفق بود.');
  return data as T;
}

export function Dashboard() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [itemCategories, setItemCategories] = useState<ItemCategory[]>([]);
  const [itemStock, setItemStock] = useState('0');
  const [saleItemId, setSaleItemId] = useState('');
  const [saleQuantity, setSaleQuantity] = useState('1');
  const [dailySales, setDailySales] = useState<DailySales | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotalPages, setHistoryTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [starting, setStarting] = useState<Device | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [addonFor, setAddonFor] = useState<Session | null>(null);
  const [selectedAddonId, setSelectedAddonId] = useState('');
  const [addonQuantity, setAddonQuantity] = useState('1');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [rate, setRate] = useState('120000');
  const [categoryName, setCategoryName] = useState('');
  const [categoryOrder, setCategoryOrder] = useState('0');
  const [itemName, setItemName] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemCategory, setItemCategory] = useState('');
  const [itemOrder, setItemOrder] = useState('0');
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [now, setNow] = useState(Date.now());
  const [history, setHistory] = useState<HistorySession[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [deviceSearch, setDeviceSearch] = useState('');
  const [backupKey, setBackupKey] = useState('');
  const [backupStatus, setBackupStatus] = useState<BackupStatus | null>(null);
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [d, c, a, ic] = await Promise.all([
        api<Device[]>('/devices'), api<Category[]>('/device-categories'), api<CatalogItem[]>('/addons'), api<ItemCategory[]>('/addon-categories'),
      ]);
      setDevices(d); setCategories(c); setCatalog(a); setItemCategories(ic); setError('');
      if (!categoryId && c.find(x => x.active)) setCategoryId(c.find(x => x.active)!.id);
    } catch (e) { setError(e instanceof Error ? e.message : 'خطا در دریافت اطلاعات'); }
    finally { setLoading(false); }
  }, [categoryId]);
  useEffect(() => { void load(); const poll = window.setInterval(load, 10000); return () => window.clearInterval(poll); }, [load]);
  useEffect(() => { const tick = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(tick); }, []);

  const activeSessions = useMemo(() => devices.flatMap(d => d.sessions || []), [devices]);
  useEffect(() => {
    let cancelled = false;
    Promise.all(activeSessions.map(async s => {
      try { return [s.id, await api<Quote>(`/sessions/${s.id}/quote`)] as const; } catch { return null; }
    })).then(results => {
      if (!cancelled) { const next: Record<string, Quote> = {}; for (const item of results) if (item) next[item[0]] = item[1]; setQuotes(old => ({ ...old, ...next })); }
    });
    return () => { cancelled = true; };
  }, [activeSessions]);

  const loadHistory = async (search = historySearch, page = historyPage) => {
    try { const result = await api<{items: HistorySession[]; totalPages: number}>(`/sessions?search=${encodeURIComponent(search.trim())}&page=${page}&pageSize=20`); setHistory(result.items); setHistoryTotalPages(result.totalPages); setHistoryPage(page); }
    catch (e) { setError(e instanceof Error ? e.message : 'دریافت تاریخچه ناموفق بود.'); }
  };
  const createDevice = async (event: FormEvent) => {
    event.preventDefault(); setBusy('create'); setError('');
    try {
      await api('/devices', { method: 'POST', body: JSON.stringify({ name, categoryId, type: categories.find(c => c.id === categoryId)?.name || 'سایر', hourlyRate: Number(rate) }) });
      setName(''); setRate('120000'); setShowAdd(false); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'ثبت دستگاه انجام نشد.'); }
    finally { setBusy(null); }
  };
  const start = async (event: FormEvent) => {
    event.preventDefault(); if (!starting) return;
    setBusy(starting.id); setError('');
    try { await api(`/devices/${starting.id}/sessions`, { method: 'POST', body: JSON.stringify({ customerName }) }); setStarting(null); setCustomerName(''); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'شروع جلسه ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const addAddon = async (event: FormEvent) => {
    event.preventDefault(); if (!addonFor || !selectedAddonId) return;
    setBusy(addonFor.id); setError('');
    try {
      await api(`/sessions/${addonFor.id}/addons`, { method: 'POST', body: JSON.stringify({ addonId: selectedAddonId, quantity: Number(addonQuantity) }) });
      setAddonFor(null); setSelectedAddonId(''); setAddonQuantity('1'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'ثبت آیتم ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const finish = async (session: Session) => {
    if (!window.confirm('جلسه پایان یابد و مبلغ نهایی ثبت شود؟')) return;
    setBusy(session.id); setError('');
    const discountInput = window.prompt('درصد تخفیف فقط روی هزینه استفاده دستگاه (۰ تا ۱۰۰)', '0');
    if (discountInput === null) return;
    const discountPercent = Number(discountInput);
    if (!Number.isInteger(discountPercent) || discountPercent < 0 || discountPercent > 100) { setError('درصد تخفیف باید بین صفر تا ۱۰۰ باشد.'); return; }
    try { await api(`/sessions/${session.id}/finish`, { method: 'POST', body: JSON.stringify({ discountPercent }) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'پایان جلسه ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const updateDevice = async (device: Device, patch: Record<string, unknown>) => {
    setBusy(device.id); setError('');
    try { await api(`/devices/${device.id}`, { method: 'PATCH', body: JSON.stringify(patch) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'ویرایش دستگاه ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const editDevice = async (device: Device) => {
    const nextName = window.prompt('نام دستگاه', device.name); if (nextName === null) return;
    const nextRate = window.prompt('تعرفه ساعتی', String(device.hourlyRate)); if (nextRate === null) return;
    await updateDevice(device, { name: nextName, hourlyRate: Number(nextRate) });
  };
  const toggleDevice = async (device: Device) => {
    const status = device.status === 'DISABLED' ? 'AVAILABLE' : 'DISABLED';
    if (!window.confirm(status === 'DISABLED' ? 'این دستگاه غیرفعال شود؟' : 'این دستگاه دوباره فعال شود؟')) return;
    await updateDevice(device, { status });
  };
  const editAddonLine = async (session: Session, item: SessionAddon) => {
    const name = window.prompt('نام آیتم', item.name); if (name === null) return;
    const unitPrice = window.prompt('قیمت واحد (تومان)', String(item.unitPrice)); if (unitPrice === null) return;
    const quantity = window.prompt('تعداد', String(item.quantity)); if (quantity === null) return;
    setBusy(session.id);
    try { await api(`/sessions/${session.id}/addons/${item.id}`, { method: 'PATCH', body: JSON.stringify({ name, unitPrice: Number(unitPrice), quantity: Number(quantity) }) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'ویرایش قلم ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const removeAddonLine = async (session: Session, item: SessionAddon) => {
    if (!window.confirm(`آیتم «${item.name}» حذف شود؟`)) return;
    setBusy(session.id);
    try { await api(`/sessions/${session.id}/addons/${item.id}`, { method: 'DELETE' }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'حذف قلم ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const createCategory = async (event: FormEvent) => {
    event.preventDefault(); setBusy('category');
    try { await api('/device-categories', { method: 'POST', body: JSON.stringify({ name: categoryName, sortOrder: Number(categoryOrder) }) }); setCategoryName(''); setCategoryOrder('0'); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'ثبت دسته‌بندی ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const editCategory = async (category: Category) => {
    const name = window.prompt('نام دسته‌بندی', category.name); if (name === null) return;
    const sortOrder = window.prompt('ترتیب نمایش (عدد کمتر = بالاتر)', String(category.sortOrder)); if (sortOrder === null) return;
    setBusy(category.id);
    try { await api(`/device-categories/${category.id}`, { method: 'PATCH', body: JSON.stringify({ name, sortOrder: Number(sortOrder) }) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'ویرایش دسته‌بندی ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const toggleCategory = async (category: Category) => {
    if (category.active && devices.some(d => d.categoryId === category.id && d.status !== 'DISABLED')) {
      setError('برای غیرفعال کردن این دسته، ابتدا دستگاه‌های آن را غیرفعال یا به دسته دیگری منتقل کنید.'); return;
    }
    setBusy(category.id);
    try { await api(`/device-categories/${category.id}`, { method: 'PATCH', body: JSON.stringify({ active: !category.active }) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'تغییر وضعیت دسته ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const createItemCategory = async () => {
    const name = window.prompt('نام دسته جدید ابزار / آیتم'); if (!name?.trim()) return;
    setBusy('item-category');
    try { await api('/addon-categories', { method: 'POST', body: JSON.stringify({ name: name.trim() }) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'ثبت دسته ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const createStandaloneSale = async (event: FormEvent) => {
    event.preventDefault(); if (!saleItemId) return;
    setBusy('sale');
    try { await api('/sales', { method: 'POST', body: JSON.stringify({ addonId: saleItemId, quantity: Number(saleQuantity) }) }); setSaleItemId(''); setSaleQuantity('1'); await load(); await loadDailySales(); }
    catch (e) { setError(e instanceof Error ? e.message : 'ثبت فروش ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const loadDailySales = async () => {
    try { setDailySales(await api<DailySales>('/sales/daily')); }
    catch (e) { setError(e instanceof Error ? e.message : 'گزارش فروش دریافت نشد.'); }
  };

  const createCatalogItem = async (event: FormEvent) => {
    event.preventDefault(); setBusy('catalog');
    try { await api('/addons', { method: 'POST', body: JSON.stringify({ name: itemName, price: Number(itemPrice), category: itemCategory, sortOrder: Number(itemOrder), stock: Number(itemStock) }) }); setItemName(''); setItemPrice(''); setItemStock('0'); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'ثبت آیتم ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const editCatalogItem = async (item: CatalogItem) => {
    const name = window.prompt('نام آیتم', item.name); if (name === null) return;
    const price = window.prompt('قیمت فعلی', String(item.price)); if (price === null) return;
    const category = window.prompt('دسته آیتم', item.category); if (category === null) return;
    const stock = window.prompt('موجودی فعلی', String(item.stock)); if (stock === null) return;
    setBusy(item.id);
    try { await api(`/addons/${item.id}`, { method: 'PATCH', body: JSON.stringify({ name, price: Number(price), category, stock: Number(stock) }) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'ویرایش آیتم ناموفق بود.'); }
    finally { setBusy(null); }
  };
  const toggleCatalogItem = async (item: CatalogItem) => {
    setBusy(item.id);
    try { await api(`/addons/${item.id}`, { method: 'PATCH', body: JSON.stringify({ active: !item.active }) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'تغییر وضعیت آیتم ناموفق بود.'); }
    finally { setBusy(null); }
  };

  const loadBackupStatus = async () => {
    if (!backupKey.trim()) { setError('ابتدا کلید دسترسی بکاپ را وارد کنید.'); return; }
    setBackupBusy(true); setError('');
    try {
      const response = await fetch('/api/backup/status', { headers: { 'X-Backup-Key': backupKey } });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message || 'دریافت وضعیت بکاپ ناموفق بود.');
      setBackupStatus(data as BackupStatus);
    } catch (e) { setError(e instanceof Error ? e.message : 'دریافت وضعیت بکاپ ناموفق بود.'); }
    finally { setBackupBusy(false); }
  };

  const downloadBackup = async () => {
    if (!backupKey.trim()) { setError('ابتدا کلید دسترسی بکاپ را وارد کنید.'); return; }
    setBackupBusy(true); setError('');
    try {
      const response = await fetch('/api/backup/download', { headers: { 'X-Backup-Key': backupKey } });
      if (!response.ok) { const data = await response.json().catch(() => null); throw new Error(data?.message || 'ساخت بکاپ ناموفق بود.'); }
      const blob = await response.blob();
      const disposition = response.headers.get('Content-Disposition') || '';
      const filename = disposition.match(/filename="([^"]+)"/)?.[1] || ('archgame-backup-' + new Date().toISOString().slice(0, 10) + '.dump');
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; document.body.appendChild(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      await loadBackupStatus();
    } catch (e) { setError(e instanceof Error ? e.message : 'ساخت بکاپ ناموفق بود.'); }
    finally { setBackupBusy(false); }
  };

  const restoreBackup = async (event: FormEvent) => {
    event.preventDefault();
    if (!backupKey.trim()) { setError('ابتدا کلید دسترسی بکاپ را وارد کنید.'); return; }
    if (!backupFile) { setError('فایل بکاپ را انتخاب کنید.'); return; }
    if (!window.confirm('هشدار: اطلاعات فعلی دیتابیس با محتوای فایل بکاپ جایگزین می‌شود. قبل از بازیابی یک بکاپ ایمنی خودکار گرفته خواهد شد. ادامه می‌دهید؟')) return;
    setBackupBusy(true); setError('');
    try {
      const form = new FormData(); form.append('file', backupFile);
      const response = await fetch('/api/backup/restore', { method: 'POST', headers: { 'X-Backup-Key': backupKey }, body: form });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message || 'بازیابی بکاپ ناموفق بود.');
      setBackupFile(null);
      window.alert(data.message + ' فایل ایمنی: ' + data.safetyBackup);
      await load(); await loadBackupStatus();
    } catch (e) { setError(e instanceof Error ? e.message : 'بازیابی بکاپ ناموفق بود.'); }
    finally { setBackupBusy(false); }
  };
  const activeCount = activeSessions.length;
  const totalRate = devices.filter(d => d.status !== 'DISABLED').reduce((sum, d) => sum + d.hourlyRate, 0);
  const filteredDevices = devices.filter(d => `${d.name} ${d.category?.name || d.type}`.toLowerCase().includes(deviceSearch.toLowerCase()));
  const groupedDevices = categories.filter(c => c.active || filteredDevices.some(d => d.categoryId === c.id)).map(c => ({ category: c, devices: filteredDevices.filter(d => d.categoryId === c.id) })).filter(g => g.devices.length);
  const uncategorized = filteredDevices.filter(d => !d.categoryId || !categories.some(c => c.id === d.categoryId));
  const activeCatalog = catalog.filter(item => item.active && item.stock > 0);
  const selectedCatalogItem = activeCatalog.find(item => item.id === selectedAddonId);

  return <main className="shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-icon"><Gamepad2 /></span><div><b>ArchGame</b><small>مدیریت گیم‌نت</small></div></div>
      <div className="nav-label">منوی اصلی</div>
      <a className="nav-item active" href="#"><Activity size={18}/> داشبورد</a>
      <a className="nav-item" href="#devices"><Monitor size={18}/> دستگاه‌ها</a>
      <a className="nav-item" href="#tools"><Package size={18}/> افزودن ابزار</a>
      <a className="nav-item" href="#sales"><CircleDollarSign size={18}/> فروش و گزارش روزانه</a>
      <a className="nav-item" href="#backup"><Database size={18}/> پشتیبان‌گیری</a>
      <div className="sidebar-bottom"><span className="online-dot"/> شبکه داخلی فعال</div>
    </aside>
    <section className="content">
      <header className="topbar"><div><div className="eyebrow">پنل مدیریت</div><h1>داشبورد</h1></div><div className="top-actions"><span className="top-status"><Wifi size={16}/> اتصال به API</span><button className="icon-button" onClick={() => void load()} title="به‌روزرسانی"><RefreshCw size={17}/></button></div></header>
      <section className="welcome"><div><span className="eyebrow">ARCHGAME CONTROL CENTER</span><h2>مدیریت گیم‌نت، ساده و یکپارچه</h2><p>دستگاه‌ها، دسته‌ها و آیتم‌های جانبی را از یک پنل کنترل کنید.</p></div><div className="welcome-mark"><Gamepad2 size={76}/></div></section>
      {error && <div className="error-banner"><AlertCircle size={17}/>{error}<button onClick={() => setError('')}><X size={15}/></button></div>}
      <div className="section-heading"><div><h3>نمای کلی</h3><p>خلاصه وضعیت مجموعه</p></div><button className="primary" onClick={() => setShowAdd(true)} disabled={!categories.some(c => c.active)}><Plus size={17}/> افزودن دستگاه</button></div>
      <div className="stats">
        <article className="stat-card"><div className="stat-icon purple"><Monitor/></div><span>کل دستگاه‌ها</span><strong>{money(devices.length)}</strong><small>دستگاه ثبت‌شده</small></article>
        <article className="stat-card"><div className="stat-icon green"><Activity/></div><span>جلسات فعال</span><strong>{money(activeCount)}</strong><small>در حال استفاده</small></article>
        <article className="stat-card"><div className="stat-icon orange"><CircleDollarSign/></div><span>مجموع تعرفه ساعتی</span><strong>{money(totalRate)}</strong><small>دستگاه‌های فعال · واحد پول</small></article>
      </div>

      <section className="devices-panel" id="devices">
        <div className="panel-title"><div><h3>دستگاه‌ها</h3><p>دسته‌بندی‌شده و مرتب بر اساس ترتیب تعریف‌شده</p></div><span className="count-pill">{money(devices.length)} دستگاه</span></div>
        <input className="panel-search" value={deviceSearch} onChange={e => setDeviceSearch(e.target.value)} placeholder="جستجوی نام دستگاه یا دسته..." />
        {loading ? <div className="empty"><RefreshCw className="spin" size={25}/><p>در حال دریافت اطلاعات...</p></div> :
          filteredDevices.length === 0 ? <div className="empty"><div className="empty-icon"><Monitor size={30}/></div><b>دستگاهی پیدا نشد</b><p>دسته بسازید و دستگاه‌ها را به آن اختصاص دهید.</p></div> :
          <>{groupedDevices.map(({ category, devices: group }) => <section className="device-group" key={category.id}><div className="device-group-title"><h4>{category.name}</h4><span>{money(group.length)} دستگاه</span></div><div className="device-grid">{group.map(device => renderDevice(device))}</div></section>)}
          {uncategorized.length > 0 && <section className="device-group"><div className="device-group-title"><h4>دسته‌بندی نشده</h4></div><div className="device-grid">{uncategorized.map(device => renderDevice(device))}</div></section>}</>}
      </section>

      <section className="devices-panel" id="categories">
        <div className="panel-title"><div><h3><Tags size={17}/> دسته‌بندی دستگاه‌ها</h3><p>گروه‌بندی دستگاه‌های مجموعه</p></div><span className="count-pill">{money(categories.length)} دسته</span></div>
        <button className="primary" onClick={() => void createItemCategory()} disabled={busy === 'item-category'}><Plus size={15}/> افزودن دسته ابزار</button><div className="management-list">{itemCategories.map(category => <div className="management-row" key={category.id}><div><b>{category.name}</b><small>دسته ابزار</small></div><span className="catalog-active">فعال</span></div>)}</div><form className="catalog-create-form" onSubmit={createCategory}><input required value={categoryName} onChange={e => setCategoryName(e.target.value)} placeholder="نام دسته جدید"/><input type="number" value={categoryOrder} onChange={e => setCategoryOrder(e.target.value)} placeholder="ترتیب" aria-label="ترتیب"/><button className="primary" disabled={busy === 'category'}><Plus size={15}/> افزودن دسته</button></form>
        <div className="management-list">{categories.map(category => <div className="management-row" key={category.id}><div><b>{category.name}</b><small>{money(devices.filter(d => d.categoryId === category.id).length)} دستگاه · ترتیب {category.sortOrder}</small></div><span className={category.active ? 'catalog-active' : 'catalog-inactive'}>{category.active ? 'فعال' : 'غیرفعال'}</span><button onClick={() => void editCategory(category)}><Pencil size={14}/> ویرایش</button><button onClick={() => void toggleCategory(category)} disabled={busy === category.id}><Power size={14}/>{category.active ? 'غیرفعال' : 'فعال‌سازی'}</button></div>)}</div>
      </section>

      <section className="devices-panel" id="tools"><div className="panel-title"><div><h3><Package size={17}/> افزودن ابزار و دسته‌بندی ابزارها</h3><p>ابتدا دسته‌هایی مثل PS5، PS4، نوشیدنی و کیک را بساز؛ سپس ابزار را با موجودی اولیه ثبت کن.</p></div><span className="count-pill">{money(itemCategories.length)} دسته</span></div><button className="primary" onClick={() => void createItemCategory()} disabled={busy === 'item-category'}><Plus size={15}/> افزودن دسته ابزار</button><div className="management-list">{itemCategories.map(category => <div className="management-row" key={category.id}><div><b>{category.name}</b><small>دسته ابزار</small></div><span className="catalog-active">فعال</span></div>)}</div></section>

      <section className="devices-panel" id="catalog">
        <div className="panel-title"><div><h3><Package size={17}/> ابزارها و موجودی</h3><p>قیمت و موجودی هر ابزار را ثبت کن؛ دسته از فهرست دسته‌های ابزار انتخاب می‌شود.</p></div><span className="count-pill">{money(activeCatalog.length)} آیتم فعال</span></div>
        <form className="catalog-create-form" onSubmit={createCatalogItem}><input required value={itemName} onChange={e => setItemName(e.target.value)} placeholder="نام آیتم؛ مثلاً آب معدنی"/><input required type="number" min="1" value={itemPrice} onChange={e => setItemPrice(e.target.value)} placeholder="قیمت"/><select required value={itemCategory} onChange={e => setItemCategory(e.target.value)}><option value="">انتخاب دسته</option>{itemCategories.map(category => <option key={category.id} value={category.name}>{category.name}</option>)}</select><input required type="number" min="0" value={itemStock} onChange={e => setItemStock(e.target.value)} placeholder="موجودی اولیه"/><input type="number" value={itemOrder} onChange={e => setItemOrder(e.target.value)} placeholder="ترتیب"/><button className="primary" disabled={busy === 'catalog'}><Plus size={15}/> ثبت آیتم</button></form>
        <div className="management-list">{catalog.map(item => <div className="management-row" key={item.id}><div><b>{item.name}</b><small>{item.category} · {money(item.price)} تومان · موجودی {money(item.stock)} · ترتیب {item.sortOrder}</small></div><span className={item.active ? 'catalog-active' : 'catalog-inactive'}>{item.active ? 'فعال' : 'غیرفعال'}</span><button onClick={() => void editCatalogItem(item)}><Pencil size={14}/> ویرایش</button><button onClick={() => void toggleCatalogItem(item)} disabled={busy === item.id}><Power size={14}/>{item.active ? 'غیرفعال' : 'فعال‌سازی'}</button></div>)}</div>
      </section>

      <section className="devices-panel" id="sales"><div className="panel-title"><div><h3>فروش مستقل و گزارش روزانه</h3><p>فروش آیتم بدون اتصال به جلسه؛ گزارش بر اساس ساعت تهران</p></div><button className="primary" onClick={() => void loadDailySales()}>به‌روزرسانی گزارش</button></div><form className="catalog-create-form" onSubmit={createStandaloneSale}><select required value={saleItemId} onChange={e => setSaleItemId(e.target.value)}><option value="">انتخاب آیتم</option>{activeCatalog.map(item => <option key={item.id} value={item.id}>{item.category} · {item.name} · موجودی {item.stock} · {money(item.price)} تومان</option>)}</select><input required type="number" min="1" max="1000" value={saleQuantity} onChange={e => setSaleQuantity(e.target.value)} placeholder="تعداد"/><button className="primary" disabled={!saleItemId || busy === 'sale'}><Plus size={15}/> ثبت فروش نقدی</button></form>{dailySales && <><div className="stats"><article className="stat-card"><span>تاریخ تهران</span><strong>{dailySales.date}</strong></article><article className="stat-card"><span>تعداد ردیف فروش</span><strong>{money(dailySales.count)}</strong></article><article className="stat-card"><span>جمع فروش</span><strong>{money(dailySales.totalAmount)} تومان</strong></article></div><div className="management-list">{dailySales.sales.map(sale => <div className="management-row" key={sale.id}><div><b>{sale.itemName}</b><small>{money(sale.quantity)} × {money(sale.unitPrice)} تومان · {new Date(sale.createdAt).toLocaleTimeString('fa-IR', { timeZone: 'Asia/Tehran' })}</small></div><b>{money(sale.totalAmount)} تومان</b></div>)}{dailySales.sessions.map(session => <div className="management-row" key={session.id}><div><b>فاکتور جلسه · {session.device.name}</b><small>{session.endedAt ? new Date(session.endedAt).toLocaleTimeString('fa-IR', { timeZone: 'Asia/Tehran' }) : ''}</small></div><b>{money(session.totalAmount || 0)} تومان</b></div>)}</div></>}</section>

      <section className="devices-panel backup-panel" id="backup">
        <div className="panel-title"><div><h3><Database size={18}/> پشتیبان‌گیری و بازیابی</h3><p>انتقال امن اطلاعات ArchGame بین سیستم‌ها و نگهداری نسخه‌های پشتیبان</p></div><span className="count-pill">PostgreSQL</span></div>
        <div className="backup-warning"><ShieldCheck size={18}/><span>بازیابی، اطلاعات دیتابیس فعلی را جایگزین می‌کند. قبل از آن برنامه به‌صورت خودکار یک بکاپ ایمنی می‌سازد و بازیابی در یک تراکنش انجام می‌شود.</span></div>
        <div className="backup-key-row"><label>کلید دسترسی بکاپ<input type="password" autoComplete="off" value={backupKey} onChange={e => setBackupKey(e.target.value)} placeholder="مقدار BACKUP_ACCESS_KEY از فایل .env"/></label><button className="primary" onClick={() => void loadBackupStatus()} disabled={backupBusy}><RefreshCw size={15}/> بررسی وضعیت</button></div>
        <div className="backup-actions">
          <article className="backup-action-card"><div className="backup-action-icon"><Download size={21}/></div><div><b>ساخت و دانلود بکاپ</b><p>یک فایل کامل از دیتابیس فعلی ایجاد و روی همین سیستم دانلود می‌شود.</p></div><button className="primary" onClick={() => void downloadBackup()} disabled={backupBusy || !backupKey.trim()}>{backupBusy ? "در حال انجام..." : "ایجاد بکاپ"}</button></article>
          <form className="backup-action-card" onSubmit={restoreBackup}><div className="backup-action-icon"><Upload size={21}/></div><div className="backup-upload-fields"><b>بازیابی از فایل بکاپ</b><p>فایل رمزنگاری‌شده ArchGame با پسوند .agbackup را انتخاب کنید.</p><input type="file" accept=".agbackup,application/octet-stream" onChange={e => setBackupFile(e.target.files?.[0] || null)}/>{backupFile && <small>{backupFile.name} · {(backupFile.size / 1024 / 1024).toFixed(2)} MB</small>}</div><button className="danger" type="submit" disabled={backupBusy || !backupFile || !backupKey.trim()}>{backupBusy ? "در حال بازیابی..." : "بررسی و بازیابی"}</button></form>
        </div>
        {backupStatus && <div className="backup-status"><div className="panel-title"><div><h4>وضعیت نسخه‌های پشتیبان</h4><p>بکاپ خودکار: {backupStatus.automaticEnabled ? "فعال · هر روز ساعت ۲ بامداد" : "غیرفعال"} · نگهداری: {backupStatus.retentionDays} روز</p></div><span className="catalog-active">{backupStatus.backups.length} فایل</span></div>
          {backupStatus.backups.length ? <div className="management-list">{backupStatus.backups.map(item => <div className="management-row" key={item.name}><div><b>{item.kind === "safety" ? "بکاپ ایمنی قبل از بازیابی" : item.kind === "automatic" ? "بکاپ خودکار" : "بکاپ دستی"}</b><small>{item.name} · {(item.size / 1024 / 1024).toFixed(2)} MB · {new Date(item.createdAt).toLocaleString("fa-IR")}</small></div><span className="catalog-active">موجود</span></div>)}</div> : <p className="history-empty">هنوز فایلی در پوشه بکاپ ثبت نشده است.</p>}
        </div>}
        <p className="backup-footnote"><AlertTriangle size={14}/> کلید BACKUP_ACCESS_KEY هم دسترسی و هم رمزگشایی فایل را کنترل می‌کند؛ همان کلید باید روی سیستم مقصد نیز تنظیم شود. فایل بکاپ را در مکانی جدا از کامپیوتر سرور نیز نگه دارید؛ بکاپ روی همان دیسک به‌تنهایی در برابر خرابی دیسک کافی نیست.</p>
      </section>
      <section className="devices-panel history-panel"><div className="panel-title"><div><h3>تاریخچه جلسات و فاکتورها</h3><p>صفحه‌بندی ۲۰ موردی · جستجو بر اساس مشتری یا دستگاه</p></div><button className="primary" onClick={() => { setHistoryOpen(v => !v); if (!historyOpen) void loadHistory(); }}>{historyOpen ? 'بستن تاریخچه' : 'نمایش تاریخچه'}</button></div>{historyOpen && <><div className="history-search"><input value={historySearch} onChange={e => setHistorySearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void loadHistory(); }} placeholder="نام مشتری یا دستگاه..."/><button className="primary" onClick={() => void loadHistory()}>جستجو</button></div><div className="history-table-wrap"><table className="history-table"><thead><tr><th>دستگاه</th><th>مشتری</th><th>شروع</th><th>پایان</th><th>مبلغ نهایی</th><th>وضعیت</th></tr></thead><tbody>{history.map(row => <tr key={row.id}><td>{row.device.name}</td><td>{row.customerName || '—'}</td><td>{new Date(row.startedAt).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' })}</td><td>{row.endedAt ? new Date(row.endedAt).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' }) : 'در حال اجرا'}</td><td>{row.totalAmount == null ? '—' : money(row.totalAmount)}</td><td>{row.status === 'ACTIVE' ? 'فعال' : row.status === 'FINISHED' ? 'تسویه‌شده' : 'لغوشده'}</td></tr>)}</tbody></table>{history.length === 0 && <p className="history-empty">موردی پیدا نشد.</p>}</div><div className="history-search"><button className="primary" disabled={historyPage <= 1} onClick={() => void loadHistory(historySearch, historyPage - 1)}>صفحه قبل</button><span>صفحه {money(historyPage)} از {money(historyTotalPages)}</span><button className="primary" disabled={historyPage >= historyTotalPages} onClick={() => void loadHistory(historySearch, historyPage + 1)}>صفحه بعد</button></div></>}</section>
      <footer><span>ArchGame · مدیریت گیم‌نت و پشتیبان‌گیری</span><span>به‌روزرسانی خودکار هر ۱۰ ثانیه</span></footer>
    </section>

    {showAdd && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setShowAdd(false); }}><form className="modal" onSubmit={createDevice}><div className="modal-head"><div><h3>افزودن دستگاه</h3><p>دستگاه را در دسته مناسب قرار بده.</p></div><button type="button" className="icon-button" onClick={() => setShowAdd(false)}><X size={18}/></button></div><label>نام دستگاه<input required autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="مثلاً PC-01"/></label><label>دسته دستگاه<select required value={categoryId} onChange={e => setCategoryId(e.target.value)}><option value="">انتخاب دسته</option>{categories.filter(c => c.active).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>تعرفه ساعتی<input required type="number" min="1" step="1" value={rate} onChange={e => setRate(e.target.value)}/></label><button className="primary full" disabled={busy === 'create' || !categoryId}>{busy === 'create' ? 'در حال ثبت...' : 'ثبت دستگاه'}</button></form></div>}
    {addonFor && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setAddonFor(null); }}><form className="modal" onSubmit={addAddon}><div className="modal-head"><div><h3>ثبت آیتم در فاکتور</h3><p>برای {addonFor.customerName || 'مشتری'} · قیمت از منوی آیتم‌ها برداشته می‌شود.</p></div><button type="button" className="icon-button" onClick={() => setAddonFor(null)}><X size={18}/></button></div><label>انتخاب آیتم<select required value={selectedAddonId} onChange={e => setSelectedAddonId(e.target.value)}><option value="">انتخاب کن...</option>{activeCatalog.map(item => <option key={item.id} value={item.id}>{item.category} · {item.name} — {money(item.price)}</option>)}</select></label>{selectedCatalogItem && <div className="selected-item-price">قیمت واحد: <b>{money(selectedCatalogItem.price)}</b> · جمع: <b>{money(selectedCatalogItem.price * Number(addonQuantity || 0))}</b></div>}<label>تعداد<input required type="number" min="1" max="1000" step="1" value={addonQuantity} onChange={e => setAddonQuantity(e.target.value)}/></label>{activeCatalog.length === 0 && <p className="history-empty">ابتدا از بخش منوی آیتم‌های جانبی، آیتم ثبت کن.</p>}<button className="primary full" disabled={busy === addonFor.id || !selectedAddonId}>{busy === addonFor.id ? 'در حال ثبت...' : 'افزودن به فاکتور'}</button></form></div>}
    {starting && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setStarting(null); }}><form className="modal" onSubmit={start}><div className="modal-head"><div><h3>شروع جلسه</h3><p>{starting.name} · {money(starting.hourlyRate)} واحد در ساعت</p></div><button type="button" className="icon-button" onClick={() => setStarting(null)}><X size={18}/></button></div><label>نام مشتری <span className="optional">(اختیاری)</span><input autoFocus value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="نام مشتری"/></label><button className="start-button full" disabled={busy === starting.id}><Play size={15}/>{busy === starting.id ? 'در حال شروع...' : 'شروع تایمر'}</button></form></div>}
  </main>;

  function renderDevice(device: Device) {
    const session = device.sessions?.[0];
    const elapsed = session ? Math.max(0, Math.floor((now - new Date(session.startedAt).getTime()) / 1000)) : 0;
    const quote = session ? quotes[session.id] : undefined;
    return <article className={`device-card ${session ? 'in-use' : ''}`} key={device.id}>
      <div className="device-head"><div className="device-symbol"><Monitor size={22}/></div><span className={`status-pill ${session ? 'busy' : device.status === 'DISABLED' ? 'busy' : 'free'}`}>{session ? 'در حال استفاده' : device.status === 'DISABLED' ? 'غیرفعال' : 'آزاد'}</span></div>
      <h4>{device.name}</h4><div className="device-type">{device.category?.name || device.type}</div>
      <div className="device-tools"><button onClick={() => void editDevice(device)} disabled={busy === device.id}>ویرایش</button><select aria-label="تغییر دسته دستگاه" value={device.categoryId || ''} onChange={e => void updateDevice(device, { categoryId: e.target.value })}><option value="">بدون دسته</option>{categories.filter(c => c.active).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select><button onClick={() => void toggleDevice(device)} disabled={!!session || busy === device.id}>{device.status === 'DISABLED' ? 'فعال‌سازی' : 'غیرفعال‌سازی'}</button></div>
      <div className="device-meta"><span>تعرفه ساعتی</span><b>{money(device.hourlyRate)} <small>واحد</small></b></div>
      {session ? <div className="session-box"><div className="session-row"><span>مشتری</span><b>{session.customerName || 'ثبت نشده'}</b></div><div className="timer"><Clock3 size={15}/>{duration(elapsed)}</div>
        {(session.addons || []).length > 0 && <div className="addon-list">{session.addons!.map(item => <div className="session-row" key={item.id}><span>{item.name} × {money(item.quantity)}</span><b>{money(item.unitPrice * item.quantity)}</b><span className="inline-actions"><button onClick={() => void editAddonLine(session, item)}>ویرایش</button><button onClick={() => void removeAddonLine(session, item)}>حذف</button></span></div>)}</div>}
        <button className="addon-button full" onClick={() => { setAddonFor(session); setSelectedAddonId(''); setAddonQuantity('1'); }} disabled={!activeCatalog.length}><Coffee size={15}/> افزودن آیتم از منو</button><div className="session-row"><span>هزینه تا این لحظه</span><b className="amount">{money(quote?.totalAmount ?? 0)} واحد</b></div><button className="danger full" disabled={busy === session.id} onClick={() => void finish(session)}><Square size={15}/>{busy === session.id ? 'در حال ثبت...' : 'پایان جلسه و تسویه'}</button>
      </div> : <button className="start-button full" disabled={device.status !== 'AVAILABLE'} onClick={() => setStarting(device)}><Play size={15}/> شروع بازی</button>}
    </article>;
  }
}
