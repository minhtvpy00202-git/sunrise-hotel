import { hotelDate } from './bookingApi'
import StayForm from './StayForm'
import PendingGuestDetails from './PendingGuestDetails'
import GroupCheckIn from './GroupCheckIn'
import GroupCheckout from './GroupCheckout'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { createPortal } from 'react-dom'
import { compareFloors } from './floorOrder'
export type RoomState = { room: { id: number; number: string; version: number; cleanliness: string; operationalStatus: string; active: boolean; presence: string; floor: { id: number; name: string; sortOrder: number }; roomType: { name: string } }; bookingStatus: string; hasActiveStay: boolean; stayGroupId: string | null; checkedIn?: string | null; expectedOut?: string | null }
function positionStayTooltip(event: React.SyntheticEvent<HTMLButtonElement>) {
  const tile = event.currentTarget
  const bounds = tile.getBoundingClientRect()
  const rightSpace = document.documentElement.clientWidth - bounds.right
  tile.dataset.tooltipSide = rightSpace >= 240 || rightSpace >= bounds.left ? 'right' : 'left'
  tile.style.setProperty('--stay-tooltip-space', `${Math.max(rightSpace, bounds.left) - 12}px`)
}

function canCheckIn({ room, bookingStatus, hasActiveStay }: RoomState) {
  return room.presence === 'VACANT' && room.cleanliness === 'CLEAN' &&
    bookingStatus === 'AVAILABLE' && !hasActiveStay
}

const statusGroups: Record<string, string> = {
  OCCUPIED: 'presence', OUT: 'presence', VACANT: 'presence',
  CLEAN: 'cleanliness', DIRTY: 'cleanliness',
  MAINTENANCE: 'operation', IN_SERVICE: 'operation',
}

