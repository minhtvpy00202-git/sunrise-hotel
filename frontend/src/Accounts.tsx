import Dropdown from './Dropdown'
import Modal from './Modal'
import EmployeeCatalogs from './EmployeeCatalogs'
import { catalogItems, catalogPath } from './employeeCatalogApi'
import type { CatalogItem, CatalogKind, Catalogs } from './employeeCatalogApi'
import ProfileDialog from './ProfileDialog'
import type { Profile } from './ProfileDialog'
import { readStayResponse } from './stayApi'
import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import type { FormEvent } from 'react'

type Role = { code: string; name: string }
type Account = { username: string; enabled: boolean; roles: string[]
  fullName?: string | null; employeeCode?: string | null; department?: string | null; jobTitle?: string | null; departmentId?: number | null; jobTitleId?: number | null; searchText?: string | null
}

const employeePageSize = 50
const normalizeSearch = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/đ/g, 'd')

export default function Accounts({ staff = false, onProfileSaved }: {
  staff?: boolean; onProfileSaved?: (profile: Profile) => void
}) {
  const [profileUser, setProfileUser] = useState<{ username: string; newEmployee?: boolean }>()
  const [tab, setTab] = useState<'list' | CatalogKind>('list')
  const [catalogs, setCatalogs] = useState<Catalogs>()
  const [catalogError, setCatalogError] = useState('')
  const [catalogAttempt, setCatalogAttempt] = useState(0)
  const filtersId = useId()
  const [departmentId, setDepartmentId] = useState('')
  const [jobTitleId, setJobTitleId] = useState('')
  const [search, setSearch] = useState('')
  const query = search.trim()
  const [hasNext, setHasNext] = useState(false)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const [roles, setRoles] = useState<Role[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const [snapshot, setSnapshot] = useState<Account[] | null>()
  const [refresh, setRefresh] = useState(0)
  const [page, setPage] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const matches = useMemo(() => {
    if (!snapshot) return null
    const term = normalizeSearch(query)
    return snapshot.filter(account => (!departmentId || String(account.departmentId) === departmentId)
      && (!jobTitleId || String(account.jobTitleId) === jobTitleId)
      && (!term || account.searchText?.includes(term) || normalizeSearch(account.username).includes(term)))
  }, [snapshot, query, departmentId, jobTitleId])
  const visibleAccounts = matches ? matches.slice(page * employeePageSize, (page + 1) * employeePageSize) : accounts
  const moreAccounts = matches ? matches.length > (page + 1) * employeePageSize : hasNext

  const load = useCallback(async (pageNumber: number, signal?: AbortSignal) => {
    const params = new URLSearchParams({ page: String(pageNumber) })
    if (staff) {
      params.set('query', query)
      if (departmentId) params.set('departmentId', departmentId)
      if (jobTitleId) params.set('jobTitleId', jobTitleId)
    }
    const response = await readStayResponse(await fetch(`/api/v1/accounts${staff ? '/employees' : ''}?${params}`, { signal }),
      staff ? 'Không thể tải danh sách nhân viên.' : 'Không thể tải tài khoản.')
    const result = await response.json()
    if (signal?.aborted) return
    setAccounts(staff ? result.content : result)
    setHasNext(staff ? result.hasNext : result.length === 50)
  }, [departmentId, jobTitleId, query, staff])
  useEffect(() => {
    fetch('/api/v1/accounts/roles').then(async response => {
      if (!response.ok) throw new Error('Không thể tải vai trò.')
      setRoles(await response.json())
    }).catch(error => setMessage(error.message))
  }, [])
  useEffect(() => {
    if (!staff) return
    const request = new AbortController()
    fetch(catalogPath, { signal: request.signal })
      .then(response => readStayResponse(response, 'Không tải được danh mục nhân viên.'))
      .then(response => response.json()).then(setCatalogs)
      .catch(error => { if (!request.signal.aborted) setCatalogError(error.message) })
    return () => request.abort()
  }, [staff, catalogAttempt])
  useEffect(() => {
    if (!staff || tab !== 'list') return
    const request = new AbortController()
    Promise.resolve().then(async () => {
      if (request.signal.aborted) return
      const response = await readStayResponse(
        await fetch('/api/v1/accounts/employees?preload=true', { signal: request.signal, cache: 'no-store' }),
        'Không tải được danh sách nhân viên.',
      )
      const result = await response.json()
      if (!request.signal.aborted) setSnapshot(result.hasNext ? null : result.content)
    })
      .catch(() => { if (!request.signal.aborted) setSnapshot(null) })
    return () => request.abort()
  }, [staff, tab, refresh])
  const useServerList = !staff || snapshot === null
  useEffect(() => {
    if (tab !== 'list' || !useServerList) return
    const request = new AbortController()
    Promise.resolve().then(() => load(page, request.signal))
      .catch(error => { if (!request.signal.aborted) setMessage(error.message) })
    return () => request.abort()
  }, [load, page, refresh, tab, useServerList])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const selectedRoles = data.getAll('roles')
    if (!selectedRoles.length) { setMessage('Chọn ít nhất một vai trò.'); return }
    if (staff && !editing && selectedRoles.every(role => role === 'CUSTOMER')) {
      setMessage('Chọn ít nhất một vai trò nhân viên.')
      return
    }
    setBusy(true); setMessage('')
    try {
      const tokenResponse = await fetch('/api/v1/session/csrf')
      if (!tokenResponse.ok) throw new Error('Không thể lấy phiên bảo mật.')
      const csrf = await tokenResponse.json()
      const response = await fetch(`/api/v1/accounts${editing ? `/${encodeURIComponent(editing.username)}` : ''}`, {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', [csrf.headerName]: csrf.token },
        body: JSON.stringify({ username: data.get('username'), password: data.get('password') || undefined, roles: selectedRoles, enabled: data.get('enabled') === 'on' }),
      })
      await readStayResponse(response, 'Không thể lưu tài khoản. Kiểm tra thông tin và quyền truy cập.')
      if (staff && !editing) setProfileUser({ username: String(data.get('username')).trim(), newEmployee: true })
      form.reset(); setEditorOpen(false); setEditing(null); setMessage('Đã lưu tài khoản.'); setRefresh(value => value + 1)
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
      setMessage('Đã xóa tài khoản.'); setRefresh(value => value + 1)
    } catch (error) { setMessage((error as Error).message) } finally { setBusy(false) }
  }
  function updateCatalog(kind: CatalogKind, item: CatalogItem) {
    setCatalogs(current => {
      if (!current) return current
      const items = [...catalogItems(current, kind).filter(entry => entry.id !== item.id), item]
        .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
      return kind === 'departments' ? { ...current, departments: items } : { ...current, jobTitles: items }
    })
  }

  function deleteCatalog(kind: CatalogKind, id: number) {
    setCatalogs(current => {
      if (!current) return current
      const items = catalogItems(current, kind).filter(item => item.id !== id)
      return kind === 'departments' ? { ...current, departments: items } : { ...current, jobTitles: items }
    })
    if (kind === 'departments' && departmentId === String(id)) { setDepartmentId(''); setPage(0) }
    if (kind === 'job-titles' && jobTitleId === String(id)) { setJobTitleId(''); setPage(0) }
  }
  return <section id="content" className="management-content">
    <div className="page-heading"><h1>{staff ? 'Quản lý nhân viên' : 'Quản lý tài khoản'}</h1>
      {tab === 'list' && <button className="primary" disabled={busy || (staff && !catalogs)} onClick={() => { setEditing(null); setMessage(''); setEditorOpen(true) }}>
        {staff ? 'Thêm nhân viên' : 'Thêm tài khoản'}
      </button>}</div>
    {staff && <div className="catalog-tabs" role="group" aria-label="Quản lý nhân viên">
      <button type="button" aria-pressed={tab === 'list'} onClick={() => setTab('list')}>Danh sách nhân viên</button>
      <button type="button" aria-pressed={tab === 'departments'} onClick={() => setTab('departments')}>Danh mục bộ phận</button>
      <button type="button" aria-pressed={tab === 'job-titles'} onClick={() => setTab('job-titles')}>Danh mục chức vụ</button>
    </div>}
    {catalogError && <div className="booking-feedback"><p role="alert">{catalogError}</p>
      <button type="button" onClick={() => { setCatalogError(''); setCatalogAttempt(value => value + 1) }}>Tải lại danh mục</button>
    </div>}
    {profileUser && <ProfileDialog key={profileUser.username} employee={profileUser.username}
      startEditing={profileUser.newEmployee} catalogs={catalogs} onCatalogAdded={updateCatalog}
      onClose={() => setProfileUser(undefined)}
      onSaved={profile => {
        onProfileSaved?.(profile)
        setRefresh(value => value + 1)
      }} />}
    {message && <p role="status" className="feedback">{message}</p>}
    <div className="catalog-list-layout">
      <>{editorOpen && <Modal title={editing ? `Quyền truy cập của ${editing.username}` : staff ? 'Tạo tài khoản nhân viên' : 'Tạo tài khoản'} busy={busy} onClose={() => setEditorOpen(false)}>{message && <p role="status">{message}</p>}<form key={editing?.username ?? 'new'} onSubmit={submit}>
        <label>Tên đăng nhập<input name="username" defaultValue={editing?.username} readOnly={!!editing} required maxLength={100} autoComplete="off" /></label>
        <label>Mật khẩu<input name="password" type="password" required={!editing} minLength={6} maxLength={100} autoComplete="new-password" /></label>
        {editing && <><p>Để trống mật khẩu để giữ mật khẩu hiện tại.</p><label className="checkbox-label"><input name="enabled" type="checkbox" defaultChecked={editing.enabled} />Đang hoạt động</label></>}<fieldset><legend>Vai trò</legend>{roles.map(role => <label className="checkbox-label" key={role.code}><input type="checkbox" name="roles" value={role.code} defaultChecked={editing?.roles.includes(role.code)} />{role.name}</label>)}</fieldset>
        <button className="primary" disabled={busy || !roles.length}>{busy ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Tạo tài khoản'}</button>{editing && <button type="button" disabled={busy} onClick={() => setEditorOpen(false)}>Hủy chỉnh sửa</button>}
      </form></Modal>}</>
      {tab !== 'list' ? (catalogs
        ? <EmployeeCatalogs key={tab} kind={tab} items={catalogItems(catalogs, tab)}
          onSaved={item => updateCatalog(tab, item)} onDeleted={id => deleteCatalog(tab, id)} />
        : !catalogError && <p role="status">Đang tải danh mục…</p>) : <div className="list-panel">
        <h2>{staff ? 'Danh sách nhân viên' : 'Danh sách tài khoản'}</h2>
        {staff && <div className="booking-fields employee-directory-filters" role="search" aria-label="Tìm và lọc nhân viên">
          <label>Tìm nhân viên
            <input type="search" maxLength={200} value={search} placeholder="Tên, mã, điện thoại, email, địa chỉ"
              onChange={event => { setSearch(event.target.value); setPage(0) }} />
          </label>
          <div className="employee-catalog-field"><label htmlFor={filtersId + '-department'}>Bộ phận</label>
            <Dropdown id={filtersId + '-department'} disabled={!catalogs} value={departmentId}
            onChange={event => { setDepartmentId(event.target.value); setPage(0) }}>
            <option value="">Tất cả bộ phận</option>
            {catalogs?.departments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Dropdown></div>
          <div className="employee-catalog-field"><label htmlFor={filtersId + '-job-title'}>Chức vụ</label>
            <Dropdown id={filtersId + '-job-title'} disabled={!catalogs} value={jobTitleId}
            onChange={event => { setJobTitleId(event.target.value); setPage(0) }}>
            <option value="">Tất cả chức vụ</option>
            {catalogs?.jobTitles.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Dropdown></div>
        </div>}
        {staff && snapshot === undefined && <p role="status">Đang tải danh sách nhân viên…</p>}
        {(!staff || snapshot !== undefined) && !visibleAccounts.length && <p>{staff ? 'Không có nhân viên phù hợp.' : 'Không có tài khoản.'}</p>}
        {visibleAccounts.length > 0 && <div className="bill-table-scroll" role="region"
          aria-label={staff ? 'Danh sách nhân viên' : 'Danh sách tài khoản'} tabIndex={0}>
          <table className="bill-table account-table">
            <thead><tr>
              {staff && <>
                <th scope="col">Mã nhân viên</th>
                <th scope="col">Họ và tên</th>
                <th scope="col">Bộ phận</th>
                <th scope="col">Chức vụ</th>
              </>}
              <th scope="col">Tên đăng nhập</th>
              <th scope="col">Vai trò</th>
              <th scope="col">Trạng thái</th>
              <th scope="col">Thao tác</th>
            </tr></thead>
            <tbody>{visibleAccounts.map(account => <tr key={account.username}>
              {staff && <>
                <td>{account.employeeCode || '—'}</td>
                <td>{account.fullName || '—'}</td>
                <td>{account.department || '—'}</td>
                <td>{account.jobTitle || '—'}</td>
              </>}
              <th scope="row">{account.username}</th>
              <td>{account.roles.map(code => roles.find(role => role.code === code)?.name ?? code).join(', ')}</td>
              <td>{account.enabled ? 'Đang hoạt động' : 'Đã khóa'}</td>
              <td>
                <div className="account-table-actions">
                  {staff && <button disabled={busy} onClick={() => setProfileUser({ username: account.username })}>Xem hồ sơ</button>}
                  <button disabled={busy} onClick={() => { setEditing(account); setMessage(''); setEditorOpen(true) }}>
                    {staff ? 'Quyền truy cập' : 'Chỉnh sửa'}
                  </button>
                  {!staff && <button disabled={busy} onClick={() => deleteAccount(account.username)}>Xóa</button>}
                </div>
              </td>
            </tr>)}</tbody>
          </table>
        </div>}
        {(page > 0 || moreAccounts) && <div className="deposit-pagination">
          <button disabled={page === 0 || busy} onClick={() => setPage(page - 1)}>Trang trước</button>
          <span>Trang {page + 1}</span>
          <button disabled={!moreAccounts || busy} onClick={() => setPage(page + 1)}>Trang sau</button>
        </div>}
      </div>}
    </div>
  </section>
}
