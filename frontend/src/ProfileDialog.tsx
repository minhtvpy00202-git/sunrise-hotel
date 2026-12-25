import { phoneInputProps } from './phoneInput'
import Dropdown from './Dropdown'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import Modal from './Modal'
import { CatalogSelect } from './EmployeeCatalogs'
import type { CatalogItem, CatalogKind, Catalogs } from './employeeCatalogApi'
import { readStayResponse } from './stayApi'

type Personal = {
  fullName: string | null; phone: string | null; email: string | null; gender: string | null
  address: string | null; birthDate: string | null; education: string | null
}
type Employment = {
  employeeCode: string | null; departmentId: number | null; department: string | null
  jobTitleId: number | null; jobTitle: string | null; hiredOn: string | null
}
export type Profile = { username: string; personal: Personal; avatarVersion: string | null; employment: Employment | null }

export function Avatar({ name, src }: { name?: string | null; src?: string }) {
  const initials = name?.trim().split(/\s+/).slice(-2).map(word => Array.from(word)[0]).join('').toLocaleUpperCase('vi')
  return src ? <img className="profile-avatar" src={src} alt="" />
    : <span className="profile-avatar profile-avatar-placeholder" aria-hidden="true">{initials || <span className="profile-avatar-symbol" />}</span>
}

