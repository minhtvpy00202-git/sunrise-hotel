import { useState } from 'react'
import type { FormEvent } from 'react'
import Modal from './Modal'
import StayGuestFields from './StayGuestFields'
import { postStay, readGuest, readStayResponse } from './stayApi'

type AvailableRoom = { id: number; number: string; version: number; floor: string; roomType: string; cleanliness: string }
type Availability = { canCheckInNow: boolean; rooms: AvailableRoom[] }

function hotelTimeNow() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short',
  }).format(new Date()).replace(' ', 'T')
}

export default function GroupCheckIn({ onClose, onSaved }: {
  onClose: () => void; onSaved: (count: number) => void
}) {
  const [expectedIn, setExpectedIn] = useState(hotelTimeNow)
  const [expectedOut, setExpectedOut] = useState('')
  const [availability, setAvailability] = useState<Availability | null>(null)
  const [selected, setSelected] = useState<number[]>([])
  const [query, setQuery] = useState('')
  const [deferGuests, setDeferGuests] = useState(false)
  const [busy, setBusy] = useState<'search' | 'checkin' | null>(null)
  const [error, setError] = useState('')
  const rooms = availability?.rooms ?? []
  const visible = rooms.filter(room =>
    `${room.number} ${room.floor} ${room.roomType}`.toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')))
  const selectedRooms = rooms.filter(room => selected.includes(room.id))

  function resetResults() {
    setAvailability(null)
    setSelected([])
    setQuery('')
    setError('')
  }

  function interval() {
    return { expectedIn: new Date(expectedIn + '+07:00').toISOString(), expectedOut: new Date(expectedOut + '+07:00').toISOString() }
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    resetResults()
    setBusy('search')
    try {
      const params = new URLSearchParams(interval())
      const response = await readStayResponse(await fetch(`/api/v1/reception/stay-groups/availability?${params}`),
        'Không tải được danh sách phòng.')
      setAvailability(await response.json())
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(null)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !availability?.canCheckInNow || selectedRooms.length < 2) return
    setError('')
    setBusy('checkin')
    const data = new FormData(event.currentTarget)
    try {
      await postStay('/stay-groups', { ...interval(), deferGuests, rooms: selectedRooms.map(room => ({
        roomId: room.id,
        version: room.version,
        expectedOut: new Date(String(data.get(`${room.id}-expectedOut`)) + '+07:00').toISOString(),
        guests: deferGuests ? [] : [readGuest(data, `${room.id}-`)],
      })) })
      onSaved(selectedRooms.length)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return <Modal title="Check in khách đoàn" busy={busy !== null} wide onClose={onClose}>
    <form onSubmit={search}>
      <fieldset disabled={!!busy} className="group-room-picker group-stay-dates">
        <legend>Thời gian lưu trú dự kiến (giờ Việt Nam)</legend>
        <label>Giờ nhận phòng<input type="datetime-local" value={expectedIn} required onChange={event => {
          setExpectedIn(event.target.value)
          resetResults()
        }} /></label>
        <label>Giờ trả phòng<input type="datetime-local" value={expectedOut} min={expectedIn || undefined} required onChange={event => {
          setExpectedOut(event.target.value)
          resetResults()
        }} /></label>
        <button type="button" onClick={() => { setExpectedIn(hotelTimeNow()); resetResults() }}>Nhận ngay</button>
        <button className="primary">{busy === 'search' ? 'Đang tìm…' : 'Tìm phòng'}</button>
      </fieldset>
    </form>
    {error && <p role="alert">{error}</p>}
    {availability && <>
      <p className="group-stay-result" role="status">{rooms.length} phòng phù hợp trong khoảng đã chọn.</p>
      {!availability.canCheckInNow && <p>Đây là kết quả tra phòng cho giờ đến dự kiến. Khi khách đến, chọn Nhận ngay và tìm lại để check in.</p>}
      <form onSubmit={submit}>
        <div className="group-stay-layout group-checkin-layout">
          <fieldset disabled={!!busy} className="group-room-picker">
            <legend>Phòng phù hợp</legend>
            <label>Lọc theo số phòng, tầng hoặc loại phòng<input value={query} onChange={event => setQuery(event.target.value)} /></label>
            <div className="group-room-list">
              {visible.map(room => <label className="group-room-option" key={room.id}>
                {availability.canCheckInNow && <input type="checkbox" checked={selected.includes(room.id)} onChange={event => {
                  const checked = event.target.checked
                  setSelected(current => checked ? [...current, room.id] : current.filter(id => id !== room.id))
                }} />}
                <span><strong>Phòng {room.number}</strong><br />{room.floor} · {room.roomType}
                  {room.cleanliness === 'DIRTY' && ' · Cần dọn'}</span>
              </label>)}
              {!visible.length && <p>Không có phòng phù hợp.</p>}
            </div>
          </fieldset>
          {availability.canCheckInNow && <div className="group-guest-list">
            <label className="checkbox-label"><input type="checkbox" checked={deferGuests} disabled={!!busy}
              onChange={event => setDeferGuests(event.target.checked)} /> Nhập thông tin khách sau</label>
            {selectedRooms.length === 0 && rooms.length >= 2 && <p>Chọn ít nhất 2 phòng để check in đoàn.</p>}
            {selectedRooms.map(room => <fieldset key={room.id} disabled={!!busy} className="group-guest-fields">
              <legend>Phòng {room.number}</legend>
              <label>Giờ trả phòng<input name={`${room.id}-expectedOut`} type="datetime-local"
                required defaultValue={expectedOut} min={expectedIn} max={expectedOut} /></label>
              <div hidden={deferGuests}><fieldset disabled={deferGuests}><legend>Thông tin khách lưu trú</legend>
                <StayGuestFields prefix={`${room.id}-`} />
              </fieldset></div>
            </fieldset>)}
          </div>}
        </div>
        {availability.canCheckInNow && <div className="group-stay-actions">
          <span aria-live="polite">Đã chọn {selectedRooms.length} phòng</span>
          <button className="primary" disabled={!!busy || selectedRooms.length < 2}>
            {busy === 'checkin' ? 'Đang nhận phòng…' : 'Xác nhận check in đoàn'}
          </button>
        </div>}
      </form>
    </>}
  </Modal>
}
