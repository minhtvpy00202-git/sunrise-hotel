import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import BookingOrders from './BookingOrders'
import BookingReceiptView from './BookingReceipt'
import PublicRoomDetails, { roomPhotoUrl } from './PublicRoomDetails'
import BookingPublication from './BookingPublication'
import Modal from './Modal'
import MoneyInput from './MoneyInput'
import { bookingRequest, depositLabel, hotelDate, modeLabel, toHotelInput, toInstant } from './bookingApi'
import type { BookingReceipt, Interval, Quote, RoomOption } from './bookingApi'
import { money } from './stayApi'

type ChosenRoom = { room: Pick<RoomOption, 'id' | 'number' | 'type'>; interval: Interval }

function bookedInterval(room: BookingReceipt['rooms'][number]): Interval {
  return { startsAt: toHotelInput(room.starts_at), endsAt: toHotelInput(room.ends_at) }
}
const empty: Interval = { startsAt: '', endsAt: '' }

function earliestBookingTime() {
  return toHotelInput(new Date().toISOString())
}

function Dates({ value, setValue, minimum }: {
  value: Interval; setValue: (value: Interval) => void; minimum: string
}) {
  const [rejected, setRejected] = useState<keyof Interval>()
  const firstDeparture = Math.max(Date.parse(toInstant(minimum)), value.startsAt
    ? Date.parse(toInstant(value.startsAt)) : -Infinity) + 60_000
  const departureMinimum = toHotelInput(new Date(firstDeparture).toISOString())

  function rejectPast(key: keyof Interval, input: string) {
    if (input && input < earliestBookingTime()) {
      setValue({ ...value, [key]: '' })
      setRejected(key)
    }
  }

  return <div className="booking-fields booking-dates">
    <label>Ngày giờ đến<input type="datetime-local" required min={minimum} value={value.startsAt}
      onChange={event => { setRejected(undefined); setValue({ ...value, startsAt: event.target.value }) }}
      onBlur={event => rejectPast('startsAt', event.currentTarget.value)} />
      {rejected === 'startsAt' && <small role="alert">Chọn ngày giờ đến từ hiện tại.</small>}
    </label>
    <label>Ngày giờ đi<input type="datetime-local" required min={departureMinimum} value={value.endsAt}
      onChange={event => { setRejected(undefined); setValue({ ...value, endsAt: event.target.value }) }}
      onBlur={event => rejectPast('endsAt', event.currentTarget.value)} />
      {rejected === 'endsAt' && <small role="alert">Chọn ngày giờ đi sau hiện tại.</small>}
    </label>
  </div>
}

function apiInterval(interval: Interval): Interval {
  if (!interval.startsAt || !interval.endsAt || interval.startsAt < earliestBookingTime()
    || interval.endsAt <= interval.startsAt) {
    throw new Error('Chọn ngày giờ đến từ hiện tại và ngày giờ đi sau giờ đến.')
  }
  return { startsAt: toInstant(interval.startsAt), endsAt: toInstant(interval.endsAt) }
}

function PriceDetails({ room }: { room: RoomOption }) {
  const daily = new Map<number, number>()
  const extras = room.price.parts.filter(part => {
    if (part.label !== 'Tiền ngày') return true
    daily.set(part.unitPrice, (daily.get(part.unitPrice) ?? 0) + part.quantity)
    return false
  })
  return <div className="booking-room-price">
    <strong>{money(room.price.total)} đồng</strong>
    <span>{modeLabel[room.price.mode]}</span>
    {[...daily].map(([price, quantity]) => <span key={price}>
      {quantity} ngày × {money(price)} đồng = {money(quantity * price)} đồng
    </span>)}
    {extras.map((part, index) => <span key={index}>{part.label} · {part.date.split('-').reverse().join('/')} · {part.quantity} × {money(part.unitPrice)} đồng</span>)}
  </div>
}

