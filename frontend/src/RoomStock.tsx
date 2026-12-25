import { useEffect, useMemo, useState } from 'react'
import { bookingRequest } from './bookingApi'
import { foldSearch } from './useLocalDirectory'
import './WarehouseCatalog.css'

type Stock = {
  rooms: { id: number; number: string; floor: string }[]
  products: { id: number; name: string; unit: string; room_stock_threshold: number }[]
  balances: { room_id: number; item_id: number; stock: number }[]
}
const roomsPerPage = 3
const format = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 })

export default function RoomStock() {
  const [data, setData] = useState<Stock>()
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [lowOnly, setLowOnly] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let active = true
    bookingRequest<Stock>('/reception/room-stock', 'GET', undefined, 'Không tải được tồn theo phòng.')
      .then(result => { if (active) setData(result) })
      .catch(failure => { if (active) setError(failure.message) })
    return () => { active = false }
  }, [revision])

  const roomGroups = useMemo(() => {
    if (!data) return []
    const term = foldSearch(query.trim())
    const balances = new Map(data.balances.map(row => [`${row.room_id}-${row.item_id}`, row.stock]))
    return data.rooms.flatMap(room => {
      const roomMatches = foldSearch(`${room.number} ${room.floor}`).includes(term)
      const products = roomMatches ? data.products : data.products.filter(item => foldSearch(item.name).includes(term))
      const items = products.flatMap(item => {
        const key = `${room.id}-${item.id}`
        const stock = balances.get(key) ?? 0
        const low = stock < item.room_stock_threshold
        return lowOnly && !low ? [] : [{ key, room, item, stock, low }]
      })
      return items.length ? [items] : []
    })
  }, [data, query, lowOnly])

  const pageCount = Math.ceil(roomGroups.length / roomsPerPage)
  const currentPage = Math.min(page, Math.max(0, pageCount - 1))
  const rows = useMemo(() => {
    const start = currentPage * roomsPerPage
    return roomGroups.slice(start, start + roomsPerPage).flat()
  }, [roomGroups, currentPage])

  const { roomSpans, floorSpans } = useMemo(() => {
    const roomSpans = new Map<number, number>()
    const floorSpans = new Map<string, number>()
    for (const { room } of rows) {
      roomSpans.set(room.id, (roomSpans.get(room.id) ?? 0) + 1)
      floorSpans.set(room.floor, (floorSpans.get(room.floor) ?? 0) + 1)
    }
    return { roomSpans, floorSpans }
  }, [rows])

  return <section id="content" className="management-content warehouse">
    <h1>Kiểm hàng trong phòng</h1>
    <div className="warehouse-toolbar">
      <input type="search" aria-label="Tìm phòng hoặc mặt hàng" placeholder="Tìm phòng hoặc mặt hàng"
        value={query} onChange={event => { setQuery(event.target.value); setPage(0) }}/>
      <label className="checkbox-label"><input type="checkbox" checked={lowOnly} onChange={event => { setLowOnly(event.target.checked); setPage(0) }}/>Chỉ hiện dưới ngưỡng</label>
      <button type="button" onClick={() => { setError(''); setRevision(current => current + 1) }}>Tải lại</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p role="status">Đang tải tồn theo phòng…</p>}
    {data && rows.length > 0 ? <div className="warehouse-scroll"><table className="room-stock-table">
      <thead><tr><th>Phòng</th><th>Tầng</th><th>Mặt hàng</th><th>Đơn vị</th><th>Tồn tại phòng</th><th>Ngưỡng cảnh báo</th><th>Trạng thái</th></tr></thead>
      <tbody>{rows.map(({ key, room, item, stock, low }, index) => <tr key={key} className={low ? 'room-stock-low' : undefined}>
        {rows[index - 1]?.room.id !== room.id && <th className="room-stock-group" rowSpan={roomSpans.get(room.id)}>{room.number}</th>}
        {rows[index - 1]?.room.floor !== room.floor && <th className="room-stock-group" rowSpan={floorSpans.get(room.floor)}>{room.floor}</th>}
        <th scope="row">{item.name}</th><td>{item.unit}</td>
        <td>{format.format(stock)}</td><td>{format.format(item.room_stock_threshold)}</td><td>{low ? 'Dưới ngưỡng' : '—'}</td>
      </tr>)}</tbody>
    </table></div> : data && <p>Không có mặt hàng phù hợp.</p>}
    {pageCount > 1 && <nav className="warehouse-toolbar" aria-label="Phân trang kiểm hàng">
      <button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Trang trước</button>
      <span aria-live="polite">Trang {currentPage + 1} / {pageCount} · {roomGroups.length} phòng</span>
      <button type="button" disabled={currentPage + 1 === pageCount} onClick={() => setPage(currentPage + 1)}>Trang sau</button>
    </nav>}
  </section>
}
