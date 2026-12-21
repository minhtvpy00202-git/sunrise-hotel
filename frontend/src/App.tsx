import WarehouseCatalog from './WarehouseCatalog'
import Reception from './Reception'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import './App.css'
import RoomCatalog from './RoomCatalog'
import Accounts from './Accounts'

async function mutate(url: string, body?: BodyInit, contentType?: string) {
  const response = await fetch('/api/v1/session/csrf')
  if (!response.ok) throw new Error('Không thể lấy phiên bảo mật.')
  const csrf = await response.json()
  return fetch(url, { method: 'POST', headers: { [csrf.headerName]: csrf.token, ...(contentType ? { 'Content-Type': contentType } : {}) }, body })
}

export default function App() {
  const [username, setUsername] = useState<string | null>(null)
  const [warehouse, setWarehouse] = useState(false)
  const [owner, setOwner] = useState(false)
  const [view, setView] = useState('reception')
  const [internal, setInternal] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    fetch('/api/v1/session').then(async response => {
      if (response.ok) { const session = await response.json(); setWarehouse(session.authorities.some((role: { authority: string }) => ['ROLE_OWNER', 'ROLE_WAREHOUSE_KEEPER'].includes(role.authority))); setUsername(session.username); setOwner(session.authorities.some((role: { authority: string }) => role.authority === 'ROLE_OWNER')); setInternal(true) }
    }).catch(() => setMessage('Chưa kết nối được backend.'))
  }, [])
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage('')
    const data = new FormData(event.currentTarget)
    try {
      const response = await mutate('/api/v1/session/login', new URLSearchParams({ username: String(data.get('username')), password: String(data.get('password')) }))
      if (!response.ok) throw new Error('Đăng nhập thất bại. Kiểm tra tài khoản và mật khẩu.')
      const sessionResponse = await fetch('/api/v1/session')
      if (!sessionResponse.ok) throw new Error('Không thể tải quyền tài khoản.')
      const session = await sessionResponse.json()
      setOwner(session.authorities.some((role: { authority: string }) => role.authority === 'ROLE_OWNER'))
      setView('reception')
      setWarehouse(session.authorities.some((role: { authority: string }) => ['ROLE_OWNER', 'ROLE_WAREHOUSE_KEEPER'].includes(role.authority)))
      setUsername(session.username)
    } catch (error) { setMessage((error as Error).message) } finally { setBusy(false) }
  }
  async function logout() {
    try {
      const response = await mutate('/api/v1/session/logout')
      if (!response.ok) throw new Error('Chưa đăng xuất được.')
      setUsername(null); setMessage('')
    } catch (error) { setMessage((error as Error).message) }
  }
  return <main className={username ? "app-shell" : internal ? "login-shell" : "welcome-shell"}>
    <a className="skip-link" href="#content">Đến nội dung chính</a>
    <header><a className="brand" href="/" aria-label="Sunrise Hotel, trang chủ"><span className="brand-mark" aria-hidden="true">S</span><span>SUNRISE<small>HOTEL</small></span></a>{username ? <div className="account"><span>{username}</span><button className="secondary" onClick={logout}>Đăng xuất</button></div> : <span className="header-caption">Chào mừng đến với Sunrise Hotel</span>}</header>
    {username && <aside className="sidebar"><p>QUẢN LÝ KHÁCH SẠN</p>{warehouse && <a href="#content" onClick={() => setView('warehouse')} aria-current={view === 'warehouse' ? 'page' : undefined}>Danh mục kho bán hàng</a>}<a href="#content" onClick={() => setView('reception')} aria-current={view === 'reception' ? 'page' : undefined}>Sơ đồ lễ tân</a><a href="#content" onClick={() => setView('rooms')} aria-current={view === 'rooms' ? 'page' : undefined}>Danh mục phòng</a>{owner && <a href="#content" onClick={() => setView('accounts')} aria-current={view === 'accounts' ? 'page' : undefined}>Tài khoản</a>}<div className="sidebar-bottom">SUNRISE HOTEL<br /><span>Không gian quản lý</span></div></aside>}
    {!internal ? <section id="content" className="welcome-content"><p className="eyebrow">SUNRISE HOTEL</p><h1>Mỗi kỳ nghỉ,<br />một khởi đầu mới.</h1><div className="choices">
      <button onClick={() => setMessage('Chức năng đặt phòng đang được xây dựng.')}><strong>Đặt phòng</strong><span>Tìm phòng cho kỳ nghỉ của bạn</span></button>
      <button onClick={() => { setInternal(true); setMessage('') }}><strong>Quản lý khách sạn</strong><span>Không gian làm việc dành cho nhân viên</span></button>
    </div></section> : !username ? <section id="content" className="login-content"><div className="login-intro"><p className="eyebrow">SUNRISE HOTEL</p><p className="login-title">Chào một ngày<br />làm việc mới.</p></div><div className="login-card"><p className="eyebrow">KHÔNG GIAN NHÂN VIÊN</p><h1>Đăng nhập</h1><form onSubmit={login}>
      <label>Tài khoản<input name="username" autoComplete="username" required maxLength={100} /></label>
      <label>Mật khẩu<input name="password" type="password" autoComplete="current-password" required /></label>
      <button className="primary" disabled={busy}>{busy ? "Đang đăng nhập…" : "Đăng nhập"}</button><button className="text-button" type="button" onClick={() => { setInternal(false); setMessage('') }}>Về trang chủ</button>
    </form></div></section> : view === 'warehouse' ? <WarehouseCatalog /> : view === 'reception' ? <Reception /> : owner && view === 'accounts' ? <Accounts /> : <RoomCatalog />}
    {message && <p className="feedback" role="status">{message}</p>}<footer>Sunrise Hotel · Việt Nam</footer>
  </main>
}
