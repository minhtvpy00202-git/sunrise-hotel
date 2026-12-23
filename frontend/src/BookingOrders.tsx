import Dropdown from './Dropdown'
import { useLocalDirectory } from './useLocalDirectory'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import BookingArrivalDialog from './BookingArrivalDialog'
import MoneyInput from './MoneyInput'
import { bookingRequest, hotelDate, toHotelInput } from './bookingApi'
import type { BookingReceipt } from './bookingApi'
import BookingReceiptView from './BookingReceipt'

export default function BookingOrders({ customer = false, onEdit, updated }: {
  customer?: boolean; onEdit: (receipt: BookingReceipt) => void; updated: BookingReceipt | null
}) {
  const [query, setQuery] = useState('')
  const [receivedAll, setReceivedAll] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [arrival, setArrival] = useState<BookingReceipt>()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (customer) return
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [customer])
  const today = toHotelInput(new Date(now).toISOString()).slice(0, 10)
  const [page, setPage] = useState(0)
  const [revision, setRevision] = useState(0)
  const term = query.trim().toLowerCase()
  const filter = useCallback((rows: BookingReceipt[]) => rows.filter(order => {
    const complete = order.rooms.length > 0 && order.rooms.every(room => room.checked_in)
    return (customer || complete === receivedAll)
      && (`${order.code} ${order.guest_name} ${order.phone}`.toLowerCase().includes(term)
        || order.rooms.some(room => room.number?.toLowerCase().includes(term)))
  }), [customer, receivedAll, term])
  const params = new URLSearchParams({ query: term })
  if (!customer) params.set('receivedAll', String(receivedAll))
  const { rows: orders, hasNext, loading, error, updateRow } = useLocalDirectory(
    (customer ? '/api/v1/customer' : '/api/v1/reception') + '/bookings',
    params.toString(), page, revision, filter)

  function refresh() {
    setRevision(value => value + 1)
  }

  async function confirm(event: FormEvent<HTMLFormElement>, receipt: BookingReceipt) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const amount = Number(fields.get('amount'))
    setBusy(true)
    setMessage('')
    try {
      const result = await bookingRequest<BookingReceipt>(`/reception/bookings/${receipt.id}/deposit`, 'POST', { amount, paymentMethod: fields.get('paymentMethod') })
      updateRow(order => order.id === result.id ? result : order)
      setRevision(value => value + 1)
      setMessage('Đã ghi nhận cọc và xác nhận đặt phòng.')
    } catch (error) {
      setMessage((error as Error).message)
      refresh()
    } finally {
      setBusy(false)
    }
  }
  return <>
    {!customer && <div className="catalog-tabs" role="group" aria-label="Tình trạng nhận phòng">
      <button type="button" aria-pressed={!receivedAll} onClick={() => { setReceivedAll(false); setPage(0) }}>
        Chưa nhận đủ phòng
      </button>
      <button type="button" aria-pressed={receivedAll} onClick={() => { setReceivedAll(true); setPage(0) }}>
        Đã nhận đủ phòng
      </button>
    </div>}
    <div className="booking-fields">
      {!customer && <label>Tìm mã đặt phòng, khách hoặc số phòng<input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(0) }} /></label>}
      <button type="button" onClick={refresh}>Tải lại</button>
    </div>
    {updated && <p className="booking-feedback" role="status">Đã lưu thay đổi phiếu {updated.code.slice(0, 8).toUpperCase()}.</p>}
    {message && <p className="booking-feedback" role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {loading && <p role="status">Đang tải phiếu đặt phòng…</p>}
    {!loading && !error && !orders.length && <p>Không có phiếu đặt phòng phù hợp.</p>}
    <div className="booking-publication-list">{orders.map(receipt => {
      const changeArrival = receipt.change_arrival ? Date.parse(receipt.change_arrival) : 0
      const deadline = changeArrival - receipt.change_cutoff_hours * 3_600_000
      const showDeadline = receipt.status === 'CONFIRMED' && !receipt.has_stay && changeArrival > 0
      const canChange = showDeadline && now < changeArrival && now <= deadline
      return <BookingReceiptView key={receipt.id} receipt={receipt} online={customer} footer={(showDeadline || (!customer && !receivedAll)) && <>
        {showDeadline && <span className="booking-ticket-deadline">
          {canChange ? `Hạn thay đổi ${hotelDate(new Date(deadline).toISOString())}` : 'Phiếu đã qua hạn thay đổi.'}
        </span>}
        <div className="booking-ticket-actions">
          {canChange && <button type="button" onClick={() => onEdit(receipt)}>Thay đổi đặt phòng</button>}
          {!customer && !receivedAll && <button className="primary" type="button" onClick={() => setArrival(receipt)}
            disabled={busy || receipt.status !== 'CONFIRMED' || !receipt.rooms.some(room => !room.checked_in
              && toHotelInput(room.starts_at).slice(0, 10) === today && Date.parse(room.ends_at) > now)}>Check in</button>}
        </div>
      </>}>
      {!customer && receipt.status === 'HELD' && <form className="booking-fields" onSubmit={event => confirm(event, receipt)}>
        <label>Số tiền cọc thực nhận (đồng)<MoneyInput name="amount" min={receipt.deposit_due} defaultValue={receipt.deposit_due} /></label>
        <label>Hình thức nhận cọc<Dropdown name="paymentMethod" required defaultValue="">
          <option value="">Chọn hình thức</option><option value="CASH">Tiền mặt</option><option value="TRANSFER">Chuyển khoản</option>
        </Dropdown></label>
        <button className="primary" disabled={busy}>Xác nhận đã nhận cọc</button>
      </form>}
      </BookingReceiptView>
    })}</div>
    {arrival && <BookingArrivalDialog receipt={arrival} onClose={() => setArrival(undefined)} onSaved={() => { setPage(0); refresh() }} />}
    {(page > 0 || hasNext) && <div className="deposit-pagination">
      <button type="button" disabled={busy || page === 0} onClick={() => setPage(page - 1)}>Trang trước</button>
      <button type="button" disabled={busy || !hasNext} onClick={() => setPage(page + 1)}>Trang sau</button>
    </div>}
  </>
}
