import { readStayResponse } from './stayApi'

export async function bookingRequest<T>(path: string, method = 'GET', payload?: object,
  fallback = 'Chưa thực hiện được thao tác đặt phòng.'): Promise<T> {
  const headers: Record<string, string> = {}
  if (method !== 'GET') {
    const token = await readStayResponse(await fetch('/api/v1/session/csrf'), 'Không lấy được phiên bảo mật.')
    const csrf = await token.json()
    headers[csrf.headerName] = csrf.token
    headers['Content-Type'] = 'application/json'
  }
  const response = await readStayResponse(await fetch('/api/v1' + path, {
    method, headers, cache: 'no-store', body: payload === undefined ? undefined : JSON.stringify(payload),
  }), fallback)
  const body = await response.text()
  return body ? JSON.parse(body) as T : null as T
}

export const modeLabel: Record<string, string> = { HOUR: 'Theo giờ', DAY: 'Theo ngày', NIGHT: 'Qua đêm' }
export const depositLabel: Record<string, string> = {
  FIRST_UNIT: 'Tổng giá giờ đầu hoặc một đêm của các phòng', PERCENT: 'Tỷ lệ trên tổng tiền phòng', FIXED: 'Số tiền cố định',
}

export type Interval = { startsAt: string; endsAt: string }
export type RoomOption = { id: number; number: string | null; type: string; description: string | null; capacity: number | null; coverId: number | null;
  price: { mode: string; total: number; parts: { label: string; date: string; unitPrice: number; quantity: number }[] } }
export type Quote = { rooms: RoomOption[]; total: number; deposit: number; depositRequired: boolean; depositMethod: string; capacity: number }
export type BookingPriceLine = { label: string; quantity: number; unitPrice: number }
export type BookingReceipt = { id: number; code: string; guest_name: string; phone: string; guests: number; total: number;
  deposit_due: number; deposit_paid: number; status: string; expires_at: string | null;
  revision: number; change_arrival: string | null; has_stay: boolean; change_cutoff_hours: number;
  rooms: { room_id: number; checked_in?: boolean; number: string; type: string; starts_at: string; ends_at: string; mode: string; total: number; price_breakdown?: BookingPriceLine[] }[] }

export const hotelDate = (value: string) => new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
export const toInstant = (value: string) => new Date(value + '+07:00').toISOString()

const hotelInputFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit',
})
export const toHotelInput = (value: string) => hotelInputFormat.format(new Date(value)).replace(' ', 'T')
