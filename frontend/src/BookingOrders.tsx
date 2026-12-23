import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import MoneyInput from './MoneyInput'
import { bookingRequest, hotelDate, modeLabel } from './bookingApi'
import type { BookingReceipt } from './bookingApi'
import { money } from './stayApi'

export function BookingReceiptView({ receipt, online = false }: { receipt: BookingReceipt; online?: boolean }) {
  const status = receipt.status === 'CONFIRMED' ? 'Đã xác nhận' : receipt.status === 'HELD' ? 'Đang giữ phòng, chờ cọc' : 'Đã hết hạn giữ phòng'
  return <>
    <h2>Mã đặt phòng {receipt.code.slice(0, 8).toUpperCase()}</h2>
    <details><summary>Mã đầy đủ</summary><p>{receipt.code}</p></details>
    <p><strong>{status}</strong>{receipt.status === 'HELD' && receipt.expires_at && ` · Hết hạn ${hotelDate(receipt.expires_at)}`}</p>
    <p>{receipt.guest_name} · {receipt.guests} khách · {receipt.rooms.length} phòng</p>
    <ul className="booking-receipt-rooms">{receipt.rooms.map((room, index) => <li key={index}>
      <strong>{`Phòng ${room.number} · ${room.type}`}</strong>
      <span>{hotelDate(room.starts_at)} → {hotelDate(room.ends_at)} · {modeLabel[room.mode]}</span>
      <span>{money(room.total)} đồng</span>
    </li>)}</ul>
    <p><strong>Tổng tiền phòng {money(receipt.total)} đồng</strong> · Cọc yêu cầu {money(receipt.deposit_due)} đồng
      {receipt.deposit_paid > 0 && ` · Đã nhận ${money(receipt.deposit_paid)} đồng`}</p>
    {online && receipt.status === 'HELD' && <p>Liên hệ lễ tân và cung cấp mã đặt phòng để được hướng dẫn đặt cọc trước khi hết hạn giữ phòng.</p>}
  </>
}

export default function BookingOrders() {
  const [orders, setOrders] = useState<BookingReceipt[]>([])
  const [query, setQuery] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(0)
  const [hasNext, setHasNext] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => { setTerm(query.trim()); setPage(0) }, 250)
    return () => window.clearTimeout(timer)
  }, [query])
  const load = useCallback(async () => {
    const params = new URLSearchParams({ query: term, page: String(page) })
    return bookingRequest<{ content: BookingReceipt[]; hasNext: boolean }>('/reception/bookings?' + params)
  }, [term, page])
  function show(result: { content: BookingReceipt[]; hasNext: boolean }) {
    setOrders(result.content)
    setHasNext(result.hasNext)
  }
  function refresh() {
    return load().then(show).catch(error => setMessage(error.message))
  }
  useEffect(() => {
    let active = true
    Promise.resolve().then(() => active ? load() : undefined)
      .then(result => { if (active && result) show(result) })
      .catch(error => { if (active) setMessage(error.message) })
    return () => { active = false }
  }, [load])

  async function confirm(event: FormEvent<HTMLFormElement>, receipt: BookingReceipt) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const amount = Number(fields.get('amount'))
    setBusy(true)
    setMessage('')
    try {
      const result = await bookingRequest<BookingReceipt>(`/reception/bookings/${receipt.id}/deposit`, 'POST', { amount, paymentMethod: fields.get('paymentMethod') })
      setOrders(current => current.map(order => order.id === result.id ? result : order))
      setMessage('Đã ghi nhận cọc và xác nhận đặt phòng.')
    } catch (error) {
      setMessage((error as Error).message)
      await refresh()
    } finally {
      setBusy(false)
    }
  }
  return <>
    <div className="booking-fields">
      <label>Tìm mã đặt phòng, khách hoặc số phòng<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <button type="button" onClick={refresh}>Tải lại</button>
    </div>
    {message && <p className="booking-feedback" role="status">{message}</p>}
    {!orders.length && <p>Không có phiếu đặt phòng phù hợp.</p>}
    <div className="booking-publication-list">{orders.map(receipt => <article className="booking-panel" key={receipt.id}>
      <BookingReceiptView receipt={receipt} />
      {receipt.status === 'HELD' && <form className="booking-fields" onSubmit={event => confirm(event, receipt)}>
        <label>Số tiền cọc thực nhận (đồng)<MoneyInput name="amount" min={receipt.deposit_due} defaultValue={receipt.deposit_due} /></label>
        <label>Hình thức nhận cọc<select name="paymentMethod" required defaultValue="">
          <option value="">Chọn hình thức</option><option value="CASH">Tiền mặt</option><option value="TRANSFER">Chuyển khoản</option>
        </select></label>
        <button className="primary" disabled={busy}>Xác nhận đã nhận cọc</button>
      </form>}
    </article>)}</div>
    {(page > 0 || hasNext) && <div className="deposit-pagination">
      <button type="button" disabled={busy || page === 0} onClick={() => setPage(page - 1)}>Trang trước</button>
      <button type="button" disabled={busy || !hasNext} onClick={() => setPage(page + 1)}>Trang sau</button>
    </div>}
  </>
}
