import { useLocalDirectory } from './useLocalDirectory'
import { useCallback, useEffect, useState } from 'react'
import type { ChangeEvent } from 'react'
import BookingReceiptView from './BookingReceipt'
import Modal from './Modal'
import { bookingRequest, hotelDate } from './bookingApi'
import type { BookingReceipt } from './bookingApi'
import { money } from './stayApi'

const columns = [
  ['GUEST', 'Người đặt'], ['AMOUNT', 'Tiền cọc (đồng)'], ['TIME', 'Ngày giờ nhận'],
  ['METHOD', 'Hình thức cọc'], ['ACTOR', 'Người xác nhận'], ['CODE', 'Mã đặt phòng'],
] as const

type Sort = typeof columns[number][0]
type Direction = 'ASC' | 'DESC'
type Deposit = { id: number; code: string; guest: string; amount: number; at: string; method: string | null; actor: string | null }

function methodLabel(method: string | null) {
  if (method === 'CASH') return 'Tiền mặt'
  if (method === 'TRANSFER') return 'Chuyển khoản'
  return 'Chưa ghi nhận'
}

function DepositBooking({ deposit, onClose }: { deposit: Deposit; onClose: () => void }) {
  const [receipt, setReceipt] = useState<BookingReceipt>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    bookingRequest<BookingReceipt>('/revenue/deposits/' + deposit.id).then(result => {
      if (active) setReceipt(result)
    }).catch(error => { if (active) setError(error.message) })
    return () => { active = false }
  }, [deposit.id])
  return <Modal title="Thông tin đơn đặt phòng" busy={false} onClose={onClose}>
    {error ? <p role="alert">{error}</p> : receipt ? <>
      <BookingReceiptView receipt={receipt} />
      <p>Nhận cọc lúc {hotelDate(deposit.at)} · {methodLabel(deposit.method)} · Người xác nhận {deposit.actor ?? 'Chưa ghi nhận'}</p>
    </> : <p role="status">Đang tải thông tin đơn đặt phòng…</p>}
  </Modal>
}

export default function DepositReport() {
  const [filters, setFilters] = useState('')
  const [sort, setSort] = useState<Sort>('TIME')
  const [direction, setDirection] = useState<Direction>('DESC')
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<Deposit>()
  const filter = useCallback((rows: Deposit[]) => {
    const params = new URLSearchParams(filters)
    const contains = (value: string | null, key: string) =>
      (value ?? '').toLowerCase().includes((params.get(key) ?? '').toLowerCase())
    const from = params.get('from'), to = params.get('to')
    const start = from ? Date.parse(from + '+07:00') : -Infinity
    const end = to ? Date.parse(to + '+07:00') : Infinity
    const field = { GUEST: 'guest', AMOUNT: 'amount', TIME: 'at', METHOD: 'method', ACTOR: 'actor', CODE: 'code' } as const
    return rows.filter(row => contains(row.guest, 'guest') && contains(row.code, 'code')
      && contains(row.actor, 'confirmedBy') && Date.parse(row.at) >= start && Date.parse(row.at) < end)
      .sort((a, b) => {
        const left = a[field[sort]], right = b[field[sort]]
        if (left === null || right === null) return Number(left === null) - Number(right === null) || b.id - a.id
        const comparison = sort === 'TIME' ? Date.parse(a.at) - Date.parse(b.at)
          : typeof left === 'number' && typeof right === 'number' ? left - right
          : String(left).toLowerCase().localeCompare(String(right).toLowerCase(), 'vi')
        return (direction === 'DESC' ? -comparison : comparison) || b.id - a.id
      })
  }, [direction, filters, sort])
  const params = new URLSearchParams(filters)
  params.set('sort', sort)
  params.set('descending', String(direction === 'DESC'))
  const { rows, hasNext, loading, error } = useLocalDirectory('/api/v1/revenue/deposits', params.toString(), page, 0, filter)
  const from = params.get('from'), to = params.get('to')
  const invalidRange = !!from && !!to && from >= to

  function changeFilters(event: ChangeEvent<HTMLFormElement>) {
    const params = new URLSearchParams()
    new FormData(event.currentTarget).forEach((value, key) => {
      if (String(value).trim()) params.set(key, String(value).trim())
    })
    setFilters(params.toString())
    setPage(0)
  }

  function sortBy(next: Sort) {
    setDirection(next === sort && direction === 'ASC' ? 'DESC' : 'ASC')
    setSort(next)
    setPage(0)
  }

  return <>
    <form className="revenue-filters" onChange={changeFilters} onSubmit={event => event.preventDefault()} onReset={() => {
      setFilters('')
      setPage(0)
    }}>
      <label>Người đặt<input type="search" name="guest" /></label>
      <label>Mã đặt phòng<input type="search" name="code" /></label>
      <label>Người xác nhận<input type="search" name="confirmedBy" /></label>
      <label>Nhận từ giờ<input type="datetime-local" name="from" /></label>
      <label>Nhận trước giờ<input type="datetime-local" name="to" /></label>
      <button type="reset">Xóa bộ lọc</button>
    </form>
    {(invalidRange || error) && <p role="alert">{invalidRange ? 'Khoảng thời gian nhận cọc không hợp lệ.' : error}</p>}
    {!loading && !invalidRange && !error && rows.length === 0 && <p>Không có khoản cọc phù hợp.</p>}
    {!invalidRange && rows.length > 0 && <>
      <div className="bill-table-scroll" tabIndex={0} role="region" aria-label="Danh sách tiền cọc đã nhận" aria-busy={loading}>
        <table className="bill-table deposit-table">
          <thead><tr>{columns.map(([key, label]) => <th key={key} scope="col"
            aria-sort={sort === key ? direction === 'ASC' ? 'ascending' : 'descending' : undefined}>
            <button type="button" onClick={() => sortBy(key)}>{label}
              {sort === key && <span aria-hidden="true">{direction === 'ASC' ? ' ↑' : ' ↓'}</span>}
            </button>
          </th>)}</tr></thead>
          <tbody>{rows.map(deposit => <tr key={deposit.id}>
            <th scope="row">{deposit.guest}</th>
            <td>{money(deposit.amount)}</td><td>{hotelDate(deposit.at)}</td>
            <td>{methodLabel(deposit.method)}</td><td>{deposit.actor ?? 'Chưa ghi nhận'}</td>
            <td><button type="button" className="text-button" onClick={() => setSelected(deposit)}
              aria-label={'Xem phiếu đặt phòng ' + deposit.code}>{deposit.code.slice(0, 8).toUpperCase()}</button></td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="deposit-pagination">
        <span>Trang {page + 1}</span>
        <button disabled={loading || page === 0} onClick={() => setPage(page - 1)}>Trang trước</button>
        <button disabled={loading || !hasNext} onClick={() => setPage(page + 1)}>Trang sau</button>
      </div>
    </>}
    {selected && <DepositBooking deposit={selected} onClose={() => setSelected(undefined)} />}
  </>
}
