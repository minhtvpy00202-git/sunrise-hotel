import StayForm from './StayForm'
import { useEffect, useState } from 'react'
type RoomState = { room: { id: number; number: string; version: number; cleanliness: string; operationalStatus: string; active: boolean; presence: string; floor: { name: string }; roomType: { name: string } }; bookingStatus: string; hasActiveStay: boolean }
export default function Reception() {
  const [stayAction, setStayAction] = useState<{ room: RoomState; action: string } | null>(null)
  const [rooms, setRooms] = useState<RoomState[]>([])
  const [filters, setFilters] = useState<string[]>([])
  const [menuPosition, setMenuPosition] = useState({ x: 20, y: 20 })
  const [showStates, setShowStates] = useState(false)
  const [selected, setSelected] = useState<RoomState | null>(null)
  const [query, setQuery] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function load() {
    const response = await fetch('/api/v1/reception/rooms')
    if (!response.ok) throw new Error('Không tải được sơ đồ phòng.')
    setRooms(await response.json())
  }
  useEffect(() => { load().catch(error => setMessage(error.message)) }, [])
  async function clean(entry: RoomState, status: string) {
    setBusy(true)
    try {
      const token = await fetch('/api/v1/session/csrf')
      if (!token.ok) throw new Error('Không lấy được phiên bảo mật.')
      const csrf = await token.json()
      const response = await fetch(`/api/v1/reception/rooms/${entry.room.id}/status`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', [csrf.headerName]: csrf.token },
        body: JSON.stringify({ status, version: entry.room.version }),
      })
      if (!response.ok) { const problem = await response.json().catch(() => null); throw new Error(problem?.detail ?? 'Chưa cập nhật được. Hãy tải lại sơ đồ.') }
      await load(); setSelected(null); setMessage('Đã cập nhật trạng thái phòng.')
    } catch (error) { setMessage((error as Error).message) } finally { setBusy(false) }
  }
  const badges = [['OCCUPIED', 'Đang có khách'], ['OUT', 'Khách ra ngoài'], ['DIRTY', 'Cần dọn'], ['CLEAN', 'Sạch'], ['MAINTENANCE', 'Đang sửa chữa'], ['IN_SERVICE', 'Đang phục vụ']] as const
  function matches(entry: RoomState, key: string) {
    if (key === 'OCCUPIED') return entry.room.presence === 'OCCUPIED' || entry.room.presence === 'OUT'
    return [entry.room.presence, entry.room.cleanliness, entry.room.operationalStatus].includes(key)
  }
  const visible = rooms.filter(entry => filters.every(key => matches(entry, key)) && `${entry.room.number} ${entry.room.roomType.name} ${entry.room.floor.name}`.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi')))
  return <section id="content" className="management-content"><h1>Sơ đồ phòng lễ tân</h1>
    {message && <p role="status">{message}</p>}
    <p>Lịch đặt phòng và lưu trú đang được triển khai.</p>
    <div className="board-filters"><label>Tìm phòng<input value={query} onChange={event => setQuery(event.target.value)} /></label>
    <button disabled={busy} onClick={() => load().catch(error => setMessage(error.message))}>Tải lại</button></div>
    <div className="status-badges" aria-label="Lọc trạng thái phòng"><span>Trạng thái</span><button aria-pressed={!filters.length} onClick={() => setFilters([])}>Tất cả</button>{badges.map(([key, label]) => <button key={key} className={`status-badge state-${key.toLowerCase()}`} aria-pressed={filters.includes(key)} onClick={() => setFilters(current => current.includes(key) ? current.filter(value => value !== key) : [...current, key])}>{label}</button>)}</div>
    {[...new Set(visible.map(entry => entry.room.floor.name))].map(floor => <section className="floor-section" key={floor}><h2>{floor}</h2><div className="room-board">{visible.filter(entry => entry.room.floor.name === floor).map(entry => <article onContextMenu={event => { event.preventDefault(); if (!busy) { setMenuPosition({ x: Math.min(event.clientX, window.innerWidth - 280), y: Math.min(event.clientY, window.innerHeight - 420) }); setShowStates(false); setSelected(entry); setMessage('') } }} className={`room-tile ${!entry.room.active ? 'state-inactive' : entry.room.operationalStatus === 'MAINTENANCE' ? 'state-maintenance' : `state-${entry.room.presence === "VACANT" ? entry.room.cleanliness.toLowerCase() : entry.room.presence.toLowerCase()}`}`} key={entry.room.id}><strong>{entry.room.number}</strong><span>{entry.room.roomType.name}</span><span className={`room-status-label state-${entry.room.cleanliness.toLowerCase()}`}>{entry.room.cleanliness === 'CLEAN' ? 'Sạch' : 'Bẩn'}</span><span className={`room-status-label state-${!entry.room.active ? 'inactive' : entry.room.operationalStatus.toLowerCase()}`}>{!entry.room.active ? 'Ngừng phục vụ' : entry.room.operationalStatus === 'MAINTENANCE' ? 'Đang sửa chữa' : 'Đang phục vụ'}</span><span className={`room-status-label state-${entry.room.presence.toLowerCase()}`}>{badges.find(([key]) => key === entry.room.presence)?.[1]}</span><button disabled={busy} onClick={event => { const bounds = event.currentTarget.getBoundingClientRect(); setMenuPosition({ x: Math.max(8, Math.min(bounds.left, window.innerWidth - 280)), y: Math.max(8, Math.min(bounds.bottom, window.innerHeight - 420)) }); setShowStates(false); setSelected(entry); setMessage('') }}>Đổi trạng thái</button></article>)}</div></section>)}
    {selected && <><div className="context-dismiss" onClick={() => setSelected(null)} /><div className="room-context-menu" role="dialog" aria-label={`Thao tác phòng ${selected.room.number}`} style={{ left: Math.max(8, menuPosition.x), top: Math.max(8, menuPosition.y) }} onKeyDown={event => { if (event.key === 'Escape') setSelected(null) }}>
      <strong>Phòng {selected.room.number}</strong>{selected.room.presence !== 'VACANT' && !selected.hasActiveStay && <p role="alert">Phòng có trạng thái khách nhưng thiếu lượt check-in. Cần đối chiếu dữ liệu trước khi thanh toán.</p>}
      <button disabled={selected.room.presence !== 'VACANT' || selected.room.cleanliness !== 'CLEAN' || selected.bookingStatus === 'UNAVAILABLE'} onClick={() => { setStayAction({ room: selected, action: 'checkin' }); setSelected(null) }}>Check in</button>
      <button disabled={!selected.hasActiveStay} onClick={() => { setStayAction({ room: selected, action: 'checkout' }); setSelected(null) }}>Check out</button>
      <button disabled={!selected.hasActiveStay} onClick={() => { setStayAction({ room: selected, action: 'services' }); setSelected(null) }}>Thêm dịch vụ</button>
      <button onClick={() => { setStayAction({ room: selected, action: 'receipt' }); setSelected(null) }}>Xem bill gần nhất</button>
      <button autoFocus onClick={() => setShowStates(!showStates)} aria-expanded={showStates}>Đổi trạng thái phòng</button>
      {showStates && <fieldset><legend>Trạng thái</legend>{badges.filter(([key]) => key !== 'IN_SERVICE').map(([key, label]) => {
        const room = selected.room
        const vacant = room.presence === 'VACANT'
        const repair = room.operationalStatus === 'MAINTENANCE'
        const allowed = key === 'CLEAN' || key === 'DIRTY' ? true : key === 'MAINTENANCE' ? vacant && room.cleanliness === 'CLEAN' && !repair : !vacant && !repair && !(room.presence === 'OCCUPIED' && room.cleanliness === 'DIRTY' && key === 'OUT')
        return <label className="checkbox-label" key={key}><input type="checkbox" checked={matches(selected, key)} disabled={busy || !allowed || matches(selected, key)} onChange={() => clean(selected, key)} />{label}</label>
      })}</fieldset>}
      {message && <p role="alert">{message}</p>}
      <button disabled={busy} onClick={() => setSelected(null)}>Đóng</button>
    </div></>}
    {stayAction && <StayForm roomId={stayAction.room.room.id} version={stayAction.room.room.version} action={stayAction.action} onClose={() => setStayAction(null)} onSaved={() => { load().catch(error => setMessage(error.message)) }} />}
    {!visible.length && <p>Không có phòng phù hợp.</p>}
  </section>
}
