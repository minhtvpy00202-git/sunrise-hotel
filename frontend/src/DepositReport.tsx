import { useEffect, useMemo, useState } from 'react'
import type { ChangeEvent } from 'react'
import { BookingReceiptView } from './BookingOrders'
import Modal from './Modal'
import { bookingRequest, hotelDate } from './bookingApi'
import type { BookingReceipt } from './bookingApi'
import { money, readStayResponse } from './stayApi'

const columns = [
  ['GUEST', 'Người đặt'], ['AMOUNT', 'Tiền cọc (đồng)'], ['TIME', 'Ngày giờ nhận'],
  ['METHOD', 'Hình thức cọc'], ['ACTOR', 'Người xác nhận'], ['CODE', 'Mã đặt phòng'],
] as const

type Sort = typeof columns[number][0]
type Direction = 'ASC' | 'DESC'
type Deposit = { id: number; code: string; guest: string; amount: number; at: string; method: string | null; actor: string | null }
const pageSize = 30

const nameOrder = new Intl.Collator('vi-VN', { sensitivity: 'accent' })
const methodOrder: Record<string, number> = { CASH: 1, TRANSFER: 2 }
const sortValue: Record<Sort, (row: Deposit) => string | number | null> = {
  GUEST: row => row.guest,
  AMOUNT: row => row.amount,
  TIME: row => Date.parse(row.at),
  METHOD: row => row.method ? methodOrder[row.method] ?? null : null,
  ACTOR: row => row.actor,
  CODE: row => row.code,
}

function compareDeposits(a: Deposit, b: Deposit, sort: Sort, direction: Direction) {
  const first = sortValue[sort](a)
  const second = sortValue[sort](b)
  if (first === null) return second === null ? b.id - a.id : 1
  if (second === null) return -1
  const comparison = typeof first === 'number' && typeof second === 'number'
    ? first - second : nameOrder.compare(String(first), String(second))
  return comparison === 0 ? b.id - a.id : direction === 'ASC' ? comparison : -comparison
}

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
  const [draftFilters, setDraftFilters] = useState('')
  const [sort, setSort] = useState<Sort>('TIME')
  const [direction, setDirection] = useState<Direction>('DESC')
  const [page, setPage] = useState(0)
  const [data, setData] = useState<Deposit[]>()
  const [selected, setSelected] = useState<Deposit>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (draftFilters === filters) return
    const timer = window.setTimeout(() => {
      setPage(0)
      setFilters(draftFilters)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [draftFilters, filters])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    // Let effect cleanup cancel this run before starting the network request.
    Promise.resolve().then(() => {
      controller.signal.throwIfAborted()
      return fetch('/api/v1/revenue/deposits?' + filters, { signal: controller.signal })
    })
      .then(response => readStayResponse(response, 'Không tải được danh sách tiền cọc.'))
      .then(response => response.json())
      .then((result: Deposit[]) => { if (!controller.signal.aborted) setData(result) })
      .catch(error => { if (!controller.signal.aborted) { setError(error.message); setData(undefined) } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [filters])

  function changeFilters(event: ChangeEvent<HTMLFormElement>) {
    const params = new URLSearchParams()
    new FormData(event.currentTarget).forEach((value, key) => {
      if (String(value).trim()) params.set(key, String(value).trim())
    })
    setDraftFilters(params.toString())
  }

  function sortBy(next: Sort) {
    setDirection(next === sort && direction === 'ASC' ? 'DESC' : 'ASC')
    setSort(next)
    setPage(0)
  }

  const sortedRows = useMemo(() => data ? [...data].sort((a, b) => compareDeposits(a, b, sort, direction)) : [],
    [data, sort, direction])
  const pageCount = Math.ceil(sortedRows.length / pageSize)
  const rows = sortedRows.slice(page * pageSize, (page + 1) * pageSize)
  return <>
    <form className="revenue-filters" onChange={changeFilters} onSubmit={event => event.preventDefault()} onReset={() => {
      setDraftFilters('')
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
    {error && <p role="alert">{error}</p>}
    {!loading && data && data.length === 0 && <p>Không có khoản cọc phù hợp.</p>}
    {data && data.length > 0 && <>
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
        <span>{money(data.length)} khoản cọc{pageCount > 1 && ` · Trang ${page + 1}/${pageCount}`}</span>
        {pageCount > 1 && <>
          <button disabled={loading || page === 0} onClick={() => setPage(page - 1)}>Trang trước</button>
          <button disabled={loading || page + 1 >= pageCount} onClick={() => setPage(page + 1)}>Trang sau</button>
        </>}
      </div>
    </>}
    {selected && <DepositBooking deposit={selected} onClose={() => setSelected(undefined)} />}
  </>
}
