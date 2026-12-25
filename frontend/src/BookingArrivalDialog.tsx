import { useEffect, useState } from 'react'
import Modal from './Modal'
import { bookingRequest, hotelDate } from './bookingApi'
import type { BookingReceipt } from './bookingApi'

type Arrival = { reservationId: number; number: string; startsAt: string; endsAt: string; canCheckIn: boolean; status: string }
const arrivalStatus: Record<string, string> = {
  READY: 'Có thể nhận phòng', CHECKED_IN: 'Đã nhận phòng', UNCONFIRMED: 'Chưa xác nhận',
  OUTSIDE_DATE: 'Ngoài thời gian nhận phòng cho phép', UNAVAILABLE: 'Phòng ngừng phục vụ hoặc đang sửa chữa',
  OCCUPIED: 'Phòng đang có khách', DIRTY: 'Phòng cần dọn', CONFLICT: 'Trùng lịch đặt khác',
}

export default function BookingArrivalDialog({ receipt, onClose, onSaved }: {
  receipt: BookingReceipt; onClose: () => void; onSaved: () => void
}) {
  const path = `/reception/bookings/${receipt.id}/arrivals`
  const [rooms, setRooms] = useState<Arrival[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    bookingRequest<Arrival[]>(path).then(rows => { if (active) setRooms(rows) })
      .catch(failure => { if (active) setError(failure.message) })
    return () => { active = false }
  }, [path])

  async function refresh() {
    setRooms(await bookingRequest<Arrival[]>(path))
  }

  async function checkIn(room: Arrival) {
    if (busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await bookingRequest<void>(`${path}/${room.reservationId}`, 'POST')
      setRooms(current => current?.map(row => row.reservationId === room.reservationId
        ? { ...row, status: 'CHECKED_IN', canCheckIn: false } : row))
      setMessage(`Đã check in phòng ${room.number}. Bổ sung hồ sơ ở mục Thông tin khách còn thiếu trên sơ đồ lễ tân.`)
      onSaved()
    } catch (failure) {
      setError((failure as Error).message)
    }
    try {
      await refresh()
    } catch (failure) {
      setError(current => current || (failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return <Modal title={`Check in phiếu ${receipt.code.slice(0, 8).toUpperCase()}`} wide busy={busy} onClose={onClose}>
    <p>Tiền phòng tính từ giờ nhận thực tế. Có thể bổ sung thông tin khách sau khi giao phòng.</p>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!rooms && !error && <p role="status">Đang kiểm tra tình trạng phòng…</p>}
    <button type="button" disabled={busy} onClick={async () => {
      setBusy(true)
      setError('')
      try { await refresh() } catch (failure) { setError((failure as Error).message) } finally { setBusy(false) }
    }}>Tải lại tình trạng</button>
    {rooms && <ul className="arrival-room-list">{rooms.map(room => <li key={room.reservationId}>
      <strong>Phòng {room.number}</strong>
      <span>{hotelDate(room.startsAt)} → {hotelDate(room.endsAt)}</span>
      <span>{arrivalStatus[room.status]}</span>
      <button type="button" className={room.status === 'CHECKED_IN' ? 'arrival-checked-in' : 'primary'}
        aria-label={room.status === 'CHECKED_IN' ? `Đã check in phòng ${room.number}` : `Check in ngay phòng ${room.number}`}
        disabled={room.status === 'CHECKED_IN' || busy || !room.canCheckIn} onClick={() => checkIn(room)}>
        {room.status === 'CHECKED_IN' ? <><strong aria-hidden="true">✓</strong> đã check in</> : 'Check in ngay'}
      </button>
    </li>)}</ul>}
  </Modal>
}
