import { useEffect, useMemo, useState } from 'react'
import { hotelDate } from './bookingApi'
import { readStayResponse } from './stayApi'

type Customer = {
  id: string; name: string | null; phones: string[]; accounts: string[]
  kind: string | null; birthDate: string | null; gender: string | null; document: string | null
  nationality: string | null; address: string | null; bookings: number; stays: number
  walkIn: boolean; bookedStay: boolean; lastBooking: string | null; lastCheckIn: string | null
}

const guestKinds: Record<string, string> = {
  VN_ADULT: 'Người lớn Việt Nam', VN_CHILD: 'Trẻ em Việt Nam',
  FOREIGN_ADULT: 'Người lớn nước ngoài', FOREIGN_CHILD: 'Trẻ em nước ngoài',
}
const customerGroups = {
  ALL: 'Tất cả', WALK_IN: 'Khách vãng lai đã check-in', NOT_STAYED: 'Đã đặt, chưa lưu trú',
  BOOKED_STAY: 'Đã đặt và đã lưu trú', ACCOUNT_ONLY: 'Có tài khoản, chưa từng ở',
  COMPANION: 'Khách lưu trú theo đơn đặt',
}
type Group = keyof typeof customerGroups

function guestGroups(customer: Customer): Group[] {
  const groups: Group[] = []
  if (customer.walkIn) groups.push('WALK_IN')
  if (customer.bookings > 0 && customer.stays === 0) groups.push('NOT_STAYED')
  if (customer.bookings > 0 && customer.stays > 0) groups.push('BOOKED_STAY')
  if (customer.accounts.length > 0 && customer.stays === 0) groups.push('ACCOUNT_ONLY')
  if (customer.bookedStay && customer.bookings === 0) groups.push('COMPANION')
  return groups
}

const columns = [
  ['Họ tên', (customer: Customer) => customer.name],
  ['Điện thoại', (customer: Customer) => customer.phones.join(', ')],
  ['Tài khoản', (customer: Customer) => customer.accounts.join(', ')],
  ['Nhóm khách', (customer: Customer) => guestGroups(customer).map(group => customerGroups[group]).join(' · ')],
  ['Loại khách', (customer: Customer) => customer.kind ? guestKinds[customer.kind] ?? customer.kind : null],
  ['Ngày sinh', (customer: Customer) => customer.birthDate],
  ['Giới tính', (customer: Customer) => customer.gender],
  ['CCCD / Hộ chiếu', (customer: Customer) => customer.document],
  ['Quốc tịch', (customer: Customer) => customer.nationality],
  ['Địa chỉ / Nơi ở', (customer: Customer) => customer.address],
  ['Số đơn đặt', (customer: Customer) => customer.bookings],
  ['Số lượt ở', (customer: Customer) => customer.stays],
  ['Lần đặt gần nhất', (customer: Customer) => customer.lastBooking],
  ['Check-in gần nhất', (customer: Customer) => customer.lastCheckIn],
] as const

const collator = new Intl.Collator('vi-VN', { numeric: true, sensitivity: 'base' })
const pageSize = 30
function searchable(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('vi-VN').replaceAll('đ', 'd')
}

function displayCell(label: string, value: string | number | null) {
  if (value === null || value === '') return '—'
  if (typeof value !== 'string') return value
  if (label === 'Ngày sinh') return value.split('-').reverse().join('/')
  return label === 'Lần đặt gần nhất' || label === 'Check-in gần nhất' ? hotelDate(value) : value
}

