import { useEffect, useState } from 'react';
import { Dashboard } from './App';
import './styles.css';

export default function LoginApp() {
  const [token, setToken] = useState(localStorage.getItem('archgame_token') || '');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [mustChange, setMustChange] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!token) return;
    let active = true;
    fetch('/api/auth/me', { headers: { Authorization: 'Bearer ' + token } })
      .then(async r => {
        if (r.status === 401) throw new Error('نشست منقضی شده است');
        if (!r.ok) throw new Error('فعلاً ارتباط با سرور برقرار نشد.');
        return r.json();
      })
      .then(d => { if (active) setMustChange(!!d.mustChangePassword); })
      .catch((error) => {
        if (active && error instanceof Error && error.message === 'نشست منقضی شده است') {
          localStorage.removeItem('archgame_token');
          setToken('');
          setMustChange(false);
        }
      });
    return () => { active = false; };
  }, [token]);
  const login = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const r = await fetch('/api/auth/login', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({username,password}) });
      const d = await r.json(); if (!r.ok) throw new Error(d.message || 'ورود ناموفق بود');
      localStorage.setItem('archgame_token', d.token); setToken(d.token); setMustChange(!!d.user.mustChangePassword);
    } catch (x) { setError(x instanceof Error ? x.message : 'خطا'); } finally { setBusy(false); }
  };
  const change = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const r = await fetch('/api/auth/change-password', { method:'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer '+token}, body:JSON.stringify({currentPassword:current,newPassword:next}) });
      const d = await r.json(); if (!r.ok) throw new Error(d.message || 'تغییر رمز انجام نشد');
      if (d.token) { localStorage.setItem('archgame_token', d.token); setToken(d.token); } setMustChange(false); setCurrent(''); setNext('');
    } catch (x) { setError(x instanceof Error ? x.message : 'خطا'); } finally { setBusy(false); }
  };
  if (token && !mustChange) return <><div style={{position:'fixed',zIndex:50,top:12,left:12}}><button onClick={()=>{localStorage.removeItem('archgame_token');setToken('');setPassword('');}}>خروج</button><button onClick={()=>setMustChange(true)}>تغییر رمز</button></div><Dashboard /></>;
  const field={width:'100%',padding:13,margin:'8px 0',border:'1px solid #bbb',borderRadius:9,boxSizing:'border-box' as const};
  return <main dir="rtl" style={{minHeight:'100vh',display:'grid',placeItems:'center',background:'#101827',padding:20,fontFamily:'inherit'}}>
    <form onSubmit={token ? change : login} style={{width:'min(390px,100%)',background:'#fff',color:'#18212f',padding:28,borderRadius:18,boxShadow:'0 20px 70px #0005'}}>
      <h2 style={{marginTop:0}}>{token ? 'تغییر رمز عبور' : 'ورود به ArchGame'}</h2>
      {!token ? <><label>نام کاربری<input required value={username} onChange={e=>setUsername(e.target.value)} style={field} autoComplete="username"/></label><label>رمز عبور<input required type="password" value={password} onChange={e=>setPassword(e.target.value)} style={field} autoComplete="current-password"/></label></> : <><p>برای امنیت، رمز عبور اولیه را تغییر دهید. حداقل ۱۰ کاراکتر.</p><label>رمز فعلی<input required type="password" value={current} onChange={e=>setCurrent(e.target.value)} style={field}/></label><label>رمز جدید<input required minLength={10} type="password" value={next} onChange={e=>setNext(e.target.value)} style={field}/></label></>}
      {error && <p style={{color:'#b91c1c'}}>{error}</p>}
      <button disabled={busy} style={{width:'100%',padding:13,border:0,borderRadius:9,background:'#2563eb',color:'white',fontWeight:700}}>{busy?'لطفاً صبر کنید':token?'ذخیره رمز جدید':'ورود'}</button>
      {token && <button type="button" onClick={()=>{localStorage.removeItem('archgame_token');setToken('');setMustChange(false);}} style={{width:'100%',padding:10,marginTop:8}}>بازگشت به ورود</button>}
      {!token && <small style={{display:'block',marginTop:14,color:'#667085'}}>ورود اولیه: admin / admin12345 — در اولین ورود رمز را عوض کنید.</small>}
    </form>
  </main>;
}