export default function BookingDesk({ online = false, customer = false, initialOrders = false, onBack, onSignIn }: {
  online?: boolean; customer?: boolean; initialOrders?: boolean; onBack?: () => void; onSignIn?: () => void
}) {
  const [tab, setTab] = useState(initialOrders ? 'orders' : 'create')
  const [editing, setEditing] = useState<BookingReceipt | null>(null)
  const [updated, setUpdated] = useState<BookingReceipt | null>(null)
  const currentTab = online && !customer ? 'create' : tab
  const tabs = [['create', 'Đặt phòng mới'], ['orders', online ? 'Đặt phòng của tôi' : 'Phiếu đặt phòng']]
  if (!online) tabs.push(['publication', 'Đăng phòng lên trang khách'])

  return <section id="content" className={online ? 'booking-workspace booking-online' : 'booking-workspace management-content'}>
    {online && onBack && <button className="text-button" type="button" onClick={onBack}>← Về trang chủ</button>}
    <h1>{editing ? 'Thay đổi đặt phòng' : 'Đặt phòng'}</h1>
    {!editing && (!online || customer) && <div className="status-badges" role="group" aria-label="Đặt phòng">
      {tabs.map(([id, label]) =>
        <button type="button" key={id} aria-pressed={currentTab === id} onClick={() => setTab(id)}>{label}</button>)}
    </div>}
    {online && !customer && onSignIn && <button type="button" onClick={onSignIn}>Đăng nhập để quản lý đặt phòng</button>}
    {editing ? <BookingForm key={editing.id} online={online} editing={editing}
      onCancel={() => setEditing(null)} onChanged={result => { setUpdated(result); setEditing(null) }} />
      : currentTab === 'orders' ? <BookingOrders customer={online} onEdit={setEditing} updated={updated} />
      : currentTab === 'publication' ? <BookingPublication />
      : <BookingForm online={online} onOrders={!online || customer ? () => setTab('orders') : undefined} />}
  </section>
}

