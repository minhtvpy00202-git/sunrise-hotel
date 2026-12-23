import Dropdown from './Dropdown'
import { useState } from 'react'
import type { FormEvent } from 'react'
import MoneyInput from './MoneyInput'
export default function WarehouseCatalog() {
  const [kind, setKind] = useState('PRODUCT')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form=event.currentTarget; const data=Object.fromEntries(new FormData(form)); setBusy(true)
    try {
      const token=await fetch('/api/v1/session/csrf'); if (!token.ok) throw new Error('Không lấy được phiên bảo mật.')
      const csrf=await token.json()
      const response=await fetch('/api/v1/warehouse/catalog', { method:'POST', headers:{'Content-Type':'application/json',[csrf.headerName]:csrf.token}, body:JSON.stringify({...data, price:Number(data.price),stock:kind === 'PRODUCT' ? Number(data.stock) : 0,forSale:data.forSale==='on'}) })
      if (!response.ok) throw new Error('Chưa lưu được mặt hàng. Kiểm tra quyền và thông tin.')
      form.reset(); setKind('PRODUCT'); setMessage('Đã nhập danh mục bán hàng.')
    } catch(error) { setMessage((error as Error).message) } finally { setBusy(false) }
  }
  return <section id="content" className="management-content"><h1>Danh mục kho bán hàng</h1>{message && <p role="status">{message}</p>}<form className="form-card" onSubmit={submit}><label>Tên<input name="name" required maxLength={200}/></label><label>Đơn vị<input name="unit" required maxLength={40}/></label><label>Phân loại<Dropdown name="kind" value={kind} onChange={event => setKind(event.target.value)}><option value="PRODUCT">Hàng hóa</option><option value="SERVICE">Dịch vụ</option></Dropdown></label><label>Giá bán (đồng)<MoneyInput name="price"/></label>{kind === 'PRODUCT' && <label>Số lượng nhập<input name="stock" type="number" min="0" step="0.001" required defaultValue="0"/></label>}<label className="checkbox-label"><input type="checkbox" name="forSale"/>Cho phép lễ tân bán hàng hóa/dịch vụ này</label><button disabled={busy}>Lưu</button></form></section>
}
