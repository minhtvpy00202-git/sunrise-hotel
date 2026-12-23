import Dropdown from './Dropdown'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import MoneyInput from './MoneyInput'
import { bookingRequest, depositLabel } from './bookingApi'

type Settings = { depositRequired: boolean; depositMethod: string; depositValue: number; depositMin: number;
  depositMax?: number; changeCutoffHours: number; dayIn?: string; dayOut?: string; nightIn?: string; nightOut?: string }
const path = '/owner/booking-settings'

export default function BookingSettings() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [method, setMethod] = useState('FIRST_UNIT')
  const [busy, setBusy] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    bookingRequest<Settings | null>(path).then(config => {
      setSettings(config)
      setMethod(config?.depositMethod ?? 'FIRST_UNIT')
      setLoaded(true)
    }).catch(error => setMessage(error.message)).finally(() => setBusy(false))
  }, [])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const time = (key: string) => values.get(key) || null
    setBusy(true)
    setMessage('')
    try {
      await bookingRequest(path, 'PUT', {
        depositRequired: values.has('required'), depositMethod: method,
        depositValue: Number(values.get('depositValue') ?? 0), depositMin: Number(values.get('depositMin') ?? 0),
        depositMax: values.get('depositMax') ? Number(values.get('depositMax')) : null,
        changeCutoffHours: Number(values.get('changeCutoffHours')),
        dayIn: time('dayIn'), dayOut: time('dayOut'), nightIn: time('nightIn'), nightOut: time('nightOut'),
      })
      setMessage('Đã lưu cấu hình đặt phòng.')
    } catch (failure) {
      setMessage((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return <section id="content" className="management-content booking-workspace">
    <h1>Cấu hình đặt phòng</h1>
    {message && <p className="booking-feedback" role="status">{message}</p>}
    {loaded && <form className="booking-panel booking-settings" onSubmit={save}>
      <fieldset disabled={busy}><legend>Tiền cọc</legend>
        <label className="checkbox-label"><input type="checkbox" name="required" defaultChecked={settings?.depositRequired} />
          Bắt buộc đặt cọc</label>
        <label>Cách tính cọc<Dropdown value={method} onChange={event => setMethod(event.target.value)}>
          {Object.entries(depositLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </Dropdown></label>
        {method === 'FIXED' && <label>Số tiền cố định (đồng)<MoneyInput name="depositValue"
          defaultValue={settings?.depositMethod === method ? settings.depositValue : undefined} /></label>}
        {method === 'PERCENT' && <div className="booking-fields">
          <label>Tỷ lệ (%)
            <MoneyInput name="depositValue" fractionDigits={2} min={0} max={100}
              defaultValue={settings?.depositMethod === method ? settings.depositValue : undefined} />
          </label>
          <label>Cọc tối thiểu (đồng)<MoneyInput name="depositMin" defaultValue={settings?.depositMin ?? 0} /></label>
          <label>Cọc tối đa (đồng)<MoneyInput name="depositMax" defaultValue={settings?.depositMax}
            optional /></label>
        </div>}
      </fieldset>
      <fieldset disabled={busy}><legend>Thay đổi đặt phòng</legend>
        <label>Số giờ tối thiểu trước giờ nhận phòng
          <MoneyInput name="changeCutoffHours" defaultValue={settings?.changeCutoffHours ?? 24} min={0} max={8784} />
        </label>
        <p>Tính từ giờ nhận sớm nhất trên phiếu. Nhập 0 để cho phép đổi đến trước giờ nhận phòng.</p>
      </fieldset>
      <fieldset disabled={busy}><legend>Khung giờ tính giá (giờ Việt Nam)</legend>
        <p>Để trống cả hai giờ của một gói nếu chưa mở đặt gói đó.</p>
        <div className="booking-fields">
          <label>Nhận phòng gói ngày<input type="time" name="dayIn" defaultValue={settings?.dayIn} /></label>
          <label>Trả phòng gói ngày<input type="time" name="dayOut" defaultValue={settings?.dayOut} /></label>
          <label>Bắt đầu khung đêm<input type="time" name="nightIn" defaultValue={settings?.nightIn} /></label>
          <label>Kết thúc khung đêm<input type="time" name="nightOut" defaultValue={settings?.nightOut} /></label>
        </div>
      </fieldset>
      <button className="primary" disabled={busy}>Lưu cấu hình</button>
    </form>}
  </section>
}
