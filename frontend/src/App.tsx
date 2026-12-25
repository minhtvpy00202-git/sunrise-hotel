import RoomStock from './RoomStock'
import WarehouseCatalog from './WarehouseCatalog'
import Reception from './Reception'
import type { RoomState } from './Reception'
import CheckoutDesk from './CheckoutDesk'
import BookingDesk from './BookingDesk'
import BookingBoard from './BookingBoard'
import BookingSettings from './BookingSettings'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import './App.css'
import RoomCatalog from './RoomCatalog'
import Accounts from './Accounts'
import Customers from './Customers'
import RevenueReport from './RevenueReport'
import ProfileDialog, { Avatar } from './ProfileDialog'
import type { Profile } from './ProfileDialog'
import Modal from './Modal'
import { forgetSession, observeSessionLoss, rememberSession } from './sessionLoss'

type Session = { username: string; authorities: { authority: string }[]; displayName: string; avatarVersion: string; expiresAt?: number }

async function mutate(url: string, body?: BodyInit, contentType?: string) {
  const response = await fetch('/api/v1/session/csrf')
  if (!response.ok) throw new Error('Không thể lấy phiên bảo mật.')
  const csrf = await response.json()
  return fetch(url, { method: 'POST', headers: { [csrf.headerName]: csrf.token, ...(contentType ? { 'Content-Type': contentType } : {}) }, body })
}

