import { Fragment } from 'react'
import { money } from './stayApi'

export type Bill = {
  id: number; roomId: number; roomNumber: string; checkedIn: string; checkedOut?: string
  mode?: 'HOUR' | 'NIGHT' | 'DAY'
  roomParts?: { label: string; date: string; unitPrice: number; quantity: number }[]
  depositRemaining?: number; lastDepositRoom?: boolean; depositApplied?: number; depositExcess?: number; balanceDue?: number
  refundExcessRequired?: boolean; depositRefund?: number; depositRetained?: number; revenue?: number
  paid?: boolean; paymentMethod?: string; checkoutActor?: string; groupPaymentId?: string
  version: number; roomFee: number; total: number
  charges: { id: number; name: string; quantity: number; unit: string; unit_price: number; amount?: number }[]
}
const modeLabel = { HOUR: 'Thuê giờ', NIGHT: 'Qua đêm', DAY: 'Thuê ngày' }
const roomPartUnits: Record<string, string> = { 'Tiền đêm': 'Đêm', 'Tiền ngày': 'Ngày', 'Thuê giờ trọn gói': 'Lượt' }
const quantityFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 })
const dateTime = (value: string) => new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })

export default function StayBill({ bills }: { bills: Bill[] }) {
  const first = bills[0]
  return <section className="receipt-preview" aria-label="Bảng kê tính tiền">
    <header className="receipt-heading"><div><h2>SUNRISE HOTEL</h2>
      {first.balanceDue !== undefined && <>
      <p>Cọc đã đối trừ {money(first.depositApplied ?? 0)} đồng · {first.paid ? 'Thu thêm' : 'Còn phải thu'} {money(first.balanceDue)} đồng</p>
      {!first.paid && !!first.depositExcess && <p>Cọc dư cần xử lý {money(first.depositExcess)} đồng</p>}
      {!!first.depositRefund && <p>Hoàn cọc {money(first.depositRefund)} đồng</p>}
      {!!first.depositRetained && <p>Giữ cọc dư {money(first.depositRetained)} đồng · Doanh thu {money(first.revenue ?? first.total)} đồng</p>}
    </>}
    <p>{first.paid ? 'BILL THANH TOÁN' : 'BẢNG KÊ TẠM TÍNH'}</p></div>
      <strong>{first.groupPaymentId ? `BL-ĐOÀN-${first.groupPaymentId.slice(0, 8).toUpperCase()}`
        : bills.length === 1 ? `BL-${first.id}` : `${bills.length} phòng`}</strong>
    </header>
    {bills.length === 1 && <p>Nhận phòng {dateTime(first.checkedIn)} · {modeLabel[first.mode ?? 'HOUR']}</p>}
    {first.checkedOut && <p>Trả phòng {dateTime(first.checkedOut)}</p>}
    <div className="bill-table-scroll"><table className="bill-table">
      <thead><tr><th>Khoản thu</th><th>Số lượng</th><th>Đơn vị</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead>
      <tbody>{bills.map(bill => <Fragment key={bill.id}>
        {bill.roomParts?.length ? bill.roomParts.map(part => (
          <tr key={part.date + part.label}>
            <th scope="row">Phòng {bill.roomNumber} · {part.label === 'Tiền đêm' ? 'Qua đêm' : part.label}</th>
            <td>{part.quantity}</td><td>{roomPartUnits[part.label] ?? 'Giờ'}</td>
            <td>{money(part.unitPrice)}</td><td>{money(part.unitPrice * part.quantity)}</td>
          </tr>
        )) : <tr><th scope="row">Phòng {bill.roomNumber}{bill.mode === 'NIGHT' && ' · Qua đêm'}</th><td>1</td><td>{bill.mode === 'NIGHT' ? 'Đêm' : 'Lượt'}</td><td>{money(bill.roomFee)}</td><td>{money(bill.roomFee)}</td></tr>}
        {bill.charges.map(charge => <tr key={charge.id} className="bill-service">
          <td>{charge.name}</td><td>{quantityFormat.format(charge.quantity)}</td><td>{charge.unit}</td>
          <td>{money(charge.unit_price)}</td><td>{money(charge.amount ?? Math.round(charge.quantity * charge.unit_price))}</td>
        </tr>)}
      </Fragment>)}</tbody>
      <tfoot><tr><th colSpan={4}>Tổng cộng (đồng)</th><td>{money(bills.reduce((total, bill) => total + bill.total, 0))}</td></tr></tfoot>
    </table></div>
    {first.balanceDue !== undefined && <>
      <p>Cọc đã đối trừ {money(first.depositApplied ?? 0)} đồng · {first.paid ? 'Thu thêm' : 'Còn phải thu'} {money(first.balanceDue)} đồng</p>
      {!first.paid && !!first.depositExcess && <p>Cọc dư cần xử lý {money(first.depositExcess)} đồng</p>}
      {!!first.depositRefund && <p>Hoàn cọc {money(first.depositRefund)} đồng</p>}
      {!!first.depositRetained && <p>Giữ cọc dư {money(first.depositRetained)} đồng · Doanh thu {money(first.revenue ?? first.total)} đồng</p>}
    </>}
    <p>{first.paid
      ? `Đã thanh toán · ${first.balanceDue === 0 ? 'Đã đối trừ cọc' : first.paymentMethod === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'} · Thu ngân ${first.checkoutActor}`
      : 'Tiền phòng được tính lại khi cập nhật bảng kê và xác nhận thanh toán.'}</p>
  </section>
}
