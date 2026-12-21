import Modal from './Modal'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'

type Role = { code: string; name: string }
type Account = { username: string; enabled: boolean; roles: string[] }

export default function Accounts() {
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const [roles, setRoles] = useState<Role[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const [page, setPage] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function load(pageNumber: number) {
    const response = await fetch(`/api/v1/accounts?page=${pageNumber}`)
    if (!response.ok) throw new Error('Không thể tải tài khoản.')
    setAccounts(await response.json())
  }
  useEffect(() => {
    fetch('/api/v1/accounts/roles').then(async response => {
      if (!response.ok) throw new Error('Không thể tải vai trò.')
      setRoles(await response.json())
    }).catch(error => setMessage(error.message))
  }, [])
  useEffect(() => { load(page).catch(error => setMessage(error.message)) }, [page])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    if (!data.getAll('roles').length) { setMessage('Chọn ít nhất một vai trò.'); return }
    setBusy(true); setMessage('')
    try {
      const tokenResponse = await fetch('/api/v1/session/csrf')
      if (!tokenResponse.ok) throw new Error('Không thể lấy phiên bảo mật.')
      const csrf = await tokenResponse.json()
      const response = await fetch(`/api/v1/accounts${editing ? `/${encodeURIComponent(editing.username)}` : ''}`, {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', [csrf.headerName]: csrf.token },
        body: JSON.stringify({ username: data.get('username'), password: data.get('password') || undefined, roles: data.getAll('roles'), enabled: data.get('enabled') === 'on' }),
      })
      if (!response.ok) throw new Error(response.status === 409 ? 'Tên tài khoản đã tồn tại.' : 'Không thể tạo tài khoản. Kiểm tra thông tin và quyền truy cập.')
      form.reset(); setEditorOpen(false); setEditing(null); setMessage('Đã lưu tài khoản.'); await load(page)
    } catch (error) { setMessage((error as Error).message) } finally { setBusy(false) }
  }
  async function deleteAccount(username: string) {
    if (!window.confirm(`Xóa tài khoản ${username}?`)) return
    setBusy(true); setMessage('')
    try {
      const tokenResponse = await fetch('/api/v1/session/csrf')
      if (!tokenResponse.ok) throw new Error('Không thể lấy phiên bảo mật.')
      const csrf = await tokenResponse.json()
      const response = await fetch(`/api/v1/accounts/${encodeURIComponent(username)}`, {
        method: 'DELETE', headers: { [csrf.headerName]: csrf.token },
      })
      if (!response.ok) {
        const problem = await response.json().catch(() => null)
        throw new Error(problem?.detail ?? 'Không thể xóa tài khoản.')
      }
      if (editing?.username === username) setEditing(null)
      setMessage('Đã xóa tài khoản.'); await load(page)
    } catch (error) { setMessage((error as Error).message) } finally { setBusy(false) }
  }
  return <section id="content" className="management-content">
    <div className="page-heading"><h1>Quản lý tài khoản</h1><button className="primary" disabled={busy} onClick={() => { setEditing(null); setMessage(''); setEditorOpen(true) }}>Thêm tài khoản</button></div>
    {message && <p role="status" className="feedback">{message}</p>}
    <div className="catalog-list-layout">
      <>{editorOpen && <Modal title={editing ? `Sửa ${editing.username}` : 'Tạo tài khoản'} busy={busy} onClose={() => setEditorOpen(false)}>{message && <p role="status">{message}</p>}<form key={editing?.username ?? 'new'} onSubmit={submit}>
        <label>Tên đăng nhập<input name="username" defaultValue={editing?.username} readOnly={!!editing} required maxLength={100} autoComplete="off" /></label>
        <label>Mật khẩu<input name="password" type="password" required={!editing} minLength={6} maxLength={100} autoComplete="new-password" /></label>
        {editing && <><p>Để trống mật khẩu để giữ mật khẩu hiện tại.</p><label className="checkbox-label"><input name="enabled" type="checkbox" defaultChecked={editing.enabled} />Đang hoạt động</label></>}<fieldset><legend>Vai trò</legend>{roles.map(role => <label className="checkbox-label" key={role.code}><input type="checkbox" name="roles" value={role.code} defaultChecked={editing?.roles.includes(role.code)} />{role.name}</label>)}</fieldset>
        <button className="primary" disabled={busy || !roles.length}>{busy ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Tạo tài khoản'}</button>{editing && <button type="button" disabled={busy} onClick={() => setEditorOpen(false)}>Hủy chỉnh sửa</button>}
      </form></Modal>}</>
      <div className="list-panel"><h2>Danh sách tài khoản</h2><div className="room-list">{accounts.map(account => <article key={account.username}>
        <h3>{account.username}</h3><p>{account.roles.map(code => roles.find(role => role.code === code)?.name ?? code).join(', ')}</p><p>{account.enabled ? 'Đang hoạt động' : 'Đã khóa'}</p>
      <button disabled={busy} onClick={() => { setEditing(account); setMessage(''); setEditorOpen(true) }}>Chỉnh sửa</button><button disabled={busy} onClick={() => deleteAccount(account.username)}>Xóa</button></article>)}</div><button disabled={page === 0 || busy} onClick={() => setPage(page - 1)}>Trang trước</button><span> Trang {page + 1} </span><button disabled={accounts.length < 50 || busy} onClick={() => setPage(page + 1)}>Trang sau</button></div>
    </div>
  </section>
}
