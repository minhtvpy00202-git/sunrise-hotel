import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import Modal from './Modal'
import SalePicker from './SalePicker'
import type { SaleItem } from './SalePicker'
type Bill = { id: number; roomNumber: string; checkedIn: string; checkedOut?: string; paid?: boolean; paymentMethod?: string; checkoutActor?: string; version: number; roomFee: number; total: number; charges: { id: number; name: string; quantity: number; unit: string; unit_price: number; amount?: number }[] }
const money = (value: number) => new Intl.NumberFormat('vi-VN').format(value)
export default function StayForm({ roomId, version, action, onClose, onSaved }: { roomId: number; version: number; action: string; onClose: () => void; onSaved: () => void }) {
  const [selectedItem, setSelectedItem] = useState<SaleItem | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [bill, setBill] = useState<Bill | null>(null)
  const [paid, setPaid] = useState(false)
  const [kind, setKind] = useState('VN_ADULT')
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  async function load() {
    const response = await fetch(`/api/v1/reception/rooms/${roomId}/stay${action === 'receipt' ? '/receipt' : ''}`)
    if (!response.ok) {
      const problem = await response.json().catch(() => null)
      throw new Error(problem?.detail ?? `Không tải được lượt lưu trú (HTTP ${response.status}).`)
    }
    setBill(await response.json())
  }
  useEffect(() => { if (action !== 'checkin') load().catch(error => setMessage(error.message)) }, [action, roomId])
  async function refreshBill() {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      await load()
      window.alert('Đã cập nhật bảng kê thành công.')
      onSaved()
      onClose()
    } catch (error) {
      setMessage((error as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return; const data = Object.fromEntries(new FormData(event.currentTarget)); const addingCharge = action === 'services' || data.intent === 'charge'; setBusy(true); setMessage('')
    try {
      let suffix = ''
      let payload: object
      if (action === 'checkin') payload = { version, mode: 'HOUR', expectedOut: new Date(String(data.expectedOut)).toISOString(), guests: [{ kind, name: data.name, birthDate: data.birthDate, gender: data.gender, document: data.document, nationality: data.nationality, address: data.address }] }
      else if (addingCharge) { suffix = '/charges'; payload = { catalogId: selectedItem?.id, name: selectedItem?.name, unit: selectedItem?.unit, quantity: Number(data.quantity), unitPrice: selectedItem?.price, requestId } }
      else { suffix = '/checkout'; payload = { version: bill?.version, expectedTotal: bill?.total, method: data.method } }
      const tokenResponse = await fetch('/api/v1/session/csrf')
      if (!tokenResponse.ok) throw new Error('Không lấy được phiên bảo mật.')
      const csrf = await tokenResponse.json()
      const response = await fetch(`/api/v1/reception/rooms/${roomId}/stay${suffix}`, { method: 'POST', headers: { 'Content-Type': 'application/json', [csrf.headerName]: csrf.token }, body: JSON.stringify(payload) })
      if (!response.ok) { const problem = await response.json().catch(() => null); throw new Error(problem?.detail ?? 'Chưa lưu được giao dịch.') }
      if (addingCharge) { setRequestId(crypto.randomUUID()); await load(); setMessage('Đã thêm khoản dịch vụ.'); onSaved() }
      else if (action === 'checkout') { setBill(await response.json()); setPaid(true); onSaved() }
      else { onSaved(); onClose() }
    } catch (error) { setMessage((error as Error).message); if (action === 'checkout') await load().catch(() => {}) } finally { setBusy(false) }
  }
  return <Modal title={action === 'checkin' ? 'Check in khách vãng lai' : action === 'services' ? 'Hàng hóa và dịch vụ' : 'Thanh toán và check out'} busy={busy} wide={action !== 'checkin'} onClose={onClose}>
    {message && <p role="alert">{message}</p>}
    <div className={(action === 'services' || action === 'checkout') && !paid ? 'service-billing-layout' : undefined}>
    <div className="bill-side">
    {bill && <section className="receipt-preview" aria-label="Bill tính tiền">
      <header className="receipt-heading"><div><h2>SUNRISE HOTEL</h2><p>{bill.paid ? 'BILL THANH TOÁN' : 'BẢNG KÊ TẠM TÍNH'}</p></div><strong>BL-{bill.id}</strong></header>
      <p>Phòng {bill.roomNumber} · Thuê giờ</p><p>Nhận phòng {new Date(bill.checkedIn).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</p>
      {bill.checkedOut && <p>Trả phòng {new Date(bill.checkedOut).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</p>}
      <div className="bill-table-scroll"><table className="bill-table"><thead><tr><th>Khoản thu</th><th>Số lượng</th><th>Đơn vị</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead><tbody>
        <tr><th scope="row">Phòng {bill.roomNumber}</th><td>1</td><td>Lượt</td><td>{money(bill.roomFee)}</td><td>{money(bill.roomFee)}</td></tr>
        {bill.charges.map(charge => <tr key={charge.id} className="bill-service"><td>{charge.name}</td><td>{new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 }).format(charge.quantity)}</td><td>{charge.unit}</td><td>{money(charge.unit_price)}</td><td>{money(charge.amount ?? Math.round(charge.quantity * charge.unit_price))}</td></tr>)}
      </tbody><tfoot><tr><th colSpan={4}>Tổng cộng (đồng)</th><td>{money(bill.total)}</td></tr></tfoot></table></div>
      <p>{bill.paid ? `Đã thanh toán · ${bill.paymentMethod === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'} · Thu ngân ${bill.checkoutActor}` : 'Số tiền phòng được cập nhật khi tải lại bảng kê và xác nhận thanh toán.'}</p>
    </section>}
    {bill && <div className="bill-toolbar"><button type="button" disabled={busy} onClick={() => window.print()}>In / Lưu PDF</button>{!bill.paid && <button type="button" disabled={busy} onClick={refreshBill}>Cập nhật bảng kê</button>}</div>}
    {action === 'checkout' && !paid && <form onSubmit={submit} className="checkout-payment-form"><label>Phương thức đã thu tiền<select name="method"><option value="CASH">Tiền mặt</option><option value="TRANSFER">Chuyển khoản</option></select></label><button className="primary" disabled={busy || !bill}>{busy ? 'Đang xử lý…' : 'Xác nhận đã thu đủ tiền và checkout'}</button></form>}
    </div>
    {!paid && action !== 'receipt' &&
    <form onSubmit={submit}>
      {action === 'checkout' && <input type="hidden" name="intent" value="charge" />}
      {action === 'checkin' ? <><p>Nhận phòng ngay, phương thức thuê giờ. Giá được lưu tại thời điểm check-in.</p><label>Giờ trả dự kiến<input name="expectedOut" type="datetime-local" required /></label><label>Loại khách<select value={kind} onChange={event => setKind(event.target.value)}><option value="VN_ADULT">Người lớn Việt Nam</option><option value="VN_CHILD">Trẻ em Việt Nam</option><option value="FOREIGN_ADULT">Người lớn nước ngoài</option><option value="FOREIGN_CHILD">Trẻ em nước ngoài</option></select></label><label>Họ tên<input name="name" required maxLength={200} /></label><label>Ngày sinh<input name="birthDate" type="date" required /></label><label>Giới tính<input name="gender" required={kind !== 'VN_CHILD'} /></label><label>CCCD / Passport<input name="document" required={kind !== 'VN_CHILD'} /></label>{kind.startsWith('FOREIGN') ? <label>Quốc tịch<input name="nationality" required /></label> : <label>Địa chỉ / Nơi ở<input name="address" required /></label>}</> : (action === 'services' || action === 'checkout') ? <><SalePicker selected={selectedItem} onSelect={setSelectedItem} />{selectedItem && <p>Đã chọn <strong>{selectedItem.name}</strong> · {money(selectedItem.price)} đồng/{selectedItem.unit}</p>}<label>Số lượng<input name="quantity" type="number" required min="0.001" max={selectedItem?.kind === 'PRODUCT' ? selectedItem.stock : undefined} step="0.001" defaultValue="1" /></label></> : <label>Phương thức đã thu tiền<select name="method"><option value="CASH">Tiền mặt</option><option value="TRANSFER">Chuyển khoản</option></select></label>}
      <button className="primary" disabled={busy || (action !== 'checkin' && !bill) || ((action === 'services' || action === 'checkout') && !selectedItem)}>{busy ? 'Đang xử lý…' : action === 'services' || action === 'checkout' ? 'Thêm vào bill' : 'Lưu'}</button>
    </form>}
    </div>
  </Modal>
}
