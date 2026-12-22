import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import Modal from './Modal'
import SalePicker from './SalePicker'
import StayBill from './StayBill'
import type { Bill } from './StayBill'
import StayGuestFields from './StayGuestFields'
import { canSaveCharges, postCharges, postStay, readGuest, readStayResponse } from './stayApi'
import type { ChargeDraft } from './stayApi'
export default function StayForm({ roomId, version, action, onClose, onSaved }: { roomId: number; version: number; action: string; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState<ChargeDraft>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [bill, setBill] = useState<Bill | null>(null)
  const [paid, setPaid] = useState(false)
  const [combinedBill, setCombinedBill] = useState<Bill[]>([])
  const load = useCallback(async () => {
    const response = await fetch(`/api/v1/reception/rooms/${roomId}/stay${action === 'receipt' ? '/receipt' : ''}`)
    if (!response.ok) {
      const problem = await response.json().catch(() => null)
      throw new Error(problem?.detail ?? `Không tải được lượt lưu trú (HTTP ${response.status}).`)
    }
    const nextBill: Bill = await response.json()
    setBill(nextBill)
    if (action === 'receipt' && nextBill.groupPaymentId) {
      const combined = await readStayResponse(await fetch(`/api/v1/reception/stay-group-payments/${nextBill.groupPaymentId}`),
        'Không tải được bill đoàn.')
      setCombinedBill(await combined.json())
    }
  }, [action, roomId])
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
        await postStay(path, { version, mode: 'HOUR', expectedOut: new Date(String(data.expectedOut)).toISOString(), guests: [readGuest(formData)] })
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
        const response = await postStay(path + '/checkout', { stayId: bill?.id, version: bill?.version, expectedTotal: bill?.total, method: data.method })
        setBill(await response.json())
        setPaid(true)
        onSaved()
      }
    } catch (error) { setMessage((error as Error).message); if (action === 'checkout') await load().catch(() => {}) } finally { setBusy(false) }
  }
  return <Modal title={action === 'checkin' ? 'Check in khách vãng lai' : action === 'services' ? 'Hàng hóa và dịch vụ' : 'Thanh toán và check out'} busy={busy} wide={action !== 'checkin'} onClose={onClose}>
    {message && <p role="alert">{message}</p>}
    <div className={(action === 'services' || action === 'checkout') && !paid ? 'service-billing-layout' : undefined}>
    <div className="bill-side">
    {bill && <StayBill bills={combinedBill.length ? combinedBill : [bill]} />}
    {bill && <div className="bill-toolbar"><button type="button" disabled={busy} onClick={() => window.print()}>In / Lưu PDF</button>{!bill.paid && <button type="button" disabled={busy} onClick={refreshBill}>Cập nhật bảng kê</button>}</div>}
    {action === 'checkout' && !paid && <form onSubmit={submit} className="checkout-payment-form"><label>Phương thức đã thu tiền<select name="method"><option value="CASH">Tiền mặt</option><option value="TRANSFER">Chuyển khoản</option></select></label><button className="primary" disabled={busy || !bill}>{busy ? 'Đang xử lý…' : 'Xác nhận đã thu đủ tiền và checkout'}</button></form>}
    </div>
    {!paid && action !== 'receipt' &&
    <form onSubmit={submit}>
      {action === 'checkout' && <input type="hidden" name="intent" value="charge" />}
      {action === 'checkin' ? <><p>Nhận phòng ngay, phương thức thuê giờ. Giá được lưu tại thời điểm check-in.</p><label>Giờ trả dự kiến<input name="expectedOut" type="datetime-local" required /></label><StayGuestFields /></> : (action === 'services' || action === 'checkout') ? <fieldset className="sale-picker-fields" disabled={busy}>
        <SalePicker draft={draft} onChange={setDraft} catalogVersion={bill?.version} />
      </fieldset> : <label>Phương thức đã thu tiền<select name="method"><option value="CASH">Tiền mặt</option><option value="TRANSFER">Chuyển khoản</option></select></label>}
      <button className="primary" disabled={busy || (action !== 'checkin' && !bill) || ((action === 'services' || action === 'checkout') && !canSaveCharges(draft))}>{busy ? 'Đang xử lý…' : action === 'services' || action === 'checkout' ? 'Thêm vào bill' : 'Lưu'}</button>
    </form>}
    </div>
  </Modal>
}
