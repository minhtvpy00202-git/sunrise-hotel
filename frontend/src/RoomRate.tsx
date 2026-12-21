import MoneyInput from './MoneyInput'
import { useEffect, useState } from 'react'

export const fields = [
  ['dayPrice', 'Giá ngày'], ['nightPrice', 'Giá đêm'],
  ['firstHour', 'Thuê giờ — giờ đầu'], ['nextHour', 'Thuê giờ — giờ tiếp theo'],
  ['earlyFirst', 'Nhận sớm — giờ đầu'], ['earlyNext', 'Nhận sớm — giờ tiếp theo'],
  ['lateFirst', 'Trả trễ — giờ đầu'], ['lateNext', 'Trả trễ — giờ tiếp theo'],
] as const
type Rate = Record<(typeof fields)[number][0], number> & { version: number }

export default function RoomRate({ id }: { id?: number }) {
  const [rate, setRate] = useState<Rate | null>(null)
  const [loading, setLoading] = useState(!!id)
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    fetch(`/api/v1/room-types/${id}/rate`, { signal: controller.signal }).then(async response => {
      if (response.status === 404) return
      if (!response.ok) throw new Error('Không tải được bảng giá.')
      setRate(await response.json())
    }).catch(error => { if (error.name !== 'AbortError') setMessage(error.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [id])
  if (loading) return <fieldset><p role="status">Đang tải bảng giá…</p><input required aria-label="Đang tải bảng giá" value="" readOnly /></fieldset>
  return <fieldset className="rate-fields" ><legend>Bảng giá (đồng)</legend>{message && <><p role="alert">{message}</p><input required aria-label="Bảng giá chưa tải được" value="" readOnly /></>}
    <input type="hidden" name="rateVersion" value={rate?.version ?? ''} />
    {fields.map(([key, label]) => <label key={key}>{label}<MoneyInput key={`${key}-${rate?.version ?? "new"}`} name={key} defaultValue={rate?.[key]} /></label>)}
  </fieldset>
}
