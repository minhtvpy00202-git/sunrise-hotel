import { useEffect, useState } from 'react'
import { bookingRequest } from './bookingApi'
import MoneyInput from './MoneyInput'

type Publication = { id: number; number: string; type: string; published: boolean; capacity: number | null; eligible: boolean }
type Draft = { published: boolean; capacity: string }

const path = '/reception/booking-publication'
const asDraft = (room: Publication): Draft => ({
  published: room.published, capacity: room.capacity?.toString() ?? '',
})
const capacityOf = (draft: Draft) => draft.capacity === '' ? null : Number(draft.capacity)

function isValid(room: Publication, draft: Draft) {
  const capacity = capacityOf(draft)
  return (capacity === null || (Number.isInteger(capacity) && capacity >= 1 && capacity <= 100))
    && (!draft.published || (room.eligible && capacity !== null))
}

export default function BookingPublication() {
  const [rooms, setRooms] = useState<Publication[]>([])
  const [drafts, setDrafts] = useState<Partial<Record<number, Draft>>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    bookingRequest<Publication[]>(path).then(setRooms).catch(error => setMessage(error.message))
  }, [])

  const draftFor = (room: Publication) => drafts[room.id] ?? asDraft(room)
  const changed = (room: Publication) => {
    const draft = draftFor(room)
    return draft.published !== room.published || capacityOf(draft) !== room.capacity
  }
  const pending = rooms.filter(changed)

  function change(room: Publication, values: Partial<Draft>) {
    setDrafts(current => ({ ...current, [room.id]: { ...(current[room.id] ?? asDraft(room)), ...values } }))
    setMessage('')
  }

  async function save(targets: Publication[], all: boolean) {
    if (busy || !targets.length || targets.some(room => !changed(room) || !isValid(room, draftFor(room)))) return
    const updates = targets.map(room => {
      const draft = draftFor(room)
      return { roomId: room.id, publication: { capacity: capacityOf(draft), published: draft.published } }
    })
    setBusy(true)
    setMessage('')
    try {
      if (all) {
        await bookingRequest(path, 'PUT', { rooms: updates })
      } else {
        await bookingRequest(`${path}/${updates[0].roomId}`, 'PUT', updates[0].publication)
      }
      const saved = new Map(updates.map(({ roomId, publication }) => [roomId, publication]))
      setRooms(current => current.map(room => ({ ...room, ...saved.get(room.id) })))
      setDrafts(current => Object.fromEntries(Object.entries(current).filter(([id]) => !saved.has(Number(id)))))
      setMessage(all ? `Đã lưu cấu hình đăng phòng cho ${updates.length} phòng.` : `Đã lưu cấu hình đăng phòng ${targets[0].number}.`)
    } catch (failure) {
      setMessage((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return <div>
    <div className="booking-publication-toolbar">
      <a href="/?dat-phong" target="_blank" rel="noopener">Mở trang đặt phòng của khách</a>
      <button className="primary" type="button"
        disabled={busy || !pending.length || pending.some(room => !isValid(room, draftFor(room)))}
        onClick={() => save(pending, true)}>Lưu tất cả</button>
    </div>
    <p className="booking-feedback" role="status" aria-live="polite">{message}</p>
    <div className="booking-publication-list">
      {rooms.map(room => {
        const draft = draftFor(room)
        const dirty = changed(room)
        const valid = isValid(room, draft)
        return <form className="booking-panel publication-row" key={room.id} onSubmit={event => {
          event.preventDefault()
          void save([room], false)
        }}>
          <div><strong>Phòng {room.number}</strong><br />{room.type}
            {!room.eligible && <p>Phòng cần đang phục vụ và có bảng giá để đăng.</p>}</div>
          <fieldset className="publication-capacity" disabled={busy}>
            <label>Sức chứa tối đa<MoneyInput name="capacity" rawValue={draft.capacity}
              onValueChange={capacity => change(room, { capacity })} min={1} max={100} optional /></label>
            {dirty && draft.published && draft.capacity === '' && <small className="booking-feedback">Nhập sức chứa để đăng phòng.</small>}
          </fieldset>
          <label className="checkbox-label"><input type="checkbox" checked={draft.published}
            disabled={busy || (!room.eligible && !draft.published)}
            onChange={event => change(room, { published: event.target.checked })} />Đăng lên trang khách</label>
          <button disabled={busy || !dirty || !valid}>Lưu phòng {room.number}</button>
        </form>
      })}
    </div>
  </div>
}
