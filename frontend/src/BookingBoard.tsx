import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import BookingArrivalDialog from './BookingArrivalDialog'
import BookingReceiptView from './BookingReceipt'
import Dropdown from './Dropdown'
import Modal from './Modal'
import StayForm from './StayForm'
import { bookingRequest, hotelDate, toHotelInput } from './bookingApi'
import type { BookingReceipt } from './bookingApi'
import { readStayResponse } from './stayApi'
import { foldSearch } from './useLocalDirectory'
import './BookingBoard.css'

type Room = { id: number; number: string; type: string; active: boolean; occupied: boolean
  presence: string; cleanliness: string; operational_status: string }
type BoardEvent = { id: string; room_id: number; booking_id: number | null; code: string | null; guest_name: string | null
  starts_at: string; ends_at: string; displayed_end: string; status: 'HELD' | 'BOOKED' | 'CHECKED_IN' | 'CHECKED_OUT'
  deposit_received: boolean; overdue: boolean; stay_id: number | null }
type BoardData = { rooms: Room[]; events: BoardEvent[] }

const dayMs = 86_400_000
const timezone = 'Asia/Ho_Chi_Minh'
const hotelDay = (date: Date) => toHotelInput(date.toISOString()).slice(0, 10)
const midnight = (date: string) => Date.parse(date + 'T00:00:00+07:00')
const dayLabel = new Intl.DateTimeFormat('vi-VN', { timeZone: timezone, weekday: 'short', day: '2-digit', month: '2-digit' })
const timeLabel = new Intl.DateTimeFormat('vi-VN', { timeZone: timezone, hour: '2-digit', minute: '2-digit' })
const eventStatus = { HELD: 'Đang chờ cọc', BOOKED: 'Đã đặt', CHECKED_IN: 'Đã check in', CHECKED_OUT: 'Đã check out' }
const isOccupied = (room: Room) => room.occupied || room.presence !== 'VACANT'
const isVacant = (room: Room) => !isOccupied(room) && room.active && room.operational_status === 'IN_SERVICE'
const roomFilters = [
  ['ALL', 'Tổng phòng', () => true], ['OCCUPIED', 'Đang có khách', isOccupied],
  ['VACANT', 'Phòng trống', isVacant], ['DIRTY', 'Phòng bẩn', (room: Room) => room.cleanliness === 'DIRTY'],
  ['CLEAN', 'Phòng sạch', (room: Room) => room.cleanliness === 'CLEAN'],
] as const

function eventDescription(event: BoardEvent) {
  const out = event.status === 'CHECKED_OUT' ? 'Trả phòng' : 'Trả dự kiến'
  return `${event.guest_name ?? 'Khách đặt phòng'} · ${eventStatus[event.status]} · ${event.deposit_received ? 'Đã nhận cọc' : 'Chưa nhận cọc'}
Nhận phòng ${hotelDate(event.starts_at)} → ${out.toLowerCase()} ${hotelDate(event.ends_at)}${event.overdue ? ' · Quá giờ trả dự kiến' : ''}`
}

function layoutEvents(events: BoardEvent[], start: number, end: number) {
  const lanes: number[] = []
  return events.map(event => {
    const left = Math.max(start, Date.parse(event.starts_at))
    const right = Math.min(end, Date.parse(event.displayed_end))
    const available = lanes.findIndex(previousEnd => previousEnd <= left)
    const lane = available === -1 ? lanes.length : available
    lanes[lane] = right
    return { event, lane, left: (left - start) / (end - start) * 100, width: (right - left) / (end - start) * 100 }
  })
}

function turnovers(events: BoardEvent[]) {
  const switches: { id: string; previousId: string; at: number; description: string }[] = []
  for (let index = 1; index < events.length; index++) {
    const previous = events[index - 1], next = events[index]
    const out = Date.parse(previous.ends_at), arrival = Date.parse(next.starts_at)
    if (previous.overdue || out > arrival || hotelDay(new Date(out)) !== hotelDay(new Date(arrival))) continue
    switches.push({ id: next.id, previousId: previous.id, at: (out + arrival) / 2,
      description: `Đổi khách trong ngày: ${previous.guest_name ?? 'Khách trước'} trả ${timeLabel.format(out)} → Dọn phòng → ${next.guest_name ?? 'Khách sau'} nhận ${timeLabel.format(arrival)}` })
  }
  return switches
}

