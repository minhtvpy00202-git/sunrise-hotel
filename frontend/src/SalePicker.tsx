import { useEffect, useState } from 'react'
import MoneyInput from './MoneyInput'
import { money } from './stayApi'
import type { ChargeDraft, SaleItem } from './stayApi'

const maxQuantity = 999999999.999
const formatQuantity = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 })
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd')

export default function SalePicker({ draft, onChange, catalogVersion }: {
  draft: ChargeDraft; onChange: (draft: ChargeDraft) => void; catalogVersion?: number
}) {
  const [items, setItems] = useState<SaleItem[]>([])
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('')
  const [message, setMessage] = useState('Đang tải danh mục…')
  useEffect(() => {
    fetch('/api/v1/reception/catalog').then(async response => {
      if (!response.ok) throw new Error('Không tải được danh mục kho.')
      setItems(await response.json())
      setMessage('')
    }).catch(error => setMessage(error.message))
  }, [catalogVersion])

  function changeQuantity(item: SaleItem, quantity: string) {
    onChange({ ...draft, [item.id]: { item, quantity, requestId: draft[item.id]?.requestId ?? crypto.randomUUID() } })
  }

  const overStock = Object.values(draft).find(({ item, quantity }) => item.kind === 'PRODUCT' && Number(quantity) > item.stock)
  const visible = items.filter(item => (!kind || item.kind === kind) && normalize(item.name).includes(normalize(query)))
  return <>
    <label>Tìm hàng hóa, dịch vụ<input type="search" value={query} onChange={event => setQuery(event.target.value)}
      placeholder="Nhập tên, ví dụ nước" /></label>
    <div className="sale-kind-badges" aria-label="Lọc hàng hóa và dịch vụ">
      {[['PRODUCT', 'Hàng hóa'], ['SERVICE', 'Dịch vụ']].map(([value, label]) => <button type="button" key={value}
        aria-pressed={kind === value} onClick={() => setKind(current => current === value ? '' : value)}>{label}</button>)}
    </div>
    {message && <p role="status">{message}</p>}
    <div className="sale-table-scroll"><table className="sale-table">
      <caption className="sr-only">Danh sách hàng hóa và dịch vụ</caption>
      <thead><tr><th scope="col">Tên</th><th scope="col">Đơn vị</th><th scope="col">Đơn giá (đồng)</th>
        <th scope="col">Tồn</th><th scope="col">Số lượng</th></tr></thead>
      <tbody>{visible.map(item => {
        const quantity = draft[item.id]?.quantity ?? '0'
        const amount = Number(quantity)
        const limit = item.kind === 'PRODUCT' ? Math.min(item.stock, maxQuantity) : maxQuantity
        const label = `${item.name} (${item.unit})`
        function step(delta: number) {
          const next = Math.max(0, Math.min(limit, Math.round((amount + delta) * 1000) / 1000))
          changeQuantity(item, String(next))
        }
        return <tr key={item.id} className={amount > 0 ? 'sale-row-selected' : undefined}>
          <th scope="row">{item.name}</th><td>{item.unit}</td><td>{money(item.price)}</td>
          <td>{item.kind === 'PRODUCT' ? formatQuantity.format(item.stock) : '—'}</td>
          <td>{limit <= 0 ? 'Hết hàng' : <div className="sale-quantity-stepper">
            <button type="button" aria-label={`Giảm số lượng ${label}`} disabled={amount <= 0} onClick={() => step(-1)}>−</button>
            <MoneyInput label={`Số lượng ${label}`} rawValue={quantity} onValueChange={value => changeQuantity(item, value)}
              fractionDigits={3} min={0} max={limit} />
            <button type="button" aria-label={`Tăng số lượng ${label}`} disabled={amount >= limit} onClick={() => step(1)}>+</button>
          </div>}</td>
        </tr>
      })}</tbody>
    </table></div>
    {overStock && <p role="alert">Số lượng {overStock.item.name} vượt tồn kho.</p>}
    {!message && !visible.length && <p>Không có mặt hàng phù hợp được thủ kho đánh dấu bán.</p>}
  </>
}
