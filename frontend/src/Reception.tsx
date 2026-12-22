import StayForm from './StayForm'
import GroupCheckIn from './GroupCheckIn'
import GroupCheckout from './GroupCheckout'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { compareFloors } from './floorOrder'
export type RoomState = { room: { id: number; number: string; version: number; cleanliness: string; operationalStatus: string; active: boolean; presence: string; floor: { id: number; name: string; sortOrder: number }; roomType: { name: string; active: boolean } }; bookingStatus: string; hasActiveStay: boolean; stayGroupId: string | null }
function canCheckIn({ room, bookingStatus, hasActiveStay }: RoomState) {
  return room.presence === 'VACANT' && room.cleanliness === 'CLEAN' &&
    bookingStatus === 'AVAILABLE' && !hasActiveStay
}

export default function Reception() {
  const [stayAction, setStayAction] = useState<{ room: RoomState; action: string } | null>(null)
  const [groupCheckIn, setGroupCheckIn] = useState(false)
  const [rooms, setRooms] = useState<RoomState[]>([])
  const [filters, setFilters] = useState<string[]>([])
  const [menuPosition, setMenuPosition] = useState({ x: 0, y: 0 })
  const menuRef = useRef<HTMLDivElement>(null)
  const [showStates, setShowStates] = useState(false)
  const [selected, setSelected] = useState<RoomState | null>(null)
  const [query, setQuery] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  function openRoomMenu(entry: RoomState, x: number, y: number) {
    setMenuPosition({ x, y })
    setShowStates(false)
    setSelected(entry)
    setMessage('')
  }

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    const viewport = window.visualViewport
    const gap = 8
    function placeMenu() {
      if (!menu) return
      const left = viewport?.offsetLeft ?? 0
      const top = viewport?.offsetTop ?? 0
      const width = viewport?.width ?? document.documentElement.clientWidth
      const height = viewport?.height ?? window.innerHeight
      menu.style.maxWidth = `${width - gap * 2}px`
      menu.style.maxHeight = `${height - gap * 2}px`
      const bounds = menu.getBoundingClientRect()
      menu.style.left = `${Math.max(left + gap, Math.min(menuPosition.x, left + width - bounds.width - gap))}px`
      menu.style.top = `${Math.max(top + gap, Math.min(menuPosition.y, top + height - bounds.height - gap))}px`
    }
    placeMenu()
    const observer = new ResizeObserver(placeMenu)
    observer.observe(menu)
    window.addEventListener('resize', placeMenu)
    viewport?.addEventListener('resize', placeMenu)
    viewport?.addEventListener('scroll', placeMenu)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', placeMenu)
      viewport?.removeEventListener('resize', placeMenu)
      viewport?.removeEventListener('scroll', placeMenu)
    }
  }, [selected, menuPosition])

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
  const groupId = stayAction?.action === 'checkout' ? stayAction.room.stayGroupId : null
  function refreshBoard() {
    load().catch(error => setMessage(error.message))
  }
  const visible = rooms.filter(entry => filters.every(key => matches(entry, key)) && `${entry.room.number} ${entry.room.roomType.name} ${entry.room.floor.name}`.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi')))
  const floors = [...new Map(visible.map(({ room }) => [room.floor.id, room.floor])).values()].sort(compareFloors)
  return <section id="content" className="management-content"><h1>Sơ đồ phòng lễ tân</h1>
    {message && <p role="status">{message}</p>}

    <div className="board-filters"><label>Tìm phòng<input value={query} onChange={event => setQuery(event.target.value)} /></label>
    <button disabled={busy} onClick={() => load().catch(error => setMessage(error.message))}>Tải lại</button>
    <button className="primary" disabled={busy} onClick={() => setGroupCheckIn(true)}>Check in khách đoàn</button></div>
    <div className="status-badges" aria-label="Lọc trạng thái phòng"><span>Trạng thái</span><button aria-pressed={!filters.length} onClick={() => setFilters([])}>Tất cả</button>{badges.map(([key, label]) => <button key={key} className={`status-badge state-${key.toLowerCase()}`} aria-pressed={filters.includes(key)} onClick={() => setFilters(current => current.includes(key) ? current.filter(value => value !== key) : [...current, key])}>{label}</button>)}</div>
    {floors.map(floor => <section className="floor-section" key={floor.id}>
      <h2>{floor.name}</h2>
      <div className="room-board">
        {visible.filter(entry => entry.room.floor.id === floor.id)
          .sort((a, b) => a.room.number.localeCompare(b.room.number, 'vi', { numeric: true }))
          .map(entry => {
            const { room } = entry
            const state = !room.active ? 'inactive' : room.operationalStatus === 'MAINTENANCE' ? 'maintenance'
              : (room.presence === 'VACANT' ? room.cleanliness : room.presence).toLowerCase()
            return <button type="button" key={room.id} className={`room-tile state-${state}`}
              disabled={busy} aria-haspopup="dialog" aria-expanded={selected?.room.id === room.id}
              onClick={event => {
                const bounds = event.currentTarget.getBoundingClientRect()
                openRoomMenu(entry, bounds.left, bounds.bottom)
              }}>
              <strong>{room.number}</strong>
              <span>{room.roomType.name}</span>
              <span className={`room-status-label state-${room.cleanliness.toLowerCase()}`}>{room.cleanliness === 'CLEAN' ? 'Sạch' : 'Bẩn'}</span>
              <span className={`room-status-label state-${!room.active ? 'inactive' : room.operationalStatus.toLowerCase()}`}>
                {!room.active ? 'Ngừng phục vụ' : room.operationalStatus === 'MAINTENANCE' ? 'Đang sửa chữa' : 'Đang phục vụ'}
              </span>
              {room.presence !== 'VACANT' && <span className={`room-status-label state-${room.presence.toLowerCase()}`}>
                {badges.find(([key]) => key === room.presence)?.[1]}
              </span>}
            </button>
          })}
      </div>
    </section>)}
    {selected && createPortal(<><div className="context-dismiss" onClick={() => setSelected(null)} /><div ref={menuRef} className="room-context-menu" role="dialog" aria-label={`Thao tác phòng ${selected.room.number}`} onKeyDown={event => { if (event.key === 'Escape') setSelected(null) }}>
      <strong>Phòng {selected.room.number}</strong>{selected.room.presence !== 'VACANT' && !selected.hasActiveStay && <p role="alert">Phòng có trạng thái khách nhưng thiếu lượt check-in. Cần đối chiếu dữ liệu trước khi thanh toán.</p>}
      <button disabled={!canCheckIn(selected)} onClick={() => { setStayAction({ room: selected, action: 'checkin' }); setSelected(null) }}>Check in</button>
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
    </div></>, document.body)}
    {groupCheckIn && <GroupCheckIn onClose={() => setGroupCheckIn(false)} onSaved={count => {
      setGroupCheckIn(false)
      setMessage(`Đã check in ${count} phòng cho khách đoàn.`)
      refreshBoard()
    }} />}
    {stayAction && groupId && <GroupCheckout groupId={groupId} roomId={stayAction.room.room.id}
      onClose={() => setStayAction(null)} onSaved={count => {
        setMessage(`Đã thanh toán và check out ${count} phòng.`)
        refreshBoard()
      }} />}
    {stayAction && !groupId && <StayForm roomId={stayAction.room.room.id} version={stayAction.room.room.version} action={stayAction.action} onClose={() => setStayAction(null)} onSaved={refreshBoard} />}
    {!visible.length && <p>Không có phòng phù hợp.</p>}
  </section>
}
