import Modal from './Modal'
import Dropdown from './Dropdown'
import { useEffect, useState } from 'react'
import DepositReport from './DepositReport'
import { money, readStayResponse } from './stayApi'

const periods = { DAY: 'Ngày', WEEK: 'Tuần', MONTH: 'Tháng', QUARTER: 'Quý', YEAR: 'Năm', CUSTOM: 'Tùy chọn / ca' }
const breakdowns = { ROOM: 'Phòng', ROOM_TYPE: 'Loại phòng', RENTAL_MODE: 'Hình thức thuê', PAYMENT: 'Phương thức thanh toán', CASHIER: 'Thu ngân' }
type Period = keyof typeof periods
type Breakdown = keyof typeof breakdowns

type Row = {
  section: 'TOTAL' | 'PERIOD' | 'BREAKDOWN'; label: string; checkouts: number
  revenue: number; room: number; products: number; services: number; unclassified: number; retained: number
  checkoutCollected: number; depositsReceived: number; depositsApplied: number; refunds: number
}
type Report = { from: string; to: string; personal: boolean; rows: Row[] }

const dateFormat = new Intl.DateTimeFormat('vi-VN', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' })
const timeFormat = new Intl.DateTimeFormat('vi-VN', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const dayLabel = (day: string) => dateFormat.format(new Date(day + 'T00:00:00Z'))
const timeLabel = (time: string) => timeFormat.format(new Date(time + 'Z'))
const labelTranslations: Record<string, string> = {
  HOUR: 'Thuê giờ', NIGHT: 'Qua đêm', DAY: 'Thuê ngày', CASH: 'Tiền mặt',
  TRANSFER: 'Chuyển khoản', NO_COLLECTION: 'Không thu thêm', UNKNOWN: 'Chưa xác định',
}
const columns = [
  ['revenue', 'Doanh thu'], ['checkouts', 'Phòng checkout'], ['room', 'Tiền phòng'],
  ['products', 'Hàng hóa'], ['services', 'Dịch vụ'], ['unclassified', 'Chưa phân loại'],
  ['retained', 'Cọc dư giữ lại'], ['checkoutCollected', 'Thu khi checkout'], ['depositsReceived', 'Cọc đã nhận'],
  ['depositsApplied', 'Cọc đã đối trừ'], ['refunds', 'Hoàn cọc ghi nhận'],
] as const

function tableLabel(row: Row, breakdown: Breakdown) {
  if (row.section === 'TOTAL') return 'Tổng cộng'
  if (row.section === 'PERIOD') return dayLabel(row.label)
  return breakdown === 'RENTAL_MODE' || breakdown === 'PAYMENT'
    ? labelTranslations[row.label] ?? row.label : row.label
}

function downloadReport(report: Report, breakdown: Breakdown) {
  function escape(value: string | number) {
    const safe = typeof value === 'string' && /^[\s]*[=+\-@]/.test(value) ? "'" + value : String(value)
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  const lines = [
    ['Từ', timeLabel(report.from), 'Đến trước', timeLabel(report.to)],
    ['Nhóm', 'Kỳ / ' + breakdowns[breakdown], ...columns.map(([, label]) => label)],
    ...report.rows.map(row => [row.section === 'TOTAL' ? 'Tổng' : row.section === 'PERIOD' ? 'Theo kỳ' : 'Theo ' + breakdowns[breakdown],
      tableLabel(row, breakdown), ...columns.map(([key]) => row[key])]),
  ]
  const url = URL.createObjectURL(new Blob(['\ufeff' + lines.map(line => line.map(escape).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'doanh-thu-' + report.from.slice(0, 10) + '.csv'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function ReportTable({ rows, breakdown, label }: { rows: Row[]; breakdown: Breakdown; label: string }) {
  if (rows.length === 0) return <p>Không có giao dịch trong khoảng đã chọn.</p>
  const visibleColumns = columns.filter(([key]) => rows[0].section !== 'BREAKDOWN' || key !== 'depositsReceived')
  return <div className="bill-table-scroll" tabIndex={0} role="region" aria-label={label}>
    <table className="bill-table revenue-table">
      <thead><tr><th scope="col">{label}</th>{visibleColumns.map(([key, title]) => <th scope="col" key={key}>{title}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.label}><th scope="row">{tableLabel(row, breakdown)}</th>
        {visibleColumns.map(([key]) => <td key={key}>{money(row[key])}</td>)}</tr>)}</tbody>
    </table>
  </div>
}

function RevenueSummary({ owner }: { owner: boolean }) {
  const [showTotals, setShowTotals] = useState(false)
  const [period, setPeriod] = useState<Period>('MONTH')
  const [date, setDate] = useState(() => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date()))
  const [from, setFrom] = useState(date + 'T00:00')
  const [to, setTo] = useState(date + 'T23:59')
  const [breakdown, setBreakdown] = useState<Breakdown>('ROOM')
  const [query, setQuery] = useState(new URLSearchParams({ period, date, breakdown }).toString())
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    setReport(null)
    // Let effect cleanup cancel this run before starting the network request.
    Promise.resolve().then(() => {
      controller.signal.throwIfAborted()
      return fetch('/api/v1/revenue?' + query, { signal: controller.signal })
    })
      .then(response => readStayResponse(response, 'Không tải được thống kê doanh thu.'))
      .then(response => response.json())
      .then(result => { if (!controller.signal.aborted) setReport(result) })
      .catch(error => { if (!controller.signal.aborted) setError(error.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [query])

  const activeBreakdown = (new URLSearchParams(query).get('breakdown') ?? 'ROOM') as Breakdown
  const total = report?.rows.find(row => row.section === 'TOTAL')
  const timeline = report?.rows.filter(row => row.section === 'PERIOD') ?? []
  const grouped = report?.rows.filter(row => row.section === 'BREAKDOWN') ?? []
  const peak = Math.max(1, ...timeline.map(row => row.revenue))

  return <>
    <form className="revenue-filters" onSubmit={event => {
      event.preventDefault()
      const params = new URLSearchParams({ period, breakdown, ...(period === 'CUSTOM' ? { from, to } : { date }) })
      setQuery(params.toString() + '&refresh=' + Date.now())
    }}>
      <label>Kỳ báo cáo<Dropdown value={period} onChange={event => setPeriod(event.target.value as Period)}>
        {Object.entries(periods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </Dropdown></label>
      {period === 'CUSTOM' ? <>
        <label>Từ giờ<input type="datetime-local" required value={from} onChange={event => setFrom(event.target.value)} /></label>
        <label>Đến trước giờ<input type="datetime-local" required value={to} min={from} onChange={event => setTo(event.target.value)} /></label>
      </> : <label>Ngày trong kỳ<input type="date" required value={date} onChange={event => setDate(event.target.value)} /></label>}
      <label>Chi tiết theo<Dropdown value={breakdown} onChange={event => setBreakdown(event.target.value as Breakdown)}>
        {Object.entries(breakdowns).filter(([key]) => owner || key !== 'CASHIER')
          .map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </Dropdown></label>
      <button type="submit" className="primary" disabled={loading}>Xem báo cáo</button>
    </form>
    {loading && <p role="status">Đang tải báo cáo…</p>}
    {error && <p role="alert">{error}</p>}
    {report && total && <>
      <div className="revenue-heading">
        <p>{timeLabel(report.from)} đến trước {timeLabel(report.to)} · Giờ Việt Nam</p>
        <div className="booking-actions">
          <button type="button" aria-haspopup="dialog" onClick={() => setShowTotals(true)}>Tổng quan doanh thu</button>
          <button type="button" onClick={() => downloadReport(report, activeBreakdown)}>Tải CSV</button>
        </div>
      </div>
      {showTotals && <Modal title="Tổng quan doanh thu" busy={false} onClose={() => setShowTotals(false)}>
        <dl className="revenue-totals">
          {columns.map(([key, label]) => <div key={key}><dt>{label}</dt>
            <dd>{money(total[key])}{key !== 'checkouts' && ' đ'}</dd></div>)}
        </dl>
      </Modal>}
      <h2>Diễn biến doanh thu</h2>
      {timeline.length > 1 && <ul className="revenue-bars">
        {timeline.map(row => <li key={row.label}>
          <span>{dayLabel(row.label)}</span><meter value={row.revenue} min={0} max={peak} aria-label={'Doanh thu từ ' + dayLabel(row.label)} />
          <strong>{money(row.revenue)} đ</strong>
        </li>)}
      </ul>}
      <ReportTable rows={timeline} breakdown={activeBreakdown} label="Bắt đầu kỳ" />
      <h2>Chi tiết theo {breakdowns[activeBreakdown].toLocaleLowerCase('vi-VN')}</h2>
      <ReportTable rows={grouped} breakdown={activeBreakdown} label={breakdowns[activeBreakdown]} />
    </>}
  </>
}

export default function RevenueReport({ owner }: { owner: boolean }) {
  const [view, setView] = useState<'revenue' | 'deposits'>('revenue')
  const [openedDeposits, setOpenedDeposits] = useState(false)
  return <section id="content" className="management-content revenue-report">
    <h1>{view === 'deposits' ? 'Tiền cọc đã nhận' : owner ? 'Thống kê doanh thu' : 'Doanh thu cá nhân'}</h1>
    <div className="status-badges revenue-views" aria-label="Chọn báo cáo">
      <button aria-pressed={view === 'revenue'} onClick={() => setView('revenue')}>Doanh thu</button>
      <button aria-pressed={view === 'deposits'} onClick={() => {
        setOpenedDeposits(true)
        setView('deposits')
      }}>Tiền cọc</button>
    </div>
    <div hidden={view !== 'revenue'}><RevenueSummary owner={owner} /></div>
    {openedDeposits && <div hidden={view !== 'deposits'}><DepositReport /></div>}
  </section>
}