function BookingForm({ online, editing, onCancel, onChanged, onOrders }: {
  online: boolean; editing?: BookingReceipt; onCancel?: () => void;
  onChanged?: (receipt: BookingReceipt) => void; onOrders?: () => void
}) {
  const path = editing ? `/${online ? 'customer' : 'reception'}/bookings/${editing.id}/change`
    : online ? '/public/bookings' : '/reception/bookings'
  const onlineCreate = online && !editing
  const [detail, setDetail] = useState<RoomOption | null>(null)
  const [interval, setInterval] = useState(() => editing?.rooms[0] ? bookedInterval(editing.rooms[0]) : empty)
  const [searchedInterval, setSearchedInterval] = useState<Interval | null>(null)
  const [partyInput, setPartyInput] = useState(String(editing?.guests ?? 1))
  const [countInput, setCountInput] = useState('1')
  const guests = Number(partyInput)
  const count = Number(countInput)
  const [choices, setChoices] = useState<ChosenRoom[]>(() => editing?.rooms.map(room => ({
    room: { id: room.room_id, number: room.number, type: room.type }, interval: bookedInterval(room),
  })) ?? [])
  const [optionPage, setOptionPage] = useState(0)
  const [hasMoreOptions, setHasMoreOptions] = useState(false)
  const [options, setOptions] = useState<RoomOption[] | null>(null)
  const [showCart, setShowCart] = useState(false)
  const [quote, setQuote] = useState<Quote | null>(null)
  const [receipt, setReceipt] = useState<BookingReceipt | null>(null)
  const [payDeposit, setPayDeposit] = useState(false)
  const [config, setConfig] = useState<{ configured: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [minimum, setMinimum] = useState(earliestBookingTime)
  useEffect(() => {
    const timer = window.setInterval(() => setMinimum(earliestBookingTime()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const [message, setMessage] = useState('')
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  useEffect(() => {
    if (editing) return
    bookingRequest<{ configured: boolean }>('/public/bookings/settings')
      .then(setConfig).catch(error => setMessage(error.message))
  }, [editing])

  function resetQuote() {
    setQuote(null)
    setRequestId(crypto.randomUUID())
  }

  function changeSearch(value: Interval) {
    setInterval(value)
    setOptions(null)
    setSearchedInterval(null)
    if (onlineCreate) {
      setChoices([])
      resetQuote()
    }
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    resetQuote()
    if (onlineCreate) setChoices([])
    await loadOptions(0)
  }

  async function loadOptions(page: number) {
    setBusy(true)
    setMessage('')
    try {
      const params = new URLSearchParams({ ...apiInterval(interval), guests: String(editing ? 1 : guests), count: String(onlineCreate ? count : 1), page: String(page) })
      const result = await bookingRequest<{ content: RoomOption[]; hasNext: boolean }>(path + '/availability?' + params)
      setOptions(result.content)
      setOptionPage(page)
      setHasMoreOptions(result.hasNext)
      setSearchedInterval(interval)
    } catch (error) {
      setMessage((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function selectRoom(room: RoomOption) {
    if (!searchedInterval || choices.length >= 100 || (onlineCreate && choices.length >= count)) return
    setChoices([...choices, { room, interval: searchedInterval }])
    setShowCart(true)
    setMessage('')
    resetQuote()
  }

  function selection() {
    return { guests, rooms: choices.map(choice => ({ roomId: choice.room.id, interval: apiInterval(choice.interval) })) }
  }

  async function submit(event: FormEvent<HTMLFormElement>, confirming: boolean) {
    event.preventDefault()
    if (busy || !choices.length || guests < 1 || guests > 1000 || (onlineCreate && choices.length !== count)) return
    setBusy(true)
    setMessage('')
    try {
      if (editing) {
        const draft = { revision: editing.revision, selection: selection() }
        if (confirming && quote) {
          const result = await bookingRequest<BookingReceipt>(path, 'PUT', {
            draft, expectedTotal: quote.total, expectedRoomTotals: quote.rooms.map(room => room.price.total),
          })
          onChanged?.(result)
        } else {
          setQuote(await bookingRequest<Quote>(path + '/quote', 'POST', draft))
        }
        return
      }
      if (!confirming || !quote) {
        setQuote(await bookingRequest<Quote>(path + '/quote', 'POST', selection()))
        return
      }
      const data = new FormData(event.currentTarget)
      setReceipt(await bookingRequest<BookingReceipt>(path, 'POST', {
        requestId, selection: selection(), guestName: data.get('guestName'), phone: data.get('phone'),
        requestDeposit: payDeposit, expectedTotal: quote.total, expectedDeposit: quote.deposit,
      }))
      setShowCart(false)
      setQuote(null)
    } catch (error) {
      if (editing) setQuote(null)
      setMessage((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (online && detail) {
    return <PublicRoomDetails key={detail.id} roomId={detail.id} onBack={() => setDetail(null)}
      selectionDisabled={busy || choices.length >= 100 || (onlineCreate && choices.length >= count) || choices.some(choice => choice.room.id === detail.id)}
      onSelect={() => { selectRoom(detail); setDetail(null) }} />
  }

  return <>
      {editing && <BookingReceiptView receipt={editing} online={online} footer={
        <button type="button" disabled={busy} onClick={onCancel}>Quay lại phiếu đặt phòng</button>
      } />}
      {message && !showCart && <p role="alert">{message}</p>}
      {receipt ? <BookingReceiptView receipt={receipt} online={online} footer={<div className="booking-ticket-actions">
        <button type="button" onClick={() => {
          setReceipt(null); setChoices([]); setOptions(null); setSearchedInterval(null); setPayDeposit(false); resetQuote()
        }}>Đặt phòng khác</button>
        {onOrders && <button type="button" onClick={onOrders}>{online ? 'Đặt phòng của tôi' : 'Xem phiếu và ghi nhận cọc'}</button>}
      </div>} /> : (editing || config) && (editing || config?.configured ? <>
        <form className="booking-panel booking-search" onSubmit={search}>
          <fieldset disabled={busy}>
            <legend>Thời gian lưu trú (giờ Việt Nam)</legend>
            <Dates minimum={minimum} value={interval} setValue={changeSearch} />
            <div className="booking-fields booking-party">
              <label>Số khách<MoneyInput name="guests" rawValue={partyInput} min={1} max={1000} onValueChange={value => {
                setPartyInput(value); changeSearch(interval); if (!onlineCreate) resetQuote()
              }} /></label>
              {onlineCreate && <label>Số phòng<MoneyInput name="count" rawValue={countInput} min={1} max={100} onValueChange={value => {
                setCountInput(value); changeSearch(interval)
              }} /></label>}
              {editing && choices.length > 0 && <button type="button" disabled={!interval.startsAt || !interval.endsAt || interval.startsAt < minimum || interval.endsAt <= interval.startsAt}
                onClick={() => { setChoices(choices.map(choice => ({ ...choice, interval }))); resetQuote() }}>
                Áp dụng thời gian cho các phòng đã chọn
              </button>}
              <button className="primary" disabled={busy}>{busy ? 'Đang xử lý…' : 'Tìm phòng'}</button>
            </div>
          </fieldset>
        </form>
        <div className="booking-columns">
          {options && <div aria-label="Kết quả tìm phòng">
            <h2>Phòng phù hợp</h2>
            {!options.length && <p>Không có phòng phù hợp trong thời gian đã chọn.</p>}
            <div className="booking-room-list">{options.map(room => {
              const selected = choices.some(choice => choice.room.id === room.id)
              return <article className={`booking-panel booking-option${online ? ' booking-option-public' : ''}`} key={room.id}>
                {online && room.coverId !== null && <img className="booking-cover" loading="lazy"
                  src={roomPhotoUrl(room.id, room.coverId)} alt={`Ảnh đại diện phòng ${room.number}`} />}
                <div><h3>{`Phòng ${room.number} · ${room.type}`}</h3>
                  {room.capacity && <p>Tối đa {room.capacity} khách</p>}
                  <PriceDetails room={room} />
                </div>
                <div className="booking-option-actions">
                  {online && <button type="button" aria-label={`Xem chi tiết phòng ${room.number}`}
                    onClick={() => setDetail(room)}>Xem chi tiết</button>}
                  <button type="button" aria-label={`Chọn phòng ${room.number}`}
                    disabled={busy || selected || choices.length >= 100 || (onlineCreate && choices.length >= count)} onClick={() => selectRoom(room)}>
                    {selected ? 'Đã chọn' : 'Chọn phòng'}
                  </button>
                </div>
              </article>
            })}</div>
            {(optionPage > 0 || hasMoreOptions) && <div className="deposit-pagination">
              <button disabled={busy || optionPage === 0} onClick={() => loadOptions(optionPage - 1)}>Trang trước</button>
              <button disabled={busy || !hasMoreOptions} onClick={() => loadOptions(optionPage + 1)}>Trang sau</button>
            </div>}
          </div>}
        </div>
        {!!choices.length && <button type="button" onClick={() => { setShowCart(true); setMessage('') }}>
          Xem {choices.length} phòng đã chọn
        </button>}
      {showCart && !quote && <Modal title="Phòng đã chọn" wide busy={busy} onClose={() => setShowCart(false)}>
        {message && <p role="alert">{message}</p>}
        <form onSubmit={event => submit(event, false)}>
            <fieldset disabled={busy}>
              <legend>Phòng đã chọn ({choices.length}{onlineCreate ? `/${count}` : ''})</legend>
              {choices.map((choice, index) => {
                return <article className="booking-choice" key={choice.room.id}>
                  <div className="booking-choice-heading">
                    <strong>{`Phòng ${choice.room.number} · ${choice.room.type}`}</strong>
                    <button type="button" onClick={() => { setChoices(choices.filter(entry => entry.room.id !== choice.room.id)); resetQuote() }}>
                      Bỏ phòng
                    </button>
                  </div>
                  {!onlineCreate && <Dates minimum={minimum} value={choice.interval} setValue={next => {
                    setChoices(choices.map((entry, at) => at === index ? { ...entry, interval: next } : entry))
                    resetQuote()
                  }} />}
                </article>
              })}
              <div className="booking-actions">
                <button type="button" disabled={busy} onClick={() => setShowCart(false)}>Chọn thêm phòng</button>
                <button className="primary" type="submit" disabled={busy || !choices.length || (onlineCreate && choices.length !== count)}>
                  {busy ? 'Đang kiểm tra…' : 'Kiểm tra lịch và tính giá'}
                </button>
              </div>
            </fieldset>
        </form>
      </Modal>}
      {showCart && quote && <Modal title="Báo giá đặt phòng" wide busy={busy} onClose={() => { setQuote(null); setMessage('') }}>
        {message && <p role="alert">{message}</p>}
        <form onSubmit={event => submit(event, true)}>
          <fieldset disabled={busy}>
            <legend>Chi tiết báo giá</legend>
            {quote.rooms.map((room, index) => <article className="booking-choice" key={room.id}>
              <strong>Phòng {room.number} · {room.type}</strong>
              <p>{hotelDate(toInstant(choices[index].interval.startsAt))} → {hotelDate(toInstant(choices[index].interval.endsAt))}</p>
              <PriceDetails room={room} />
            </article>)}
              {quote && <div className="booking-quote">
                <p><strong>Tổng tiền phòng {money(quote.total)} đồng</strong></p>
                {editing ? <>
                  <p>Tổng trước khi đổi {money(editing.total)} đồng · Đã nhận cọc {money(editing.deposit_paid)} đồng</p>
                  {editing.deposit_paid > quote.total
                    ? <p>Cọc dư dự kiến {money(editing.deposit_paid - quote.total)} đồng, hoàn theo bill thực tế khi trả phòng.</p>
                    : <p>Còn phải trả dự kiến {money(quote.total - editing.deposit_paid)} đồng.</p>}
                  <div className="booking-actions">
                    <button type="button" onClick={() => setQuote(null)}>Quay lại phòng đã chọn</button>
                    <button className="primary" type="submit">Xác nhận thay đổi</button>
                  </div>
                </> : <>
                <p>{quote.depositRequired ? 'Cọc bắt buộc' : 'Cọc tùy chọn'} {money(quote.deposit)} đồng · {depositLabel[quote.depositMethod]}</p>
                {!quote.depositRequired && quote.deposit > 0 && <label className="checkbox-label">
                  <input type="checkbox" checked={payDeposit} onChange={event => setPayDeposit(event.target.checked)} />Đặt cọc
                </label>}
                <div className="booking-fields">
                  <label>Tên người đặt<input name="guestName" required maxLength={200} /></label>
                  <label>Số điện thoại<input name="phone" type="tel" required maxLength={40} /></label>
                </div>
                <div className="booking-actions">
                  <button type="button" onClick={() => setQuote(null)}>Quay lại phòng đã chọn</button>
                  <button className="primary" type="submit">Xác nhận đặt phòng</button>
                </div>
                </>}
              </div>}
            </fieldset>
          </form>
      </Modal>}
      </> : <p>{online ? 'Khách sạn chưa mở đặt phòng trực tuyến.' : 'Chủ khách sạn cần lưu cấu hình đặt phòng trước.'}</p>)}
  </>
}