export default function Customers() {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState<Group>('ALL')
  const [account, setAccount] = useState('')
  const [kind, setKind] = useState('')
  const [order, setOrder] = useState({ column: 0, descending: false })
  const [page, setPage] = useState(0)
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    Promise.resolve().then(() => {
      controller.signal.throwIfAborted()
      return fetch('/api/v1/customers', { signal: controller.signal, cache: 'no-store' })
    })
      .then(response => readStayResponse(response, 'Không tải được danh sách khách hàng.'))
      .then(response => response.json())
      .then((rows: Customer[]) => { if (!controller.signal.aborted) setCustomers(rows) })
      .catch(error => { if (!controller.signal.aborted) setError(error.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [revision])

  const rows = useMemo(() => {
    const term = searchable(search.trim())
    const value = columns[order.column][1]
    return customers.filter(customer => (
      (group === 'ALL' || guestGroups(customer).includes(group))
      && (!account || (account === 'yes') === (customer.accounts.length > 0))
      && (!kind || (kind === 'UNKNOWN' ? !customer.kind : customer.kind === kind))
      && (!term || searchable(columns.map(([, cell]) => cell(customer)).join(' ')).includes(term))
    )).sort((a, b) => {
      const first = value(a)
      const second = value(b)
      if (first === null || first === '') return second === null || second === '' ? collator.compare(a.id, b.id) : 1
      if (second === null || second === '') return -1
      const result = typeof first === 'number' && typeof second === 'number' ? first - second : collator.compare(String(first), String(second))
      return result === 0 ? collator.compare(a.id, b.id) : order.descending ? -result : result
    })
  }, [customers, search, group, account, kind, order])

  const pageCount = Math.ceil(rows.length / pageSize)

  return <section id="content" className="management-content customer-directory">
    <h1>Quản lý khách hàng</h1>
    <div className="revenue-filters">
      <label className="customer-search">Tìm khách hàng<input type="search" value={search} onChange={event => {
        setSearch(event.target.value); setPage(0)
      }} placeholder="Tên, điện thoại, giấy tờ hoặc tài khoản" /></label>
      <label>Nhóm khách<select value={group} onChange={event => { setGroup(event.target.value as Group); setPage(0) }}>
        {Object.entries(customerGroups).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <label>Tài khoản<select value={account} onChange={event => { setAccount(event.target.value); setPage(0) }}>
        <option value="">Tất cả</option><option value="yes">Có tài khoản</option><option value="no">Chưa có tài khoản liên kết</option>
      </select></label>
      <label>Loại khách<select value={kind} onChange={event => { setKind(event.target.value); setPage(0) }}>
        <option value="">Tất cả</option><option value="UNKNOWN">Chưa có thông tin</option>
        {Object.entries(guestKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <button type="button" disabled={loading} onClick={() => { setPage(0); setRevision(value => value + 1) }}>Tải lại</button>
    </div>
    {loading && customers.length === 0 && <p role="status">Đang tải danh sách khách hàng…</p>}
    {error && <p role="alert">{error}</p>}
    {!loading && !error && rows.length === 0 && <p>Không có khách hàng phù hợp.</p>}
    {rows.length > 0 && <>
      <div className="bill-table-scroll" role="region" aria-label="Danh sách khách hàng" tabIndex={0}>
        <table className="bill-table customer-table">
          <thead><tr>{columns.map(([label], index) => <th scope="col" key={label}
            aria-sort={order.column === index ? order.descending ? 'descending' : 'ascending' : undefined}>
            <button type="button" onClick={() => {
              setOrder(current => ({ column: index, descending: current.column === index && !current.descending }))
              setPage(0)
            }}>{label}{order.column === index && <span aria-hidden="true">{order.descending ? ' ↓' : ' ↑'}</span>}</button>
          </th>)}</tr></thead>
          <tbody>{rows.slice(page * pageSize, (page + 1) * pageSize).map(customer => <tr key={customer.id}>
            <th scope="row">{customer.name ?? customer.accounts[0] ?? '—'}</th>
            {columns.slice(1).map(([label, value]) => <td key={label}>{displayCell(label, value(customer))}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <div className="deposit-pagination">
        <span>{rows.length.toLocaleString('vi-VN')} hồ sơ{pageCount > 1 && ` · Trang ${page + 1}/${pageCount}`}</span>
        {pageCount > 1 && <>
          <button disabled={page === 0} onClick={() => setPage(page - 1)}>Trang trước</button>
          <button disabled={page + 1 >= pageCount} onClick={() => setPage(page + 1)}>Trang sau</button>
        </>}
      </div>
    </>}
  </section>
}
