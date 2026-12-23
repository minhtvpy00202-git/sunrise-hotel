import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { hotelDate, modeLabel } from './bookingApi'
import type { BookingReceipt } from './bookingApi'
import { money } from './stayApi'

const roomTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
})
const printRoomTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
})
const amount = (value: number) => `${money(value)} đ`

function ReceiptContent({ receipt, online, printing = false, actions, footer, children }: {
  receipt: BookingReceipt; online: boolean; printing?: boolean; actions?: ReactNode; footer?: ReactNode; children?: ReactNode
}) {
  const status = receipt.status === 'CONFIRMED' ? 'Đã xác nhận' : receipt.status === 'HELD'
    ? 'Đang giữ phòng, chờ cọc' : 'Đã hết hạn giữ phòng'
  const code = receipt.code.slice(0, 8).toUpperCase()
  const received = receipt.rooms.filter(room => room.checked_in).length
  const formatTime = (value: string) => (printing ? printRoomTime : roomTime).format(new Date(value))
  return <article className="booking-ticket">
    {printing && <div className="booking-ticket-print-heading"><span>Sunrise Hotel</span><h1>Phiếu đặt phòng</h1></div>}
    <div className="booking-ticket-heading">
      <h2><span className="sr-only">Mã đặt phòng </span>#{code}</h2>
      <span className="booking-ticket-status" data-status={receipt.status}>{status}</span>
      <span className="booking-ticket-party"><strong>{receipt.guest_name}</strong> · {receipt.guests} khách · {receipt.rooms.length} phòng</span>
      {actions && <div className="booking-ticket-actions">{actions}</div>}
      {printing && <div className="booking-ticket-full-code">Mã đầy đủ {receipt.code}</div>}
      {receipt.status === 'HELD' && receipt.expires_at && <div className="booking-ticket-full-code">Giữ phòng đến {hotelDate(receipt.expires_at)}</div>}
    </div>
    <ul className="booking-ticket-rooms" aria-label="Phòng đã đặt">
      {receipt.rooms.map((room, index) => <li key={room.room_id ?? index}>
        <strong>Phòng {room.number} <span>({room.type})</span></strong>
        <span>{formatTime(room.starts_at)} → {formatTime(room.ends_at)} <span>· {modeLabel[room.mode]}</span></span>
        <strong className="booking-ticket-price">{amount(room.total)}</strong>
        {!!room.price_breakdown?.length && <div className="booking-ticket-breakdown">
          {room.price_breakdown.map(line => {
            const unit = line.label === 'Tiền ngày' ? ' ngày' : line.label === 'Tiền đêm' ? ' đêm'
              : line.label.includes('giờ đầu') || line.label.includes('giờ tiếp') ? ' giờ' : ''
            return <span key={`${line.label}-${line.unitPrice}`}>
              {line.label} · {line.quantity}{unit} × {amount(line.unitPrice)} = {amount(line.quantity * line.unitPrice)}
            </span>
          })}
        </div>}
      </li>)}
    </ul>
    <dl className="booking-ticket-totals">
      <div><dt>Tổng tiền phòng</dt><dd>{amount(receipt.total)}</dd></div>
      <div><dt>Cọc yêu cầu</dt><dd>{amount(receipt.deposit_due)}</dd></div>
      <div><dt>Cọc đã nhận</dt><dd>{amount(receipt.deposit_paid)}</dd></div>
      {!online && !printing && <div><dt>Đã nhận phòng</dt><dd>{received}/{receipt.rooms.length}</dd></div>}
      {printing && <div><dt>{receipt.deposit_paid > receipt.total ? 'Cọc dư dự kiến' : 'Còn lại dự kiến'}</dt>
        <dd>{amount(Math.abs(receipt.total - receipt.deposit_paid))}</dd></div>}
    </dl>
    {online && receipt.status === 'HELD' && <p className="booking-ticket-note">
      Liên hệ lễ tân và cung cấp mã đặt phòng để được hướng dẫn đặt cọc trước khi hết hạn giữ phòng.
    </p>}
    {footer && <div className="booking-ticket-footer">{footer}</div>}
    {children && <div className="booking-ticket-extra">{children}</div>}
  </article>
}

export default function BookingReceiptView({ receipt, online = false, footer, children }: {
  receipt: BookingReceipt; online?: boolean; footer?: ReactNode; children?: ReactNode
}) {
  const [printing, setPrinting] = useState(false)
  const [copyMessage, setCopyMessage] = useState('')
  useEffect(() => {
    if (!printing) return
    const finish = () => setPrinting(false)
    window.addEventListener('afterprint', finish)
    return () => window.removeEventListener('afterprint', finish)
  }, [printing])

  function printReceipt() {
    flushSync(() => setPrinting(true))
    window.print()
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(receipt.code)
      setCopyMessage('Đã sao chép mã phiếu.')
    } catch {
      setCopyMessage(receipt.code)
    }
  }

  return <>
    <ReceiptContent receipt={receipt} online={online} footer={footer} actions={<>
      <details className="booking-ticket-code"><summary>Mã đầy đủ</summary><span>{receipt.code}</span></details>
      <button type="button" onClick={copyCode}>Sao chép mã</button>
      <button className="primary" type="button" onClick={printReceipt}>In / Lưu PDF</button>
    </>}>
      {copyMessage && <p role="status">{copyMessage}</p>}
      {children}
    </ReceiptContent>
    {printing && createPortal(<div className="booking-print-sheet" aria-hidden="true">
      <ReceiptContent receipt={receipt} online printing />
    </div>, document.body)}
  </>
}