export default function ProfileDialog({ employee, catalogs, onCatalogAdded, startEditing = false, onClose, onSaved }: {
  employee?: string; catalogs?: Catalogs; onCatalogAdded?: (kind: CatalogKind, item: CatalogItem) => void
  startEditing?: boolean; onClose: () => void; onSaved: (profile: Profile) => void
}) {
  const path = employee ? `/api/v1/owner/employees/${encodeURIComponent(employee)}` : '/api/v1/profile'
  const [profile, setProfile] = useState<Profile | null>(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(startEditing)
  const [catalogBusy, setCatalogBusy] = useState<CatalogKind | null>(null)
  const [departmentId, setDepartmentId] = useState('')
  const [jobTitleId, setJobTitleId] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [removeAvatar, setRemoveAvatar] = useState(false)
  const [avatar, setAvatar] = useState<File | null>(null)
  const [preview, setPreview] = useState<string>()
  useEffect(() => {
    const request = new AbortController()
    fetch(path, { signal: request.signal }).then(response => readStayResponse(response, 'Không tải được hồ sơ.'))
      .then(response => response.json()).then((loaded: Profile) => {
        setProfile(loaded)
        setDepartmentId(String(loaded.employment?.departmentId ?? ''))
        setJobTitleId(String(loaded.employment?.jobTitleId ?? ''))
      })
      .catch(failure => { if (!request.signal.aborted) setError(failure.message) })
    return () => request.abort()
  }, [path])
  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview)
  }, [preview])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (catalogBusy || (employee && !catalogs)) return
    setBusy(true)
    setError('')
    const form = new FormData(event.currentTarget)
    const value = (key: string) => String(form.get(key) ?? '').trim() || null
    const personal = { fullName: value('fullName'), phone: value('phone'), email: value('email'), gender: value('gender'),
      address: value('address'), birthDate: value('birthDate'), education: value('education') }
    const employment = employee ? { departmentId: departmentId ? Number(departmentId) : null,
      jobTitleId: jobTitleId ? Number(jobTitleId) : null, hiredOn: value('hiredOn') } : null
    const body = new FormData()
    body.append('profile', new Blob([JSON.stringify({ personal, employment, removeAvatar })], { type: 'application/json' }))
    if (avatar) body.append('avatar', avatar)
    try {
      const csrfResponse = await readStayResponse(await fetch('/api/v1/session/csrf'), 'Không thể lấy phiên bảo mật.')
      const csrf = await csrfResponse.json()
      const response = await readStayResponse(await fetch(path, { method: 'PUT', headers: { [csrf.headerName]: csrf.token }, body }),
        'Không thể lưu hồ sơ.')
      const updated: Profile = await response.json()
      setProfile(updated)
      finishEditing(updated)
      setMessage('Đã lưu hồ sơ.')
      onSaved(updated)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function finishEditing(current = profile) {
    setDepartmentId(String(current?.employment?.departmentId ?? ''))
    setJobTitleId(String(current?.employment?.jobTitleId ?? ''))
    setEditing(false)
    setAvatar(null)
    setPreview(undefined)
    setRemoveAvatar(false)
    setError('')
  }

  const personal = profile?.personal
  const work = profile?.employment
  const avatarSrc = avatar ? preview : profile?.avatarVersion && !removeAvatar ? path + '/avatar?v=' + profile.avatarVersion : undefined
  const genders = { FEMALE: 'Nữ', MALE: 'Nam', OTHER: 'Khác', UNDISCLOSED: 'Không muốn cung cấp' }
  const date = (value: string | null) => value?.split('-').reverse().join('/')
  const [today] = useState(() => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short' }).format(new Date()))
  return <Modal title={employee ? 'Hồ sơ nhân viên' : 'Hồ sơ cá nhân'} wide busy={busy || !!catalogBusy} onClose={onClose}>
    {error && <p role="alert" className="booking-feedback">{error}</p>}
    {message && <p role="status" className="booking-feedback">{message}</p>}
    {!profile && !error && <p role="status">Đang tải hồ sơ…</p>}
    {profile && personal && <>
      <div className="profile-heading">
        <Avatar name={personal.fullName} src={avatarSrc} />
        <div><h3>{personal.fullName || 'Chưa cập nhật họ tên'}</h3><p>Tài khoản {profile.username}</p></div>
      </div>
      {editing ? <form onSubmit={save}>
        <fieldset disabled={busy}>
          <legend>Thông tin cá nhân</legend>
          <div className="profile-fields">
            <label>Họ và tên<input name="fullName" maxLength={200} defaultValue={personal.fullName ?? ''} autoComplete="name" /></label>
            <label>Số điện thoại<input name="phone" {...phoneInputProps} defaultValue={personal.phone ?? ''} /></label>
            <label>Email<input name="email" type="email" maxLength={254} defaultValue={personal.email ?? ''} autoComplete="email" /></label>
            <label>Giới tính<Dropdown name="gender" defaultValue={personal.gender ?? ''}>
              <option value="">Chưa cập nhật</option>
              {Object.entries(genders).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </Dropdown></label>
            <label>Ngày sinh<input name="birthDate" type="date" max={today} defaultValue={personal.birthDate ?? ''} /></label>
            <label>Trình độ văn hóa<input name="education" maxLength={120} defaultValue={personal.education ?? ''} /></label>
            <label className="profile-full-width">Địa chỉ<input name="address" maxLength={500} defaultValue={personal.address ?? ''} autoComplete="street-address" /></label>
            <label>Ảnh đại diện (JPEG hoặc PNG, tối đa 5 MB)<input type="file" accept="image/jpeg,image/png"
              onChange={event => {
                const file = event.target.files?.[0] ?? null
                setAvatar(file)
                setPreview(file ? URL.createObjectURL(file) : undefined)
                setRemoveAvatar(false)
              }} /></label>
            {profile.avatarVersion && !avatar && <label className="checkbox-label"><input type="checkbox"
              checked={removeAvatar} onChange={event => setRemoveAvatar(event.target.checked)} /> Xóa ảnh đại diện</label>}
          </div>
        </fieldset>
        {employee && work && !catalogs && <p role="status">Đang tải danh mục công việc…</p>}
        {employee && work && catalogs && onCatalogAdded && <fieldset disabled={busy || !!catalogBusy}>
          <legend>Thông tin công việc</legend>
          <div className="profile-fields">
            <label>Mã nhân viên<input value={work.employeeCode ?? 'Chưa cấp mã'} readOnly /></label>
            <CatalogSelect kind="departments" items={catalogs.departments} value={departmentId} onSelect={setDepartmentId}
              onAdded={item => onCatalogAdded('departments', item)} onBusyChange={active => setCatalogBusy(active ? 'departments' : null)} />
            <CatalogSelect kind="job-titles" items={catalogs.jobTitles} value={jobTitleId} onSelect={setJobTitleId}
              onAdded={item => onCatalogAdded('job-titles', item)} onBusyChange={active => setCatalogBusy(active ? 'job-titles' : null)} />
            <label>Ngày vào làm<input name="hiredOn" type="date" defaultValue={work.hiredOn ?? ''} /></label>
          </div>
        </fieldset>}
        <div className="booking-actions">
          <button className="primary" disabled={busy || !!catalogBusy || (!!employee && !catalogs)}>{busy ? 'Đang lưu…' : 'Lưu hồ sơ'}</button>
          <button type="button" disabled={busy || !!catalogBusy} onClick={() => finishEditing()}>Hủy chỉnh sửa</button>
        </div>
      </form> : <>
        <dl className="profile-fields profile-details">
          {([
            ['Số điện thoại', personal.phone], ['Email', personal.email],
            ['Giới tính', personal.gender ? genders[personal.gender as keyof typeof genders] : null],
            ['Ngày sinh', date(personal.birthDate)], ['Trình độ văn hóa', personal.education], ['Địa chỉ', personal.address],
            ...(work ? [
              ['Mã nhân viên', work.employeeCode], ['Bộ phận', work.department],
              ['Chức vụ', work.jobTitle], ['Ngày vào làm', date(work.hiredOn)],
            ] : []),
          ]).map(([label, detail]) => <div key={label}><dt>{label}</dt><dd>{detail || 'Chưa cập nhật'}</dd></div>)}
        </dl>
        <button className="primary" type="button" disabled={!!employee && !catalogs} onClick={() => { setEditing(true); setMessage('') }}>Chỉnh sửa hồ sơ</button>
      </>}
    </>}
  </Modal>
}
