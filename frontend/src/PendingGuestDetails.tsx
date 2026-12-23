import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import Modal from './Modal'
import StayGuestFields from './StayGuestFields'
import { bookingRequest, hotelDate } from './bookingApi'
import { postStay, readGuest } from './stayApi'

type PendingStay = { stay_id: number; number: string | null; checked_in: string; checked_out: string | null;
  booking_code: string | null; guest_name: string | null }

export default function PendingGuestDetails({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [page, setPage] = useState(0)
  const [revision, setRevision] = useState(0)
  const [rows, setRows] = useState<PendingStay[]>()
  const [selected, setSelected] = useState<PendingStay>()
  const [guestCount, setGuestCount] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    bookingRequest<PendingStay[]>(`/reception/pending-guest-details?offset=${page * 50}`)
      .then(result => {
        if (!active) return
        if (!result.length && page > 0) setPage(page - 1)
        else setRows(result)
      })
      .catch(failure => { if (active) setError(failure.message) })
    return () => { active = false }
  }, [page, revision])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || busy) return
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await postStay(`/pending-guest-details/${selected.stay_id}`, {
        guests: Array.from({ length: guestCount }, (_, index) => readGuest(data, `${index}-`)),
      })
      setSelected(undefined)
      setRows(current => current?.filter(row => row.stay_id !== selected.stay_id))
      setRevision(value => value + 1)
      setMessage('Đã bổ sung thông tin khách lưu trú.')
      onSaved()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return <Modal title="Thông tin khách còn thiếu" wide busy={busy} onClose={onClose}>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {selected ? <form onSubmit={save}>
      <h3>{selected.number ? `Phòng ${selected.number}` : 'Lượt lưu trú'} · {hotelDate(selected.checked_in)}</h3>
      {Array.from({ length: guestCount }, (_, index) => <fieldset key={index} disabled={busy}>
        <legend>Khách {index + 1}</legend>
        <div className="profile-fields"><StayGuestFields prefix={`${index}-`} /></div>
      </fieldset>)}
      <div className="booking-actions">
        <button type="button" disabled={busy || guestCount >= 100} onClick={() => setGuestCount(guestCount + 1)}>Thêm khách</button>
        {guestCount > 1 && <button type="button" disabled={busy} onClick={() => setGuestCount(guestCount - 1)}>Bỏ khách cuối</button>}
        <button className="primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu thông tin'}</button>
        <button type="button" disabled={busy} onClick={() => { setSelected(undefined); setError('') }}>Quay lại</button>
      </div>
    </form> : <>
      <button type="button" onClick={() => { setError(''); setRevision(value => value + 1) }}>Tải lại</button>
      {!rows && !error && <p role="status">Đang tải danh sách…</p>}
      {rows?.length === 0 && <p>Không có lượt lưu trú cần bổ sung.</p>}
      <ul className="arrival-room-list">{rows?.slice(0, 50).map(row => <li key={row.stay_id}>
        <strong>{row.number ? `Phòng ${row.number}` : 'Phòng đã xóa'}</strong>
        <span>Nhận {hotelDate(row.checked_in)} · {row.checked_out ? 'Đã trả phòng' : 'Đang lưu trú'}</span>
        {row.booking_code && <span>Phiếu {row.booking_code.slice(0, 8).toUpperCase()} · {row.guest_name}</span>}
        <button type="button" onClick={() => { setSelected(row); setGuestCount(1); setError(''); setMessage('') }}>
          Bổ sung thông tin
        </button>
      </li>)}</ul>
      {(page > 0 || (rows?.length ?? 0) > 50) && <div className="deposit-pagination">
        <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Trang trước</button>
        <span>Trang {page + 1}</span>
        <button type="button" disabled={(rows?.length ?? 0) <= 50} onClick={() => setPage(page + 1)}>Trang sau</button>
      </div>}
    </>}
  </Modal>
}