export default function BookingBoard({ onNew }: { onNew: () => void }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const revealRightEdge = useRef(false)
  const [canScrollUp, setCanScrollUp] = useState(false)
  const [canScrollDown, setCanScrollDown] = useState(false)
  const [from, setFrom] = useState(() => hotelDay(new Date()))
  const [days, setDays] = useState(7)
  const [query, setQuery] = useState('')
  const [type, setType] = useState('')
  const [roomFilter, setRoomFilter] = useState('ALL')
  const [eventFilter, setEventFilter] = useState('')
  const [depositFilter, setDepositFilter] = useState('')
  const [arrivalFilter, setArrivalFilter] = useState<'ALL' | 'ARRIVED' | 'DUE' | 'TOMORROW'>('ALL')
  const [showFilters, setShowFilters] = useState(false)
  const [revision, setRevision] = useState(0)
  const [state, setState] = useState<{ key: string; data?: BoardData; error?: string }>()
  const [selection, setSelection] = useState<BoardEvent>()
  const [checkout, setCheckout] = useState<BoardEvent>()
  const [arrival, setArrival] = useState<BookingReceipt>()
  const start = from ? midnight(from) : NaN
  const end = start + days * dayMs
  const key = `${from}/${days}/${revision}`
  const data = state?.key === key ? state.data : undefined
  const error = state?.key === key ? state.error : undefined
  const refresh = () => setRevision(value => value + 1)
  const shift = (offset: number) => setFrom(hotelDay(new Date(start + offset * dayMs)))

  useEffect(() => {
    if (!Number.isFinite(end)) return
    const controller = new AbortController()
    const params = new URLSearchParams({ from, to: hotelDay(new Date(end)) })
    Promise.resolve().then(async () => {
      controller.signal.throwIfAborted()
      const response = await readStayResponse(await fetch('/api/v1/reception/booking-board?' + params,
        { signal: controller.signal, cache: 'no-store' }), 'Không tải được bảng đặt phòng.')
      const data: BoardData = await response.json()
      if (!controller.signal.aborted) setState({ key, data })
    }).catch(failure => {
      if (!controller.signal.aborted) setState({ key, error: failure.message })
    })
    return () => controller.abort()
  }, [end, from, key])

  const eventsByRoom = useMemo(() => {
    const groups = new Map<number, BoardEvent[]>()
    for (const entry of data?.events ?? []) {
      const events = groups.get(entry.room_id)
      if (events) events.push(entry)
      else groups.set(entry.room_id, [entry])
    }
    return groups
  }, [data])
  const roomTypes = [...new Set(data?.rooms.map(room => room.type) ?? [])]
  const term = foldSearch(query.trim())
  const now = new Date()
  const today = hotelDay(now)
  const tomorrow = hotelDay(new Date(midnight(today) + dayMs))
  const arrivalDay = arrivalFilter === 'TOMORROW' ? tomorrow : today
  const arrivalStart = midnight(arrivalDay)

  function filterArrivals(filter: typeof arrivalFilter) {
    setArrivalFilter(filter)
    if (filter === 'ALL') return
    const date = filter === 'TOMORROW' ? tomorrow : today
    const at = midnight(date)
    if (!Number.isFinite(start) || at < start || at >= end) setFrom(date)
  }

  const visible = (data?.rooms ?? []).flatMap(room => {
    if ((type && type !== room.type) || !roomFilters.find(([id]) => id === roomFilter)?.[2](room)) return []
    const all = eventsByRoom.get(room.id) ?? []
    const changes = turnovers(all)
    const turnoverIds = new Set(changes.flatMap(entry => [entry.previousId, entry.id]))
    const roomMatches = foldSearch(`${room.number} ${room.type}`).includes(term)
    const events = all.filter(event =>
      (arrivalFilter === 'ALL' || (Date.parse(event.starts_at) >= arrivalStart
        && Date.parse(event.starts_at) < arrivalStart + dayMs
        && (arrivalFilter === 'ARRIVED' ? event.status === 'CHECKED_IN' || event.status === 'CHECKED_OUT'
          : event.status === 'BOOKED' && Date.parse(event.ends_at) > now.getTime())))
      && (!eventFilter || (eventFilter === 'TURNOVER' ? turnoverIds.has(event.id) : event.status === eventFilter))
      && (!depositFilter || (event.booking_id !== null && event.deposit_received === (depositFilter === 'RECEIVED')))
      && (roomMatches || foldSearch(`${event.code ?? ''} ${event.guest_name ?? ''}`).includes(term)))
    return events.length || (roomMatches && !eventFilter && !depositFilter && arrivalFilter === 'ALL') ? [{ room, changes, events }] : []
  })
  const dates = Number.isFinite(start) ? Array.from({ length: days }, (_, index) => new Date(start + index * dayMs)) : []
  const todayColumn = Math.floor((midnight(today) - start) / dayMs)

  const activeFilters = [type, eventFilter, depositFilter].filter(Boolean).length

  const hasVisibleRooms = visible.length > 0
  useEffect(() => {
    const board = scrollRef.current
    if (!board) return
    const viewport = board.parentElement
    const header = board.querySelector('.booking-board-dates')
    const grid = board.querySelector('.booking-board-grid')
    const firstRows = [...board.querySelectorAll('.booking-board-row')].slice(0, 10)
    if (!viewport || !header || !grid) return

    const syncScroll = () => {
      setCanScrollUp(board.scrollTop > 1)
      setCanScrollDown(board.scrollTop < board.scrollHeight - board.clientHeight - 1)
    }
    const syncSize = () => {
      const gutter = Math.max(0, board.offsetWidth - board.clientWidth - 2)
      const horizontalBar = Math.max(0, board.offsetHeight - board.clientHeight - 2)
      const height = firstRows.reduce((total, row) => total + row.getBoundingClientRect().height,
        header.getBoundingClientRect().height)
      viewport.style.setProperty('--board-scrollbar', `${gutter}px`)
      viewport.style.setProperty('--board-horizontal-scrollbar', `${horizontalBar}px`)
      viewport.style.setProperty('--board-view-height', `${height + horizontalBar + 2}px`)
      syncScroll()
    }
    if (revealRightEdge.current) {
      board.scrollLeft = board.scrollWidth - board.clientWidth
      revealRightEdge.current = false
    }
    const resize = new ResizeObserver(syncSize)
    for (const element of [board, grid, header, ...firstRows]) resize.observe(element)
    board.addEventListener('scroll', syncScroll, { passive: true })
    syncSize()
    return () => {
      resize.disconnect()
      board.removeEventListener('scroll', syncScroll)
    }
  }, [key, visible.length])

  function scrollRooms(direction: number) {
    const board = scrollRef.current
    if (!board) return
    const header = board.querySelector('.booking-board-dates')?.getBoundingClientRect().height ?? 0
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    board.scrollBy({ top: direction * Math.max(0, board.clientHeight - header), behavior })
  }

  function scrollBoard(direction: number) {
    const board = scrollRef.current
    if (!board) return
    const remaining = direction < 0 ? board.scrollLeft : board.scrollWidth - board.clientWidth - board.scrollLeft
    if (remaining <= 1) {
      const offset = direction * (days - 1)
      revealRightEdge.current = direction < 0
      setArrivalFilter('ALL')
      shift(offset)
      return
    }
    const roomWidth = board.querySelector('.booking-board-corner')?.getBoundingClientRect().width ?? 0
    const dayWidth = (board.scrollWidth - roomWidth) / days
    const visibleWidth = board.clientWidth - roomWidth
    const step = Math.max(0, visibleWidth - dayWidth / 2)
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    board.scrollBy({ left: direction * step, behavior: reducedMotion ? 'auto' : 'smooth' })
  }

  return <section id="content" className="management-content booking-board">
    <div className="booking-board-heading">
      <h1>Bảng đặt phòng</h1>
      <div className="booking-board-navigation" role="group" aria-label="Khoảng ngày">
        <button type="button" disabled={!from} aria-label="Khoảng trước" onClick={() => shift(-days)}>‹</button>
        <button type="button" onClick={() => setFrom(today)}>Hôm nay</button>
        <button type="button" disabled={!from} aria-label="Khoảng sau" onClick={() => shift(days)}>›</button>
        <label className="sr-only" htmlFor="booking-board-from">Từ ngày</label>
        <input id="booking-board-from" type="date" value={from} onChange={event => setFrom(event.target.value)} />
        <Dropdown aria-label="Số ngày hiển thị" value={days} onChange={event => setDays(Number(event.target.value))}>
          <option value="7">7 ngày</option><option value="14">14 ngày</option><option value="31">31 ngày</option>
        </Dropdown>
      </div>
      <div className="booking-board-actions">
        <button className="primary" type="button" onClick={onNew}>Đặt phòng mới</button>
        <button type="button" onClick={refresh}>Tải lại</button>
      </div>
    </div>
    <div className="booking-board-summary" role="group" aria-label="Tình trạng phòng hiện tại">
      {roomFilters.map(([id, label, predicate]) => <button type="button" key={id} aria-pressed={roomFilter === id}
        onClick={() => setRoomFilter(current => current === id ? 'ALL' : id)}>
        <strong>{data ? data.rooms.filter(predicate).length : '—'}</strong><span>{label}</span>
      </button>)}
    </div>
    <div className="booking-board-quick">
      <div className="status-badges" role="group" aria-label="Lọc theo ngày nhận phòng">
        {([
          ['ALL', 'Tất cả ngày nhận'], ['ARRIVED', 'Đã nhận hôm nay'],
          ['DUE', 'Sẽ nhận hôm nay'], ['TOMORROW', 'Sẽ nhận ngày mai'],
        ] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={arrivalFilter === id}
          onClick={() => filterArrivals(id)}>{label}</button>)}
      </div>
      <div className="booking-board-search">
        <input type="search" aria-label="Tìm phòng, khách hoặc mã phiếu" placeholder="Tìm phòng, khách, mã phiếu"
          value={query} onChange={event => setQuery(event.target.value)} />
        <button type="button" aria-haspopup="dialog" onClick={() => setShowFilters(true)}>
          Bộ lọc{activeFilters > 0 && ` (${activeFilters})`}
        </button>
      </div>
    </div>
    {showFilters && <Modal title="Bộ lọc bảng đặt phòng" busy={false} onClose={() => setShowFilters(false)}>
      <div className="booking-board-filters">
      <label>Loại phòng<Dropdown value={type} onChange={event => setType(event.target.value)}>
        <option value="">Tất cả loại phòng</option>{roomTypes.map(name => <option key={name} value={name}>{name}</option>)}
      </Dropdown></label>
      <label>Trạng thái đặt phòng<Dropdown value={eventFilter} onChange={event => setEventFilter(event.target.value)}>
        <option value="">Tất cả trạng thái</option>{Object.entries(eventStatus).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        <option value="TURNOVER">Đổi khách trong ngày</option>
      </Dropdown></label>
      <label>Tiền cọc<Dropdown value={depositFilter} onChange={event => setDepositFilter(event.target.value)}>
        <option value="">Tất cả tiền cọc</option><option value="RECEIVED">Đã nhận cọc</option><option value="PENDING">Chưa nhận cọc</option>
      </Dropdown></label>
    </div>
      <div className="booking-board-actions booking-board-filter-actions">
        <button type="button" onClick={() => { setType(''); setEventFilter(''); setDepositFilter('') }}>Xóa bộ lọc</button>
        <button type="button" className="primary" onClick={() => setShowFilters(false)}>Xong</button>
      </div>
    </Modal>}
    {!from && <p>Chọn ngày bắt đầu để xem lịch.</p>}
    {error && <p role="alert">{error}</p>}
    {from && !data && !error && <p role="status">Đang tải bảng đặt phòng…</p>}
    {data && !visible.length && <p>Không có phòng phù hợp với bộ lọc.</p>}
    {data && hasVisibleRooms && <div className="booking-board-viewport">
      <button type="button" className="booking-board-edge booking-board-edge-left" aria-label="Cuộn trái"
        title="Cuộn trái hoặc xem khoảng ngày trước" onClick={() => scrollBoard(-1)}><span aria-hidden="true">‹</span></button>
      <button type="button" className="booking-board-edge booking-board-edge-right" aria-label="Cuộn phải"
        title="Cuộn phải hoặc xem khoảng ngày sau" onClick={() => scrollBoard(1)}><span aria-hidden="true">›</span></button>
      <button type="button" className="booking-board-edge booking-board-edge-up" aria-label="Cuộn lên"
        disabled={!canScrollUp} onClick={() => scrollRooms(-1)}><span aria-hidden="true">↑</span></button>
      <button type="button" className="booking-board-edge booking-board-edge-down" aria-label="Cuộn xuống"
        disabled={!canScrollDown} onClick={() => scrollRooms(1)}><span aria-hidden="true">↓</span></button>
      <div ref={scrollRef} className="booking-board-scroll" tabIndex={0} role="region" aria-label="Lịch đặt phòng theo ngày">
      <div className="booking-board-grid" style={{ '--days': days } as CSSProperties}>
        <div className="booking-board-dates">
          <div className="booking-board-room booking-board-corner">Số phòng / Loại phòng</div>
          {dates.map(date => <div key={date.getTime()} className={hotelDay(date) === today ? 'is-today' : undefined}>
            {dayLabel.format(date)}{hotelDay(date) === today && <small>Hôm nay</small>}
          </div>)}
        </div>
        {visible.map(({ room, changes, events }) => {
          const bars = layoutEvents(events, start, end)
          const lanes = Math.max(1, ...bars.map(bar => bar.lane + 1))
          const visibleIds = new Set(events.map(event => event.id))
          return <div className="booking-board-row" key={room.id}>
            <div className="booking-board-room">
              <strong>{room.number}</strong><span>{room.type}</span>
              {!room.active || room.operational_status !== 'IN_SERVICE' ? <small>Ngừng phục vụ / bảo trì</small>
                : room.cleanliness === 'DIRTY' ? <small className="booking-board-dirty">Cần dọn</small> : null}
            </div>
            <div className="booking-board-track" style={{ '--lanes': lanes } as CSSProperties}>
              {todayColumn >= 0 && todayColumn < days && <div className="booking-board-today"
                style={{ left: `${todayColumn / days * 100}%`, width: `${100 / days}%` }} />}
              {bars.map(({ event, left, width, lane }) => <button key={event.id} type="button" data-status={event.status}
                className="booking-board-event" style={{ left: `${left}%`, width: `${width}%`, top: 6 + lane * 32 }}
                title={eventDescription(event)} aria-label={`Phòng ${room.number}. ${eventDescription(event)}`}
                onClick={() => setSelection(event)}>
                <strong>{event.guest_name ?? 'Khách đặt phòng'}</strong>
                <span> · CI {timeLabel.format(new Date(event.starts_at))} · CO {timeLabel.format(new Date(event.ends_at))}</span>
                {event.overdue && <span> · Quá giờ</span>}
              </button>)}
              {changes.filter(entry => visibleIds.has(entry.id) || (eventFilter === 'TURNOVER' && visibleIds.has(entry.previousId))).map(entry =>
                <span key={entry.id} tabIndex={0} className="booking-board-turnover"
                  style={{ left: `${Math.max(0, Math.min(100, (entry.at - start) / (end - start) * 100))}%` }}
                  title={entry.description} aria-label={entry.description}>↔
                  <span className="booking-board-turnover-tip" aria-hidden="true">{entry.description}</span>
                </span>)}
            </div>
          </div>
        })}
      </div>
      </div>
    </div>}
    <div className="booking-board-legend" role="group" aria-label="Lọc nhanh theo trạng thái lịch">
      {[...Object.entries(eventStatus), ['TURNOVER', 'Đổi khách trong ngày']].map(([value, label]) =>
        <button key={value} type="button" aria-pressed={eventFilter === value}
          onClick={() => setEventFilter(current => current === value ? '' : value)}>
          <i data-status={value} aria-hidden="true" />{label}
        </button>)}
    </div>
    {selection && <BoardDetails key={selection.id} event={selection} onClose={() => setSelection(undefined)}
      onCheckIn={receipt => { setSelection(undefined); setArrival(receipt) }}
      onCheckout={() => { setCheckout(selection); setSelection(undefined) }} />}
    {arrival && <BookingArrivalDialog receipt={arrival} onClose={() => setArrival(undefined)} onSaved={refresh} />}
    {checkout?.stay_id != null && <StayForm roomId={checkout.room_id} expectedStayId={checkout.stay_id} version={0} action="checkout"
      onClose={() => setCheckout(undefined)} onSaved={refresh} />}
  </section>
}

function BoardDetails({ event, onClose, onCheckIn, onCheckout }: {
  event: BoardEvent; onClose: () => void; onCheckIn: (receipt: BookingReceipt) => void; onCheckout: () => void
}) {
  const [receipt, setReceipt] = useState<BookingReceipt>()
  const [error, setError] = useState('')
  useEffect(() => {
    if (event.booking_id === null) return
    let active = true
    bookingRequest<BookingReceipt>('/reception/bookings/' + event.booking_id)
      .then(data => { if (active) setReceipt(data) })
      .catch(failure => { if (active) setError(failure.message) })
    return () => { active = false }
  }, [event.booking_id])
  const today = hotelDay(new Date())
  const canCheckIn = receipt?.status === 'CONFIRMED' && receipt.rooms.some(room =>
    !room.checked_in && hotelDay(new Date(room.starts_at)) === today && Date.parse(room.ends_at) > Date.now())
  return <Modal title={event.booking_id === null ? 'Chi tiết lượt lưu trú' : 'Chi tiết phiếu đặt phòng'} wide busy={false} onClose={onClose}>
    <p className="booking-board-details-time">{eventDescription(event)}</p>
    {error && <p role="alert">{error}</p>}
    {event.booking_id !== null && !receipt && !error && <p role="status">Đang tải phiếu…</p>}
    {receipt && <BookingReceiptView receipt={receipt} />}
    <div className="booking-actions">
      {receipt && canCheckIn && <button type="button" className="primary" onClick={() => onCheckIn(receipt)}>Check in</button>}
      {event.status === 'CHECKED_IN' && event.stay_id != null && <button type="button" className="primary" onClick={onCheckout}>Check out</button>}
    </div>
  </Modal>
}
