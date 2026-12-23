import Dropdown from './Dropdown'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import Modal from './Modal'
import SalePicker from './SalePicker'
import StayBill from './StayBill'
import type { Bill } from './StayBill'
import { canSaveCharges, money, postCharges, postStay, readStayResponse } from './stayApi'
import type { ChargeDraft } from './stayApi'

export default function GroupCheckout({ groupId, roomId, onClose, onSaved }: {
  groupId: string; roomId?: number; onClose: () => void; onSaved: (count: number) => void
}) {
  const path = `/stay-groups/${groupId}`
  const [bills, setBills] = useState<Bill[]>([])
  const [selectedIds, setSelectedIds] = useState<number[] | null>(null)
  const [chargeBillId, setChargeBillId] = useState<number>()
  const [paid, setPaid] = useState<Bill[]>([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [chargeError, setChargeError] = useState('')
  const [draft, setDraft] = useState<ChargeDraft>({})

  const load = useCallback(async () => {
    try {
      const response = await readStayResponse(await fetch('/api/v1/reception' + path + '/bills'), 'Không tải được bảng kê đoàn.')
      setBills(await response.json())
    } catch (failure) {
      setBills([])
      throw failure
    }
  }, [path])

  useEffect(() => {
    load().catch(failure => setError(failure.message)).finally(() => setBusy(false))
  }, [load])

  const chargeBill = bills.find(bill => bill.id === chargeBillId)
  const selected = bills.filter(bill => selectedIds?.includes(bill.id) ?? bill.roomId === roomId)
  const total = selected.reduce((sum, bill) => sum + bill.total, 0)
  const allSelected = bills.length > 0 && selected.length === bills.length

  async function refresh() {
    setError('')
    setBusy(true)
    try {
      await load()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function checkout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !selected.length) return
    const method = new FormData(event.currentTarget).get('method')
    setError('')
    setBusy(true)
    try {
      const response = await postStay(path + '/checkout', {
        method,
        rooms: selected.map(bill => ({
          roomId: bill.roomId, stayId: bill.id, version: bill.version, expectedTotal: bill.total,
        })),
      })
      setPaid(await response.json())
      onSaved(selected.length)
    } catch (failure) {
      setError((failure as Error).message)
      await load().catch(() => {})
    } finally {
      setBusy(false)
    }
  }

  async function addCharge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !chargeBill || !canSaveCharges(draft)) return
    setChargeError('')
    setBusy(true)
    try {
      await postCharges(chargeBill.roomId, chargeBill.id, draft)
      setChargeBillId(undefined)
      setDraft({})
      await refresh()
    } catch (failure) {
      setChargeError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return <Modal title={paid.length ? 'Bill đã thanh toán' : 'Thanh toán và check out đoàn'} wide busy={busy} onClose={onClose}>
    {error && <p role="alert">{error}</p>}
    {paid.length > 0 ? <>
      <StayBill bills={paid} />
      <div className="bill-toolbar"><button onClick={() => window.print()}>In / Lưu PDF</button></div>
    </> : <>
      <div className="group-stay-layout">
        <fieldset disabled={busy} className="group-room-picker">
          <legend>Phòng đang lưu trú trong đoàn</legend>
          <label className="group-room-option">
            <input type="checkbox" checked={allSelected} disabled={!bills.length}
              ref={element => { if (element) element.indeterminate = selected.length > 0 && !allSelected }}
              onChange={event => setSelectedIds(event.target.checked ? bills.map(bill => bill.id) : [])} />
            Chọn tất cả phòng
          </label>
          <div className="group-room-list">
            {bills.map(bill => <div className="group-bill-option" key={bill.id}>
              <label className="group-room-option">
                <input type="checkbox" checked={selected.some(entry => entry.id === bill.id)} onChange={event => {
                  const ids = selected.map(entry => entry.id)
                  setSelectedIds(event.target.checked ? [...ids, bill.id] : ids.filter(id => id !== bill.id))
                }} />
                <span><strong>Phòng {bill.roomNumber}</strong><br />{money(bill.total)} đồng</span>
              </label>
              <button type="button" aria-label={`Thêm hàng hóa hoặc dịch vụ phòng ${bill.roomNumber}`}
                aria-haspopup="dialog" onClick={() => {
                  setChargeBillId(bill.id)
                  setChargeError('')
                  setDraft({})
                }}>Thêm phí</button>
            </div>)}
          </div>
          {!bills.length && !busy && !error && <p>Đoàn đã trả hết phòng.</p>}
        </fieldset>
        <div className="group-bill-detail">
          {selected.length > 0 ? <StayBill bills={selected} /> :
            !busy && bills.length > 0 && <p role="status">Chọn phòng bên trái để xem bảng kê tính tiền.</p>}
          <div className="bill-toolbar">
            <button type="button" disabled={busy} onClick={refresh}>Cập nhật bảng kê</button>
          </div>
        </div>
      </div>
      <form onSubmit={checkout} className="checkout-payment-form">
        <div className="group-stay-actions">
          <div aria-live="polite"><strong>{money(total)} đồng</strong><br />{selected.length} phòng được chọn</div>
          <label>Phương thức đã thu tiền<Dropdown name="method" disabled={busy}>
            <option value="CASH">Tiền mặt</option><option value="TRANSFER">Chuyển khoản</option>
          </Dropdown></label>
          <button className="primary" disabled={busy || !selected.length}>
            {busy ? 'Đang xử lý…' : 'Xác nhận đã thu tiền và check out'}
          </button>
        </div>
      </form>
    </>}
    {chargeBill && <Modal title={`Thêm khoản thu phòng ${chargeBill.roomNumber}`} draggable busy={busy}
      onClose={() => setChargeBillId(undefined)}>
      <form onSubmit={addCharge}>
        {chargeError && <p role="alert">{chargeError}</p>}
        <fieldset disabled={busy} className="group-room-picker room-charge-picker">
          <legend>Hàng hóa và dịch vụ</legend>
          <SalePicker roomId={chargeBill.roomId} draft={draft} onChange={setDraft} />
        </fieldset>
        <button className="primary" disabled={busy || !canSaveCharges(draft)}>{busy ? 'Đang lưu…' : 'Thêm vào bảng kê'}</button>
      </form>
    </Modal>}
  </Modal>
}
