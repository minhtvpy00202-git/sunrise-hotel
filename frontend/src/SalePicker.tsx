import { useEffect, useState } from 'react'
export type SaleItem = { id: number; name: string; unit: string; kind: string; price: number; stock: number }
export default function SalePicker({ selected, onSelect }: { selected: SaleItem | null; onSelect: (item: SaleItem) => void }) {
  const [items, setItems] = useState<SaleItem[]>([])
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('')
  const [message, setMessage] = useState('Đang tải danh mục…')
  useEffect(() => { fetch('/api/v1/reception/catalog').then(async response => {
    if (!response.ok) throw new Error('Không tải được danh mục kho.')
    setItems(await response.json()); setMessage('')
  }).catch(error => setMessage(error.message)) }, [])
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd')
  const visible = items.filter(item => (!kind || item.kind === kind) && normalize(item.name).includes(normalize(query)))
  return <><label>Tìm hàng hóa, dịch vụ<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Nhập tên, ví dụ nước" /></label><div className="sale-kind-badges" aria-label="Lọc hàng hóa và dịch vụ">{[["PRODUCT", "Hàng hóa"], ["SERVICE", "Dịch vụ"]].map(([value, label]) => <button type="button" key={value} aria-pressed={kind === value} onClick={() => setKind(current => current === value ? "" : value)}>{label}</button>)}</div>
    {message && <p role="status">{message}</p>}<div className="sale-table-scroll"><table className="sale-table"><caption className="sr-only">Danh sách hàng hóa và dịch vụ</caption><thead><tr><th scope="col">Tên</th><th scope="col">Đơn vị</th><th scope="col">Đơn giá (đồng)</th><th scope="col">Tồn</th><th scope="col">Chọn</th></tr></thead><tbody>{visible.map(item => <tr key={item.id} className={selected?.id === item.id ? 'sale-row-selected' : undefined}><th scope="row">{item.name}</th><td>{item.unit}</td><td>{new Intl.NumberFormat('vi-VN').format(item.price)}</td><td>{item.kind === 'PRODUCT' ? new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 }).format(item.stock) : '—'}</td><td><button type="button" aria-label={`Chọn ${item.name}`} aria-pressed={selected?.id === item.id} disabled={item.kind === 'PRODUCT' && item.stock <= 0} onClick={() => onSelect(item)}>{selected?.id === item.id ? 'Đã chọn' : item.kind === 'PRODUCT' && item.stock <= 0 ? 'Hết hàng' : 'Chọn'}</button></td></tr>)}</tbody></table></div>{!message && !visible.length && <p>Không có mặt hàng phù hợp được thủ kho đánh dấu bán.</p>}</>
}
