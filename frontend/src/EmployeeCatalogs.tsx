import Dropdown from './Dropdown'
import { useId, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { catalogLabels, changeCatalog } from './employeeCatalogApi'
import type { CatalogItem, CatalogKind } from './employeeCatalogApi'

export function CatalogSelect({ kind, items, value, onSelect, onAdded, onBusyChange }: {
  kind: CatalogKind; items: CatalogItem[]; value: string; onSelect: (value: string) => void
  onAdded: (item: CatalogItem) => void; onBusyChange: (busy: boolean) => void
}) {
  const id = useId()
  const label = catalogLabels[kind]
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function add() {
    if (!name.trim() || busy) return
    setBusy(true)
    onBusyChange(true)
    setError('')
    try {
      const response = await changeCatalog(kind, 'POST', undefined, name.trim())
      const item: CatalogItem = await response.json()
      onAdded(item)
      onSelect(String(item.id))
      setAdding(false)
      setName('')
      requestAnimationFrame(() => document.getElementById(id)?.focus())
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
      onBusyChange(false)
    }
  }

  function enter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    void add()
  }

  return <div className="employee-catalog-field">
    <label htmlFor={id}>{label}</label>
    <div className="employee-select-row">
      <Dropdown id={id} value={value} onChange={event => onSelect(event.target.value)}>
        <option value="">Chưa chọn</option>
        {items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Dropdown>
      <button type="button" aria-label={`Thêm ${label.toLowerCase()}`} aria-expanded={adding}
        onClick={() => { setAdding(!adding); setError('') }}>+</button>
    </div>
    {adding && <div className="employee-catalog-inline">
      <label>Tên {label.toLowerCase()} mới<input autoFocus maxLength={100} value={name}
        onKeyDown={enter} onChange={event => setName(event.target.value)} /></label>
      <button type="button" disabled={busy || !name.trim()} onClick={add}>Thêm và chọn</button>
      {error && <p role="alert">{error}</p>}
    </div>}
  </div>
}

export default function EmployeeCatalogs({ kind, items, onSaved, onDeleted }: {
  kind: CatalogKind; items: CatalogItem[]; onSaved: (item: CatalogItem) => void; onDeleted: (id: number) => void
}) {
  const label = catalogLabels[kind]
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<CatalogItem>()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (!name.trim()) {
      setError(`Nhập tên ${label.toLowerCase()}.`)
      return
    }
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const response = await changeCatalog(kind, editing ? 'PUT' : 'POST', editing?.id, name.trim())
      onSaved(await response.json())
      closeForm()
      setMessage('Đã lưu danh mục.')
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(item: CatalogItem) {
    if (!window.confirm(`Xóa ${label.toLowerCase()} “${item.name}”?`)) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await changeCatalog(kind, 'DELETE', item.id)
      onDeleted(item.id)
      if (item.id === editing?.id) {
        closeForm()
      }
      setMessage('Đã xóa mục.')
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function openForm(item?: CatalogItem) {
    setEditing(item)
    setName(item?.name ?? '')
    setMessage('')
    setError('')
    setFormOpen(true)
  }

  function closeForm() {
    setFormOpen(false)
    setEditing(undefined)
    setName('')
    setError('')
  }

  return <div className="list-panel">
    <div className="page-heading employee-catalog-heading">
      <h2>Danh mục {label.toLowerCase()}</h2>
      <button type="button" className="primary" disabled={busy} onClick={() => openForm()}>
        Thêm {label.toLowerCase()}
      </button>
    </div>
    {formOpen && <form key={editing?.id ?? 'new'} className="booking-fields employee-search" onSubmit={save}>
      <label>Tên {label.toLowerCase()}<input autoFocus required maxLength={100} value={name} disabled={busy}
        onChange={event => setName(event.target.value)} /></label>
      <button className="primary" disabled={busy}>{editing ? 'Lưu tên mới' : 'Lưu ' + label.toLowerCase()}</button>
      <button type="button" disabled={busy} onClick={closeForm}>Hủy</button>
    </form>}
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!items.length ? <p>Danh mục chưa có mục nào.</p> :
      <div className="bill-table-scroll" role="region" aria-label={`Danh mục ${label.toLowerCase()}`} tabIndex={0}>
        <table className="bill-table account-table">
          <thead><tr><th scope="col">{label}</th><th scope="col">Thao tác</th></tr></thead>
          <tbody>{items.map(item => <tr key={item.id}>
            <th scope="row">{item.name}</th>
            <td><div className="account-table-actions">
              <button disabled={busy} onClick={() => openForm(item)}>Đổi tên</button>
              <button disabled={busy} onClick={() => remove(item)}>Xóa</button>
            </div></td>
          </tr>)}</tbody>
        </table>
      </div>}
  </div>
}