export default function App() {
  const [receptionRooms, setReceptionRooms] = useState<RoomState[] | null>(null)
  const [customer, setCustomer] = useState(false)
  const [customerSignIn, setCustomerSignIn] = useState(false)
  const [username, setUsername] = useState<string | null>(null)
  const [displayName, setDisplayName] = useState('')
  const [avatarVersion, setAvatarVersion] = useState('')
  const [profileOpen, setProfileOpen] = useState(false)
  const [canViewRoomStock, setCanViewRoomStock] = useState(false)
  const [warehouse, setWarehouse] = useState(false)
  const [canManageRooms, setCanManageRooms] = useState(false)
  const [housekeepingOnly, setHousekeepingOnly] = useState(false)
  const [canCheckout, setCanCheckout] = useState(false)
  const [canViewRevenue, setCanViewRevenue] = useState(false)
  const [owner, setOwner] = useState(false)
  const [view, setView] = useState('reception')
  const [publicBooking, setPublicBooking] = useState(() => new URLSearchParams(window.location.search).has('dat-phong'))
  const [internal, setInternal] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [sessionLoss, setSessionLoss] = useState('')
  useEffect(() => observeSessionLoss(reason => setSessionLoss(current => current || reason)), [])
  function applySession(session: Session) {
    rememberSession(session.expiresAt)
    const roles = session.authorities.map(role => role.authority)
    setCustomer(roles.includes('ROLE_CUSTOMER'))
    setWarehouse(roles.includes('ROLE_OWNER') || roles.includes('ROLE_WAREHOUSE_KEEPER'))
    setOwner(roles.includes('ROLE_OWNER'))
    setCanViewRoomStock(roles.some(role => role === 'ROLE_OWNER' || role === 'ROLE_RECEPTIONIST'))
    setCanManageRooms(roles.includes('ROLE_OWNER') || roles.includes('ROLE_MANAGER'))
    setCanViewRevenue(roles.some(role => ['ROLE_OWNER', 'ROLE_RECEPTIONIST'].includes(role)))
    const receptionAccess = roles.some(role => ['ROLE_RECEPTIONIST', 'ROLE_MANAGER', 'ROLE_OWNER'].includes(role))
    setCanCheckout(receptionAccess)
    setHousekeepingOnly(!receptionAccess && roles.includes('ROLE_HOUSEKEEPING'))
    setView(receptionAccess || roles.includes('ROLE_HOUSEKEEPING') ? 'reception'
      : roles.includes('ROLE_WAREHOUSE_KEEPER') ? 'warehouse' : '')
    setUsername(session.username)
    setDisplayName(session.displayName)
    setAvatarVersion(session.avatarVersion)
  }
  useEffect(() => {
    const request = new AbortController()
    fetch('/api/v1/session', { cache: 'no-store', signal: request.signal }).then(async response => {
      if (!response.ok) return
      const session: Session = await response.json()
      if (request.signal.aborted) return
      applySession(session)
      setInternal(!new URLSearchParams(window.location.search).has('dat-phong'))
    }).catch(() => { if (!request.signal.aborted) setMessage('Chưa kết nối được backend.') })
    return () => request.abort()
  }, [])
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage('')
    const data = new FormData(event.currentTarget)
    try {
      const response = await mutate('/api/v1/session/login', new URLSearchParams({ username: String(data.get('username')), password: String(data.get('password')) }))
      if (!response.ok) throw new Error('Đăng nhập thất bại. Kiểm tra tài khoản và mật khẩu.')
      rememberSession()
      const sessionResponse = await fetch('/api/v1/session', { cache: 'no-store' })
      if (!sessionResponse.ok) throw new Error('Không thể tải quyền tài khoản.')
      const session: Session = await sessionResponse.json()
      applySession(session)
      if (customerSignIn && session.authorities.some(role => role.authority === 'ROLE_CUSTOMER')) {
        setPublicBooking(true)
      }
      setCustomerSignIn(false)
    } catch (error) { setMessage((error as Error).message) } finally { setBusy(false) }
  }
  async function logout() {
    try {
      const response = await mutate('/api/v1/session/logout')
      if (!response.ok) throw new Error('Chưa đăng xuất được.')
      forgetSession()
      setProfileOpen(false); setDisplayName(''); setAvatarVersion(''); setUsername(null); setCustomer(false); setReceptionRooms(null); setMessage(''); setPublicBooking(false); setInternal(false)
    } catch (error) { setMessage((error as Error).message) }
  }
  function updateGreeting(profile: Profile) {
    if (profile.username !== username) return
    setDisplayName(profile.personal.fullName ?? '')
    setAvatarVersion(profile.avatarVersion ?? '')
  }
  const customerBooking = username !== null && customer && !canCheckout
  function navigate(event: React.MouseEvent<HTMLAnchorElement>, next: string) {
    event.preventDefault()
    setView(next)
    workspace.current?.focus({ preventScroll: true })
  }
  const workspace = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    workspace.current?.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [view, username, publicBooking, internal])
  return <main className={publicBooking || customerBooking ? "welcome-shell" : username ? "app-shell" : internal ? "login-shell" : "welcome-shell"}>
    <a className="skip-link" href="#workspace">Đến nội dung chính</a>
    <header><a className="brand" href="/" aria-label="Sunrise Hotel, trang chủ"><span className="brand-mark" aria-hidden="true">S</span><span>SUNRISE<small>HOTEL</small></span></a>{username ? <div className="account">
      <button type="button" className="account-profile" onClick={() => setProfileOpen(true)}
        aria-label={displayName ? `Hồ sơ cá nhân của ${displayName}` : 'Hồ sơ cá nhân'}>
        <Avatar name={displayName} src={avatarVersion ? `/api/v1/profile/avatar?v=${avatarVersion}` : undefined} />
        <span>{displayName ? `Xin chào, ${displayName}!` : 'Xin chào!'}</span>
      </button>
      <button className="secondary" onClick={logout}>Đăng xuất</button>
    </div> : <span className="header-caption">Chào mừng đến với Sunrise Hotel</span>}</header>
    {username && profileOpen && <ProfileDialog key={`profile:${username}`} onClose={() => setProfileOpen(false)} onSaved={updateGreeting} />}
    {username && !publicBooking && !customerBooking && <aside className="sidebar"><p>QUẢN LÝ KHÁCH SẠN</p>{warehouse && <a href="#workspace" onClick={event => navigate(event, 'warehouse')} aria-current={view === 'warehouse' && warehouse ? 'page' : undefined}>Quản lý kho</a>}{(canCheckout || housekeepingOnly) && <a href="#workspace" onClick={event => navigate(event, 'reception')} aria-current={view === 'reception' ? 'page' : undefined}>{housekeepingOnly ? 'Sơ đồ buồng phòng' : 'Sơ đồ lễ tân'}</a>}{canViewRoomStock && <a href="#workspace" onClick={event => navigate(event, 'room-stock')} aria-current={view === 'room-stock' ? 'page' : undefined}>Kiểm hàng trong phòng</a>}{canCheckout && <a href="#workspace" onClick={event => navigate(event, 'checkout')} aria-current={view === 'checkout' ? 'page' : undefined}>Check out</a>}{canCheckout && <a href="#workspace" onClick={event => navigate(event, 'booking')} aria-current={view === 'booking' ? 'page' : undefined}>Đặt phòng</a>}{canCheckout && <a href="#workspace" onClick={event => navigate(event, 'booking-board')} aria-current={view === 'booking-board' ? 'page' : undefined}>Bảng đặt phòng</a>}{canCheckout && <a href="#workspace" onClick={event => navigate(event, 'customers')} aria-current={view === 'customers' ? 'page' : undefined}>Khách hàng</a>}{canViewRevenue && <a href="#workspace" onClick={event => navigate(event, 'revenue')} aria-current={view === 'revenue' ? 'page' : undefined}>{owner ? 'Thống kê doanh thu' : 'Doanh thu cá nhân'}</a>}{owner && <a href="#workspace" onClick={event => navigate(event, 'booking-settings')} aria-current={view === 'booking-settings' ? 'page' : undefined}>Cấu hình đặt phòng</a>}{canManageRooms && <a href="#workspace" onClick={event => navigate(event, 'rooms')} aria-current={view === 'rooms' ? 'page' : undefined}>Danh mục phòng</a>}{owner && <a href="#workspace" onClick={event => navigate(event, 'employees')} aria-current={view === 'employees' ? 'page' : undefined}>Nhân viên</a>}{owner && <a href="#workspace" onClick={event => navigate(event, 'accounts')} aria-current={view === 'accounts' ? 'page' : undefined}>Tài khoản</a>}<div className="sidebar-bottom">SUNRISE HOTEL<br /><span>Không gian quản lý</span></div></aside>}
    <div id="workspace" className="app-workspace" ref={workspace} tabIndex={-1}>
    {publicBooking || customerBooking ? <BookingDesk key={username ?? 'guest'} online customer={customer}
      initialOrders={customerBooking} onBack={!customerBooking ? () => { setPublicBooking(false); if (username) setInternal(true) } : undefined}
      onSignIn={!username ? () => { setCustomerSignIn(true); setPublicBooking(false); setInternal(true); setMessage('') } : undefined} /> : !internal ? <section id="content" className="welcome-content"><p className="eyebrow">SUNRISE HOTEL</p><h1>Mỗi kỳ nghỉ,<br />một khởi đầu mới.</h1><div className="choices">
      <button onClick={() => setPublicBooking(true)}><strong>Đặt phòng</strong><span>Tìm phòng cho kỳ nghỉ của bạn</span></button>
      <button onClick={() => { setCustomerSignIn(true); setInternal(true); setMessage('') }}><strong>Đặt phòng của tôi</strong><span>Đăng nhập để xem và thay đổi phiếu</span></button>
      <button onClick={() => { setCustomerSignIn(false); setInternal(true); setMessage('') }}><strong>Quản lý khách sạn</strong><span>Không gian làm việc dành cho nhân viên</span></button>
    </div></section> : !username ? <section id="content" className="login-content"><div className="login-intro"><p className="eyebrow">SUNRISE HOTEL</p><p className="login-title">{customerSignIn ? 'Đặt phòng của tôi' : <>Chào một ngày<br />làm việc mới.</>}</p></div><div className="login-card"><p className="eyebrow">{customerSignIn ? 'TÀI KHOẢN KHÁCH HÀNG' : 'KHÔNG GIAN NHÂN VIÊN'}</p><h1>Đăng nhập</h1><form onSubmit={login}>
      <label>Tài khoản<input name="username" autoComplete="username" required maxLength={100} /></label>
      <label>Mật khẩu<input name="password" type="password" autoComplete="current-password" required /></label>
      <button className="primary" disabled={busy}>{busy ? "Đang đăng nhập…" : "Đăng nhập"}</button><button className="text-button" type="button" onClick={() => { setInternal(false); setMessage('') }}>Về trang chủ</button>
    </form></div></section> : view === 'warehouse' && warehouse ? <WarehouseCatalog owner={owner} /> : view === 'room-stock' && canViewRoomStock ? <RoomStock /> : view === 'reception' && (canCheckout || housekeepingOnly) ? <Reception housekeepingOnly={housekeepingOnly} cachedRooms={receptionRooms} onRoomsLoaded={setReceptionRooms} /> : view === 'checkout' && canCheckout ? <CheckoutDesk /> : view === 'booking-board' && canCheckout ? <BookingBoard onNew={() => setView('booking')} /> : view === 'booking' && canCheckout ? <BookingDesk /> : view === 'customers' && canCheckout ? <Customers /> : view === 'revenue' && canViewRevenue ? <RevenueReport owner={owner} /> : view === 'booking-settings' && owner ? <BookingSettings /> : owner && view === 'employees' ? <Accounts key="employees" staff onProfileSaved={updateGreeting} /> : owner && view === 'accounts' ? <Accounts key="accounts" /> : view === 'rooms' && canManageRooms ? <RoomCatalog owner={owner} /> : null}
    {message && <p className="feedback" role="status">{message}</p>}
    </div>
    <footer>Sunrise Hotel · Việt Nam</footer>
    {sessionLoss && <Modal title="Cần đăng nhập lại" busy onClose={() => {}}>
      <p role="alert">{sessionLoss}, bạn cần đăng nhập lại để tiếp tục sử dụng.</p>
      <button className="primary" autoFocus type="button" onClick={() => {
        forgetSession()
        window.location.replace('/')
      }}>OK</button>
    </Modal>}
  </main>
}
