import Dropdown from './Dropdown'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { toInstant } from './bookingApi'
import Modal from './Modal'
import MoneyInput from './MoneyInput'
import SalePicker from './SalePicker'
import StayBill from './StayBill'
import type { Bill } from './StayBill'
import StayGuestFields from './StayGuestFields'
import { canSaveCharges, money, postCharges, postStay, readGuest, readStayResponse } from './stayApi'
import type { ChargeDraft } from './stayApi'
export default function StayForm({ roomId, version, action, onClose, onSaved, expectedStayId }: { roomId: number; version: number; action: string; expectedStayId?: number; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState<ChargeDraft>({})
  const [deferGuests, setDeferGuests] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [bill, setBill] = useState<Bill | null>(null)
  const [depositInput, setDepositInput] = useState('0')
  const canAllocateDeposit = action === 'checkout' && !bill?.paid
    && bill?.lastDepositRoom === false && (bill.depositRemaining ?? 0) > 0
  const depositLimit = Math.min(bill?.total ?? 0, bill?.depositRemaining ?? 0)
  const depositToApply = canAllocateDeposit ? Number(depositInput) : undefined
  const paymentBill = bill && depositToApply !== undefined
    ? { ...bill, depositApplied: depositToApply, balanceDue: bill.total - depositToApply }
    : bill
  const [paid, setPaid] = useState(false)
  const [combinedBill, setCombinedBill] = useState<Bill[]>([])
  const load = useCallback(async () => {
    const response = await fetch(`/api/v1/reception/rooms/${roomId}/stay${action === 'receipt' ? '/receipt' : ''}`)
    if (!response.ok) {
      const problem = await response.json().catch(() => null)
      throw new Error(problem?.detail ?? `Không tải được lượt lưu trú (HTTP ${response.status}).`)
    }
    const nextBill: Bill = await response.json()
    if (expectedStayId !== undefined && nextBill.id !== expectedStayId) {
      setBill(null)
      throw new Error('Lượt lưu trú đã thay đổi. Hãy mở lại bảng đặt phòng.')
    }
    setBill(nextBill)
    if (action === 'receipt' && nextBill.groupPaymentId) {
      const combined = await readStayResponse(await fetch(`/api/v1/reception/stay-group-payments/${nextBill.groupPaymentId}`),
        'Không tải được bill đoàn.')
      setCombinedBill(await combined.json())
    }
  }, [action, expectedStayId, roomId])
  useEffect(() => { if (action !== 'checkin') load().catch(error => setMessage(error.message)) }, [action, load])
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
    event.preventDefault(); if (busy) return; const formData = new FormData(event.currentTarget); const data = Object.fromEntries(formData); const addingCharge = action === 'services' || data.intent === 'charge'; setBusy(true); setMessage('')
    try {
      const path = `/rooms/${roomId}/stay`
      if (action === 'checkin') {
        await postStay(path, { version, expectedOut: toInstant(String(data.expectedOut)), bookingCode: String(data.bookingCode || "").trim() || undefined, deferGuests, guests: deferGuests ? [] : [readGuest(formData)] })
        onSaved()
        onClose()
      } else if (addingCharge) {
        if (!bill || !canSaveCharges(draft)) return
        await postCharges(roomId, bill.id, draft)
        setDraft({})
        await load()
        setMessage('Đã thêm khoản dịch vụ.')
        onSaved()
      } else {
        const response = await postStay(path + '/checkout', { stayId: bill?.id, version: bill?.version, expectedTotal: bill?.total, expectedBalance: paymentBill?.balanceDue, depositToApply,
          expectedDepositExcess: bill?.depositExcess, depositDecision: data.depositDecision || undefined, method: data.method ?? 'CASH' })
        setBill(await response.json())
        setPaid(true)
        onSaved()
      }
    } catch (error) { setMessage((error as Error).message); if (action === 'checkout') await load().catch(() => {}) } finally { setBusy(false) }
  }
  return <Modal title={action === 'checkin' ? 'Check in' : action === 'services' ? 'Hàng hóa và dịch vụ' : 'Thanh toán và check out'} busy={busy} wide={action !== 'checkin'} onClose={onClose}>
    {message && <p role="alert">{message}</p>}
    <div className={(action === 'services' || action === 'checkout') && !paid ? 'service-billing-layout' : undefined}>
    <div className="bill-side">
    {bill && <StayBill bills={combinedBill.length ? combinedBill : [paymentBill ?? bill]} />}
    {bill && <div className="bill-toolbar"><button type="button" disabled={busy} onClick={() => window.print()}>In / Lưu PDF</button>{!bill.paid && <button type="button" disabled={busy} onClick={refreshBill}>Cập nhật bảng kê</button>}</div>}
    {action === 'checkout' && !paid && <form onSubmit={submit} className="checkout-payment-form">
      {canAllocateDeposit && <label>Cọc đối trừ cho phòng này
        <MoneyInput name="depositToApply" rawValue={depositInput} onValueChange={setDepositInput} min={0} max={depositLimit} />
        <small>Cọc còn lại của phiếu {money(bill?.depositRemaining ?? 0)} đồng</small>
      </label>}
      {!!bill?.depositExcess && (bill.refundExcessRequired
        ? <label className="checkbox-label" key={bill.depositExcess}>
          <input type="checkbox" name="depositDecision" value="REFUND" required />
          Đã hoàn {money(bill.depositExcess)} đồng tiền cọc dư cho khách
        </label>
        : <label>Xử lý cọc dư<Dropdown name="depositDecision" required defaultValue="" key={bill.depositExcess}>
          <option value="">Chọn cách xử lý</option><option value="REFUND">Hoàn phần cọc dư</option><option value="KEEP">Giữ phần cọc dư</option>
        </Dropdown></label>)}
      {paymentBill?.balanceDue !== 0 && <label>Phương thức đã thu tiền<Dropdown name="method"><option value="CASH">Tiền mặt</option><option value="TRANSFER">Chuyển khoản</option></Dropdown></label>}
      <button className="primary" disabled={busy || !bill || (canAllocateDeposit && (depositInput === '' || Number(depositInput) > depositLimit))}>{busy ? 'Đang xử lý…' : paymentBill?.balanceDue === 0 ? 'Xác nhận checkout' : 'Xác nhận đã thu đủ tiền và checkout'}</button></form>}
    </div>
    {!paid && action !== 'receipt' &&
    <form onSubmit={submit}>
      {action === 'checkout' && <input type="hidden" name="intent" value="charge" />}
      {action === 'checkin' ? <><p>Hình thức thuê và tiền phòng được tính theo thời gian ở thực tế.</p><label>Mã đặt phòng (nếu có)<input name="bookingCode" /></label><label>Giờ trả dự kiến<input name="expectedOut" type="datetime-local" required /></label><label className="checkbox-label">
        <input type="checkbox" checked={deferGuests} onChange={event => setDeferGuests(event.target.checked)} /> Nhập thông tin khách sau
      </label><div hidden={deferGuests}><fieldset disabled={deferGuests || busy}><legend>Thông tin khách lưu trú</legend><StayGuestFields /></fieldset></div></> : (action === 'services' || action === 'checkout') ? <fieldset className="sale-picker-fields" disabled={busy}>
        <SalePicker roomId={roomId} draft={draft} onChange={setDraft} catalogVersion={bill?.version} />
      </fieldset> : <label>Phương thức đã thu tiền<Dropdown name="method"><option value="CASH">Tiền mặt</option><option value="TRANSFER">Chuyển khoản</option></Dropdown></label>}
      <button className="primary" disabled={busy || (action !== 'checkin' && !bill) || ((action === 'services' || action === 'checkout') && !canSaveCharges(draft))}>{busy ? 'Đang xử lý…' : action === 'services' || action === 'checkout' ? 'Thêm vào bill' : 'Check in'}</button>
    </form>}
    </div>
  </Modal>
}