export default function Reception({ cachedRooms, onRoomsLoaded, housekeepingOnly }: {
  housekeepingOnly: boolean; cachedRooms: RoomState[] | null; onRoomsLoaded: Dispatch<SetStateAction<RoomState[] | null>>
}) {
  const [stayAction, setStayAction] = useState<{ room: RoomState; action: string } | null>(null)
  const [pendingGuests, setPendingGuests] = useState(false)
  const [groupCheckIn, setGroupCheckIn] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const request = useRef<{ url: string; pending: Promise<void>; controller: AbortController } | null>(null)
  const mounted = useRef(false)
  const [filters, setFilters] = useState<string[]>([])
  const [menuPosition, setMenuPosition] = useState({ x: 0, y: 0, atPointer: false })
  const menuRef = useRef<HTMLDivElement>(null)
  const [showStates, setShowStates] = useState(false)
  const [selected, setSelected] = useState<RoomState | null>(null)
  const [query, setQuery] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  function openRoomMenu(entry: RoomState, x: number, y: number, atPointer: boolean) {
    setMenuPosition({ x, y, atPointer })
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
      const maxWidth = menuPosition.atPointer ? left + width - menuPosition.x : width - gap * 2
      menu.style.maxWidth = `${Math.max(0, maxWidth)}px`
      menu.style.maxHeight = `${Math.max(0, height - gap * 2)}px`
      const bounds = menu.getBoundingClientRect()
      const menuLeft = menuPosition.atPointer
        ? menuPosition.x
        : Math.max(left + gap, Math.min(menuPosition.x, left + width - bounds.width - gap))
      const minTop = menuPosition.atPointer ? top : top + gap
      menu.style.left = `${menuLeft}px`
      menu.style.top = `${Math.max(minTop, Math.min(menuPosition.y, top + height - bounds.height - gap))}px`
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
  }, [selected, menuPosition, showStates])

  const load = useCallback(() => {
    const url = '/api/v1/reception/board'
    if (request.current?.url === url) return request.current.pending
    request.current?.controller.abort()
    const controller = new AbortController()
    setLoading(true)
    setLoadError('')
    const pending = Promise.resolve().then(() => {
      controller.signal.throwIfAborted()
      return fetch(url, { signal: controller.signal })
    }).then(async response => {
      if (!response.ok) throw new Error('Không tải được sơ đồ phòng.')
      const rooms: RoomState[] = await response.json()
      if (!controller.signal.aborted && mounted.current) onRoomsLoaded(rooms)
    }).catch(() => {
      if (!controller.signal.aborted && mounted.current) setLoadError('Không tải được sơ đồ phòng. Hãy bấm Tải lại để thử lại.')
    }).finally(() => {
      if (request.current?.controller !== controller) return
      request.current = null
      if (mounted.current) setLoading(false)
    })
    request.current = { url, pending, controller }
    return pending
  }, [onRoomsLoaded])
  useEffect(() => {
    mounted.current = true
    void load()
    return () => { mounted.current = false }
  }, [load])
  const [toast, setToast] = useState(false)
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(false), 3000)
    return () => window.clearTimeout(timer)
  }, [toast])

  async function clean(entry: RoomState, status: string) {
    if (busy) return
    setBusy(true)
    setToast(false)
    setMessage('')
    try {
      const token = await fetch('/api/v1/session/csrf')
      if (!token.ok) throw new Error('Không lấy được phiên bảo mật.')
      const csrf = await token.json()
      const response = await fetch(`/api/v1/reception/rooms/${entry.room.id}/status`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', [csrf.headerName]: csrf.token },
        body: JSON.stringify({ status, version: entry.room.version }),
      })
      if (!response.ok) { const problem = await response.json().catch(() => null); throw new Error(problem?.detail ?? 'Chưa cập nhật được. Hãy tải lại sơ đồ.') }
      const { bookingStatus, ...state }: Pick<RoomState['room'], 'cleanliness' | 'presence' | 'operationalStatus' | 'version'>
        & Pick<RoomState, 'bookingStatus'> = await response.json()
      const update = (current: RoomState): RoomState => current.room.id === entry.room.id
        ? { ...current, bookingStatus, room: { ...current.room, ...state } } : current
      onRoomsLoaded(current => current?.map(update) ?? null)
      setSelected(current => current && update(current))
      void load()
      setToast(true)
    } catch (error) { setMessage((error as Error).message) } finally { setBusy(false) }
  }
  const badges = [['OCCUPIED', 'Đang có khách'], ['OUT', 'Khách ra ngoài'], ['DIRTY', 'Cần dọn'], ['CLEAN', 'Sạch'], ['MAINTENANCE', 'Đang sửa chữa'], ['IN_SERVICE', 'Không bảo trì']] as const
  const boardBadges = housekeepingOnly
    ? [['OCCUPIED', 'Khách trong phòng'], ['OUT', 'Khách ra ngoài'], ['VACANT', 'Phòng trống'], ['DIRTY', 'Bẩn / Cần dọn'], ['CLEAN', 'Sạch']]
    : badges
  function toggleFilter(key: string) {
    setFilters(current => {
      const otherGroups = current.filter(value => statusGroups[value] !== statusGroups[key])
      return current.includes(key) ? otherGroups : [...otherGroups, key]
    })
  }
  const groupId = stayAction?.action === 'checkout' ? stayAction.room.stayGroupId : null
  function refreshBoard() { void load() }
  const term = query.toLowerCase()
  const visible = (cachedRooms ?? []).filter(({ room }) =>
    `${room.number} ${room.roomType.name} ${room.floor.name}`.toLowerCase().includes(term)
    && filters.every(key => key === ({
      presence: room.presence, cleanliness: room.cleanliness, operation: room.operationalStatus,
    })[statusGroups[key] as 'presence' | 'cleanliness' | 'operation']))
  const floors = [...new Map(visible.map(({ room }) => [room.floor.id, room.floor])).values()].sort(compareFloors)
  return <section id="content" className="management-content reception-board">
    {toast && createPortal(<div className="room-status-toast" role="status">Đã đổi trạng thái thành công</div>, document.body)}
    {loading && createPortal(<div className="board-loading-window" role="status">
      <span className="board-loading-indicator" aria-hidden="true" />
      {cachedRooms === null ? 'Đang tải sơ đồ phòng…' : 'Đang cập nhật sơ đồ phòng…'}
    </div>, document.body)}

    <div className="reception-controls">
      <h1>{housekeepingOnly ? 'Sơ đồ buồng phòng' : 'Sơ đồ phòng lễ tân'}</h1>
      <div className="board-filters">
        <label>Tìm phòng<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <div className="reception-actions">
          <button disabled={busy || loading} onClick={refreshBoard}>Tải lại</button>
          {!housekeepingOnly && <button type="button" onClick={() => setPendingGuests(true)}>Thông tin khách còn thiếu</button>}
          {!housekeepingOnly && <button className="primary" disabled={busy} onClick={() => setGroupCheckIn(true)}>Check in khách đoàn</button>}
        </div>
      </div>
      <div className="status-badges" role="group" aria-label="Lọc trạng thái phòng"><span>Trạng thái</span><button aria-pressed={!filters.length} onClick={() => setFilters([])}>Tất cả</button>{boardBadges.map(([key, label]) => <button key={key} className={`status-badge state-${key.toLowerCase()}`} aria-pressed={filters.includes(key)} onClick={() => toggleFilter(key)}>{label}</button>)}</div>
      {message && <p role="status">{message}</p>}
      {loadError && <p role="alert">{loadError}</p>}
    </div>
    <div className="reception-floor-plan" role="region" aria-label="Sơ đồ phòng theo tầng" tabIndex={0}>
    {floors.map(floor => <section className="floor-section" key={floor.id}>
      <h2>{floor.name}</h2>
      <div className="room-board">
        {visible.filter(entry => entry.room.floor.id === floor.id)
          .sort((a, b) => a.room.number.localeCompare(b.room.number, 'vi', { numeric: true }))
          .map(entry => {
            const { room } = entry
            const state = !room.active ? 'inactive' : room.operationalStatus === 'MAINTENANCE' ? 'maintenance'
              : (room.presence === 'VACANT' ? room.cleanliness : room.presence).toLowerCase()
            const stayTiming = entry.hasActiveStay && entry.checkedIn && entry.expectedOut
              ? { checkIn: hotelDate(entry.checkedIn), checkOut: hotelDate(entry.expectedOut) } : undefined
            return <button type="button" key={room.id} className={`room-tile state-${state}`}
              aria-describedby={stayTiming ? `room-stay-time-${room.id}` : undefined}
              onPointerEnter={stayTiming ? positionStayTooltip : undefined}
              onFocus={stayTiming ? positionStayTooltip : undefined}
              disabled={busy || loading} aria-haspopup="dialog" aria-expanded={selected?.room.id === room.id}
              onClick={event => {
                if (event.detail > 0) {
                  openRoomMenu(entry, event.clientX, event.clientY, true)
                  return
                }
                const bounds = event.currentTarget.getBoundingClientRect()
                openRoomMenu(entry, bounds.left, bounds.bottom, false)
              }}>
              <strong>{room.number}</strong>
              {stayTiming && <span className="room-stay-tooltip" role="tooltip" id={`room-stay-time-${room.id}`}>
                <strong>Check in</strong>
                <em className="room-stay-tooltip-time">{stayTiming.checkIn}</em>
                <strong>Check out dự kiến</strong>
                <span className="room-stay-tooltip-time">{stayTiming.checkOut}</span>
              </span>}
              <span>{room.roomType.name}</span>
              {housekeepingOnly ? <>
                <span className="room-status-label">{room.presence === 'OUT' ? 'Khách ra ngoài' : room.presence === 'OCCUPIED' ? 'Khách trong phòng' : 'Phòng trống'}</span>
                <span className="room-status-label">{room.cleanliness === 'CLEAN' ? 'Sạch' : room.presence === 'OUT' ? 'Cần dọn' : 'Bẩn'}</span>
              </> : <>
              <span className={`room-status-label state-${room.cleanliness.toLowerCase()}`}>{room.cleanliness === 'CLEAN' ? 'Sạch' : 'Bẩn'}</span>
              <span className={`room-status-label state-${!room.active ? 'inactive' : room.operationalStatus.toLowerCase()}`}>
                {!room.active ? 'Ngừng phục vụ' : room.operationalStatus === 'MAINTENANCE' ? 'Đang sửa chữa' : 'Không bảo trì'}
              </span>
              {room.presence !== 'VACANT' && <span className={`room-status-label state-${room.presence.toLowerCase()}`}>
                {badges.find(([key]) => key === room.presence)?.[1]}
              </span>}
              </>}
            </button>
          })}
      </div>
    </section>)}
    {!loading && !loadError && !visible.length && <p>Không có phòng phù hợp.</p>}
    </div>
    {selected && createPortal(<><div className="context-dismiss" onClick={() => { if (!busy) setSelected(null) }} /><div ref={menuRef} className="room-context-menu" role="dialog" aria-label={`Thao tác phòng ${selected.room.number}`} onKeyDown={event => { if (event.key === 'Escape' && !busy) setSelected(null) }}>
      <strong>Phòng {selected.room.number}</strong>{!housekeepingOnly && selected.room.presence !== 'VACANT' && !selected.hasActiveStay && <p role="alert">Phòng có trạng thái khách nhưng thiếu lượt check-in. Cần đối chiếu dữ liệu trước khi thanh toán.</p>}
      {busy ? <p role="status">Đang cập nhật trạng thái phòng…</p> : housekeepingOnly ? (
        selected.room.active && selected.room.operationalStatus === 'IN_SERVICE' && selected.room.cleanliness === 'DIRTY'
          ? <button autoFocus onClick={() => clean(selected, 'CLEAN')}>Đã dọn xong</button>
          : <p>Phòng hiện không cần xác nhận dọn.</p>
      ) : <>
        {canCheckIn(selected) && <button onClick={() => { setStayAction({ room: selected, action: 'checkin' }); setSelected(null) }}>Check in</button>}
        {selected.hasActiveStay && <>
          <button onClick={() => { setStayAction({ room: selected, action: 'checkout' }); setSelected(null) }}>Check out</button>
          <button onClick={() => { setStayAction({ room: selected, action: 'services' }); setSelected(null) }}>Thêm dịch vụ</button>
        </>}
        <button onClick={() => { setStayAction({ room: selected, action: 'receipt' }); setSelected(null) }}>Xem bill gần nhất</button>
        <button autoFocus onClick={() => setShowStates(!showStates)} aria-expanded={showStates}>Đổi trạng thái phòng</button>
        {showStates && <fieldset className="room-menu-states"><legend>Trạng thái</legend>{badges.filter(([key]) => key !== 'IN_SERVICE').map(([key, label]) => {
          const room = selected.room
          const vacant = room.presence === 'VACANT'
          const repair = room.operationalStatus === 'MAINTENANCE'
          const allowed = key === 'CLEAN' || key === 'DIRTY' ? true : key === 'MAINTENANCE' ? vacant && room.cleanliness === 'CLEAN' && !repair : !vacant && !repair && !(room.presence === 'OCCUPIED' && room.cleanliness === 'DIRTY' && key === 'OUT')
          const checked = [room.presence, room.cleanliness, room.operationalStatus].includes(key)
          if (!allowed || (checked && !repair)) return null
          return <label className="checkbox-label" key={key}><input type="checkbox" checked={checked} onChange={() => clean(selected, key)} />{label}</label>
        })}</fieldset>}
      </>}
      {message && <p role="alert">{message}</p>}
    </div></>, document.body)}
    {pendingGuests && <PendingGuestDetails onClose={() => setPendingGuests(false)} onSaved={refreshBoard} />}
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
  </section>
}
