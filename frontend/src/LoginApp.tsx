import { useEffect, useState } from 'react';
import { Dashboard } from './App';
import './styles.css';

type AuthStatus = 'checking' | 'authenticated' | 'unauthenticated' | 'error';

export default function LoginApp() {
  const [token, setToken] = useState(localStorage.getItem('archgame_token') || '');
  const [authStatus, setAuthStatus] = useState<AuthStatus>(token ? 'checking' : 'unauthenticated');
  const [authAttempt, setAuthAttempt] = useState(0);
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [mustChange, setMustChange] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) {
      setAuthStatus('unauthenticated');
      setMustChange(false);
      return;
    }
    let active = true;
    setAuthStatus('checking');
    setError('');
    fetch('/api/auth/me', { headers: { Authorization: 'Bearer ' + token } })
      .then(async response => {
        if (response.status === 401) {
          const data = await response.json().catch(() => null);
          throw Object.assign(new Error(data?.message || 'نشست ورود معتبر نیست. دوباره وارد شوید.'), { expired: true });
        }
        if (!response.ok) throw new Error('بررسی ورود ناموفق بود. لطفاً دوباره تلاش کنید.');
        return response.json();
      })
      .then(data => {
        if (!active) return;
        setMustChange(!!data.mustChangePassword);
        setAuthStatus('authenticated');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        if (cause instanceof Error && 'expired' in cause) {
          localStorage.removeItem('archgame_token');
          setToken('');
          setMustChange(false);
          setAuthStatus('unauthenticated');
          setError('نشست قبلی معتبر نیست؛ لطفاً دوباره وارد شوید.');
          return;
        }
        setAuthStatus('error');
        setError(cause instanceof Error ? cause.message : 'ارتباط با سرور برقرار نشد.');
      });
    return () => { active = false; };
  }, [token, authAttempt]);

  const login = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'ورود ناموفق بود.');
      localStorage.setItem('archgame_token', data.token);
      setMustChange(!!data.user.mustChangePassword);
      setToken(data.token);
      setAuthStatus('checking');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'خطا در ورود.');
    } finally {
      setBusy(false);
    }
  };

  const change = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'تغییر رمز انجام نشد.');
      if (data.token) {
        localStorage.setItem('archgame_token', data.token);
        setToken(data.token);
        setAuthStatus('checking');
      }
      setMustChange(false);
      setCurrent('');
      setNext('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'خطا در تغییر رمز.');
    } finally {
      setBusy(false);
    }
  };

  const logout = () => {
    localStorage.removeItem('archgame_token');
    setToken('');
    setPassword('');
    setCurrent('');
    setNext('');
    setMustChange(false);
    setError('');
    setAuthStatus('unauthenticated');
  };

  if (authStatus === 'checking') {
    return <main dir="rtl" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#101827', color: '#fff', fontFamily: 'inherit' }}>
      <p>در حال بررسی ورود به ArchGame...</p>
    </main>;
  }

  if (authStatus === 'error') {
    return <main dir="rtl" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#101827', padding: 20, fontFamily: 'inherit' }}>
      <section style={{ width: 'min(390px,100%)', background: '#fff', color: '#18212f', padding: 28, borderRadius: 18 }}>
        <h2>بررسی ورود انجام نشد</h2>
        <p style={{ color: '#b91c1c' }}>{error}</p>
        <button onClick={() => setAuthAttempt(value => value + 1)} style={{ width: '100%', padding: 13 }}>تلاش دوباره</button>
        <button onClick={logout} style={{ width: '100%', padding: 10, marginTop: 8 }}>بازگشت به صفحه ورود</button>
      </section>
    </main>;
  }

  if (authStatus === 'authenticated' && !mustChange) {
    return <>
      <div style={{ position: 'fixed', zIndex: 50, top: 12, left: 12, display: 'flex', gap: 8 }}>
        <button onClick={logout}>خروج</button>
        <button onClick={() => setMustChange(true)}>تغییر رمز</button>
      </div>
      <Dashboard />
    </>;
  }

  const field = { width: '100%', padding: 13, margin: '8px 0', border: '1px solid #bbb', borderRadius: 9, boxSizing: 'border-box' as const };
  return <main dir="rtl" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#101827', padding: 20, fontFamily: 'inherit' }}>
    <form onSubmit={token ? change : login} style={{ width: 'min(390px,100%)', background: '#fff', color: '#18212f', padding: 28, borderRadius: 18, boxShadow: '0 20px 70px #0005' }}>
      <h2 style={{ marginTop: 0 }}>{token ? 'تغییر رمز عبور' : 'ورود به ArchGame'}</h2>
      {!token ? <>
        <label>نام کاربری<input required value={username} onChange={event => setUsername(event.target.value)} style={field} autoComplete="username" /></label>
        <label>رمز عبور<input required type="password" value={password} onChange={event => setPassword(event.target.value)} style={field} autoComplete="current-password" /></label>
      </> : <>
        <p>برای امنیت، رمز عبور اولیه را تغییر دهید. حداقل ۱۰ کاراکتر.</p>
        <label>رمز فعلی<input required type="password" value={current} onChange={event => setCurrent(event.target.value)} style={field} autoComplete="current-password" /></label>
        <label>رمز جدید<input required minLength={10} type="password" value={next} onChange={event => setNext(event.target.value)} style={field} autoComplete="new-password" /></label>
      </>}
      {error && <p style={{ color: '#b91c1c' }}>{error}</p>}
      <button disabled={busy} style={{ width: '100%', padding: 13, border: 0, borderRadius: 9, background: '#2563eb', color: 'white', fontWeight: 700 }}>
        {busy ? 'لطفاً صبر کنید' : token ? 'ذخیره رمز جدید' : 'ورود'}
      </button>
      {token && <button type="button" onClick={logout} style={{ width: '100%', padding: 10, marginTop: 8 }}>بازگشت به ورود</button>}
      {!token && <small style={{ display: 'block', marginTop: 14, color: '#667085' }}>ورود اولیه: admin / admin12345 — در اولین ورود رمز را عوض کنید.</small>}
    </form>
  </main>;
}
