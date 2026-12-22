import { useEffect, useState } from 'react'
import type { RoomState } from './Reception'
import GroupCheckout from './GroupCheckout'
import StayForm from './StayForm'
import { compareFloors } from './floorOrder'
import { readStayResponse } from './stayApi'

type Selection = { groupId: string } | { room: RoomState['room'] }

function groupCode(id: string) {
  return id.slice(0, 8).toUpperCase()
}

export default function CheckoutDesk() {
  const [rooms, setRooms] = useState<RoomState[]>([])
  const [view, setView] = useState<'rooms' | 'groups'>('rooms')
  const [query, setQuery] = useState('')
  const [selection, setSelection] = useState<Selection | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function load() {
    const response = await readStayResponse(await fetch('/api/v1/reception/rooms'),
      'Không tải được danh sách phòng đang lưu trú.')
    const current: RoomState[] = await response.json()
    setRooms(current.filter(entry => entry.hasActiveStay).sort((a, b) =>
      compareFloors(a.room.floor, b.room.floor) || a.room.number.localeCompare(b.room.number, 'vi', { numeric: true })))
  }

  function refresh() {
    setLoading(true)
    setError('')
    load().catch(failure => setError(failure.message)).finally(() => setLoading(false))
  }

  useEffect(() => {
    load().catch(failure => setError(failure.message)).finally(() => setLoading(false))
  }, [])

  const groups = new Map<string, RoomState[]>()
  for (const entry of rooms) {
    if (!entry.stayGroupId) continue
    const members = groups.get(entry.stayGroupId) ?? []
    members.push(entry)
    groups.set(entry.stayGroupId, members)
  }

  const search = query.trim().toLocaleLowerCase('vi')
  const matches = (value: string) => value.toLocaleLowerCase('vi').includes(search)
  const individualRooms = rooms.filter(({ stayGroupId }) => !stayGroupId)
  const visibleRooms = individualRooms.filter(({ room }) => matches(`${room.number} ${room.floor.name} ${room.roomType.name}`))
  const visibleGroups = [...groups].filter(([id, members]) => matches(groupCode(id)) ||
    members.some(({ room }) => matches(room.number)))

  return <section id="content" className="management-content">
    <h1>Check out</h1>
    <div className="checkout-desk-controls">
      <div className="status-badges" role="group" aria-label="Chọn cách tìm lượt lưu trú">
        <button type="button" aria-pressed={view === 'rooms'} onClick={() => { setView('rooms'); setQuery('') }}>
          Khách lẻ ({individualRooms.length})
        </button>
        <button type="button" aria-pressed={view === 'groups'} onClick={() => { setView('groups'); setQuery('') }}>
          Khách đoàn ({groups.size})
        </button>
      </div>
      <label>{view === 'rooms' ? 'Tìm phòng khách lẻ' : 'Tìm theo mã đoàn hoặc số phòng'}
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      <button type="button" onClick={refresh} disabled={loading}>Tải lại</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {loading ? <p role="status">Đang tải lượt lưu trú…</p> : !error && (
      view === 'rooms' ? visibleRooms.length ? <ul className="checkout-desk-list" aria-label="Phòng khách lẻ đang lưu trú">
        {visibleRooms.map(({ room }) => <li key={room.id}>
          <div><strong>Phòng {room.number}</strong><br />
            <span>{room.floor.name} · {room.roomType.name}</span>
            {room.presence === 'OUT' && <span className="checkout-desk-note"> · Khách ra ngoài</span>}
          </div>
          <button type="button" aria-label={`Tính tiền phòng ${room.number}`} onClick={() => setSelection({ room })}>Tính tiền</button>
        </li>)}
      </ul> : <p>Không có phòng khách lẻ đang lưu trú phù hợp.</p> : visibleGroups.length ?
        <ul className="checkout-desk-list" aria-label="Đoàn đang lưu trú">
          {visibleGroups.map(([id, members]) => <li key={id}>
            <div><strong>Đoàn {groupCode(id)}</strong><br />
              <span>{members.length} phòng đang lưu trú · {members.map(({ room }) => room.number).join(', ')}</span>
            </div>
            <button type="button" aria-label={`Chọn phòng thanh toán đoàn ${groupCode(id)}`}
              onClick={() => setSelection({ groupId: id })}>Chọn phòng thanh toán</button>
          </li>)}
        </ul> : <p>Không có đoàn đang lưu trú phù hợp.</p>
    )}
    {selection && ('groupId' in selection
      ? <GroupCheckout groupId={selection.groupId} onClose={() => setSelection(null)} onSaved={refresh} />
      : <StayForm roomId={selection.room.id} version={selection.room.version} action="checkout"
          onClose={() => setSelection(null)} onSaved={refresh} />)}
  </section>
}
