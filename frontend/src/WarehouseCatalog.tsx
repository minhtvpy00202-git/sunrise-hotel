import { useCallback, useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { bookingRequest, hotelDate } from './bookingApi'
import { money } from './stayApi'
import { foldSearch, useLocalDirectory } from './useLocalDirectory'
import Dropdown from './Dropdown'
import Modal from './Modal'
import MoneyInput from './MoneyInput'
import './WarehouseCatalog.css'

function warehouseRequest<T>(path: string, method?: string, payload?: object) {
  return bookingRequest<T>('/warehouse' + path, method, payload, 'Chưa thực hiện được thao tác quản lý kho.')
}

const referenceLabels = { units: 'Đơn vị tính', suppliers: 'Nhà cung cấp', brands: 'Nhãn hiệu', categories: 'Loại hàng' }
const menu = {
  sale: 'Danh mục kho bán hàng', products: 'Hàng hóa', services: 'Dịch vụ',
  documents: 'Phiếu nhập / xuất', inventory: 'Tồn kho', ...referenceLabels,
}
function isReferenceTab(tab: keyof typeof menu): tab is keyof typeof referenceLabels {
  return Object.hasOwn(referenceLabels, tab)
}
type RefKind = keyof typeof referenceLabels
type Tab = keyof typeof menu
type Reference = { id: number; kind: RefKind; name: string; contact?: string; code?: string; parent_id?: number | null; conversion?: number | null }
type Item = {
  id: number; name: string; kind: 'PRODUCT' | 'SERVICE'; price: number; for_sale: boolean;
  stock: number; unit: string; category?: string; brand?: string; unit_id: number; category_id?: number; brand_id?: number; room_id?: number; room_number?: string
}
type Movement = {
  id: number; kind: 'IN' | 'OUT'; item_name: string; actor: string; supplier?: string; recipient?: string; room_name?: string; item_id: number;
  recorded_at: string; quantity: number; unit: string; unit_price?: number; vat_percent?: number; category?: string; brand?: string; stock_quantity?: number; stock_unit?: string
}
type Inventory = { at: string; actor: string; rows: Item[] }
type Room = { id: number; number: string; active: boolean }
type Editor =
  | { type: 'reference'; kind: RefKind; row?: Reference }
  | { type: 'item'; kind: Item['kind']; row?: Item }
  | { type: 'receive' | 'issue' }
  | { type: 'view' | 'delete'; row: Item }
  | { type: 'deleteReference'; row: Reference }
  | { type: 'document'; row: Movement }

const quantity = (value: number) => value.toLocaleString('vi-VN', { maximumFractionDigits: 3 })
const currency = (value: number) => money(value) + ' đ'
const matches = (query: string, ...fields: (string | number | undefined)[]) =>
  foldSearch(fields.filter(value => value != null).join(' ')).includes(foldSearch(query.trim()))
const docName = (kind: Movement['kind']) => kind === 'IN' ? 'Phiếu nhập' : 'Phiếu xuất'

const inventoryKey = (row: Item) => `${row.room_id ?? 0}-${row.id}`
const unitLabel = (unit: Reference, units: Map<number, Reference>) => {
  const parent = unit.parent_id ? units.get(unit.parent_id) : undefined
  return [unit.name, unit.code, parent?.name].filter(Boolean).join(' · ')
}
function relatedUnits(baseId: number | undefined, units: Map<number, Reference>) {
  const base = baseId ? units.get(baseId) : undefined
  if (!base) return []
  return [...units.values()].filter(unit => unit.id === base.id || unit.id === base.parent_id || unit.parent_id === base.id)
}
function stockMultiplier(base: Reference | undefined, chosen: Reference | undefined) {
  if (!base || !chosen) return 1
  if (base.parent_id === chosen.id && base.conversion) return 1 / base.conversion
  if (chosen.parent_id === base.id && chosen.conversion) return chosen.conversion
  return 1
}
function StockCells({ row, units, selected, onSelect }: {
  row: Item; units: Map<number, Reference>; selected?: number; onSelect?: (id: number) => void
}) {
  const choices = relatedUnits(row.unit_id, units)
  const unit = choices.find(option => option.id === selected) ?? units.get(row.unit_id)
  const stock = row.stock * stockMultiplier(units.get(row.unit_id), unit)
  const formatted = stock.toLocaleString('vi-VN', { maximumFractionDigits: 6 })
  const approximate = Math.abs(stock - Number(stock.toFixed(6))) > 1e-10
  return <><td>{onSelect && choices.length > 1
    ? <Dropdown aria-label={`Đơn vị tồn của ${row.name}${row.room_number ? ' phòng ' + row.room_number : ''}`}
      value={unit?.id} onChange={event => onSelect(Number(event.target.value))}>
      {choices.map(option => <option key={option.id} value={option.id}>{unitLabel(option, units)}</option>)}
    </Dropdown> : unit?.name ?? row.unit}</td>
    <td>{approximate && '≈ '}{formatted}</td></>
}
function InventoryTable({ rows, byRoom = false, units, selections, onSelect }: {
  rows: Item[]; byRoom?: boolean; units: Map<number, Reference>; selections: Record<string, number>;
  onSelect?: (key: string, id: number) => void
}) {
  return <table><thead><tr>{byRoom && <th>Phòng</th>}<th>Mã hàng</th><th>Tên hàng</th><th>Loại hàng</th><th>Nhãn hiệu</th><th>Đơn vị</th><th>Tồn kho</th></tr></thead>
    <tbody>{rows.map(row => <tr key={inventoryKey(row)}>{byRoom && <td>{row.room_number}</td>}<td>#{row.id}</td>
      <th scope="row">{row.name}</th><td>{row.category || '—'}</td><td>{row.brand || '—'}</td>
      <StockCells row={row} units={units} selected={selections[inventoryKey(row)]}
        onSelect={onSelect && (id => onSelect(inventoryKey(row), id))}/>
    </tr>)}</tbody></table>
}

function Voucher({ kind, number, date, actor, party, room, children, signatures = false }: {
  kind: Movement['kind']; number?: number; date: string; actor?: string; party: ReactNode; room?: ReactNode;
  children: ReactNode; signatures?: boolean
}) {
  return <article className="warehouse-voucher">
    <header className="warehouse-voucher-header">
      <div><strong>SUNRISE HOTEL</strong><span>Kho hàng bán</span></div>
      <h2>{docName(kind)} kho</h2>
      <span>{number ? `Số phiếu #${number}` : 'Phiếu mới'}</span>
    </header>
    <div className="warehouse-voucher-meta">
      <div><strong>Ngày lập</strong><span>{date}</span></div>
      {actor && <div><strong>Người lập</strong><span>{actor}</span></div>}
      {party}{room}
    </div>
    {children}
    {signatures && <footer className="warehouse-voucher-signatures">
      <span>Người lập phiếu<small>(Ký, ghi rõ họ tên)</small></span>
      <span>{kind === 'IN' ? 'Người giao hàng' : 'Người nhận hàng'}<small>(Ký, ghi rõ họ tên)</small></span>
      <span>Thủ kho<small>(Ký, ghi rõ họ tên)</small></span>
    </footer>}
  </article>
}

function VoucherTable({ kind, item, unit, amount, price, vat, total }: {
  kind: Movement['kind']; item: ReactNode; unit: ReactNode; amount: ReactNode;
  price?: ReactNode; vat?: ReactNode; total?: ReactNode
}) {
  return <div className="warehouse-voucher-lines" data-kind={kind}><table><thead><tr>
    <th>STT</th><th>Tên hàng</th><th>Đơn vị</th><th>Số lượng</th>
    {kind === 'IN' && <><th>Đơn giá sau thuế</th><th>VAT</th><th>Thành tiền</th></>}
  </tr></thead><tbody><tr><td>1</td><td>{item}</td><td>{unit}</td><td>{amount}</td>
    {kind === 'IN' && <><td>{price}</td><td>{vat}</td><td>{total}</td></>}
  </tr></tbody></table></div>
}

function MovementDetail({ row }: { row: Movement }) {
  return <Voucher kind={row.kind} number={row.id} date={hotelDate(row.recorded_at)} actor={row.actor}
    party={<div><strong>{row.kind === 'IN' ? 'Nhà cung cấp' : 'Người nhận'}</strong><span>{row.supplier || row.recipient || '—'}</span></div>}
    room={row.room_name && <div><strong>Phòng nhận</strong><span>{row.room_name}</span></div>} signatures>
    {row.stock_unit && row.stock_unit !== row.unit && row.stock_quantity != null &&
      <p>Quy đổi tồn kho {quantity(row.stock_quantity)} {row.stock_unit}</p>}
    <VoucherTable kind={row.kind} item={<><strong>{row.item_name}</strong>
      <small>{[row.category, row.brand].filter(Boolean).join(' · ')}</small></>}
      unit={row.unit} amount={quantity(row.quantity)} price={currency(row.unit_price ?? 0)}
      vat={`${quantity(row.vat_percent ?? 0)}%`} total={currency(row.quantity * (row.unit_price ?? 0))}/>
  </Voucher>
}

export default function WarehouseCatalog() {
  const [tab, setTab] = useState<Tab>('sale')
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('')
  const [sale, setSale] = useState('')
  const [category, setCategory] = useState('')
  const [movement, setMovement] = useState('')
  const refKind = isReferenceTab(tab) ? tab : null
  const [refs, setRefs] = useState<Reference[]>([])
  const [report, setReport] = useState<{ path: string; data: Inventory }>()
  const [location, setLocation] = useState('warehouse')
  const [rooms, setRooms] = useState<Room[]>([])
  const [products, setProducts] = useState<Item[]>([])
  const [productId, setProductId] = useState('')
  const [movementUnit, setMovementUnit] = useState('')
  const [parentUnit, setParentUnit] = useState('')
  const [inventoryUnits, setInventoryUnits] = useState<Record<string, number>>({})
  const [catalogUnits, setCatalogUnits] = useState<Record<string, number>>({})
  const units = new Map(refs.filter(row => row.kind === 'units').map(row => [row.id, row]))
  const unitsWithChildren = new Set([...units.values()].map(row => row.parent_id))
  const [amount, setAmount] = useState('')
  const [unitPrice, setUnitPrice] = useState('')
  const [serviceUnit, setServiceUnit] = useState('')
  const [unitEditor, setUnitEditor] = useState(false)
  const [unitError, setUnitError] = useState('')
  const [voucherDate, setVoucherDate] = useState('')
  const byRoom = location !== 'warehouse'
  const inventoryPath = byRoom ? '/inventory/rooms' + (location === 'rooms' ? '' : '?roomId=' + location) : '/inventory'
  const inventory = report?.path === inventoryPath ? report.data : undefined
  const [page, setPage] = useState(0)
  const [revision, refresh] = useState(0)
  const [editor, setEditor] = useState<Editor>()
  const [error, setError] = useState('')
  const [editorError, setEditorError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [printing, setPrinting] = useState<(Inventory & { location: string }) | Movement>()
  const activeItems = tab === 'sale' || tab === 'products' || tab === 'services'
  const itemKind = tab === 'products' ? 'PRODUCT' : tab === 'services' ? 'SERVICE' : kind
  const filterItems = useCallback((rows: Item[]) => rows.filter(row =>
    (!itemKind || row.kind === itemKind) && (!category || String(row.category_id) === category)
    && (!sale || row.for_sale === (sale === 'YES')) && matches(query, row.name, row.unit, row.category, row.brand)),
  [itemKind, category, sale, query])
  const filterDocuments = useCallback((rows: Movement[]) => rows.filter(row =>
    (!movement || row.kind === movement) && matches(query, row.id, row.item_name, row.actor, row.supplier, row.recipient, row.room_name)), [query, movement])
  const itemParams = new URLSearchParams({ query, kind: itemKind, sale })
  if (category) itemParams.set('categoryId', category)
  const items = useLocalDirectory<Item>(activeItems ? '/api/v1/warehouse/items' : null, itemParams.toString(), page, revision, filterItems)
  const documents = useLocalDirectory<Movement>(tab === 'documents' ? '/api/v1/warehouse/documents' : null,
    new URLSearchParams({ query, kind: movement }).toString(), page, revision, filterDocuments)

  useEffect(() => {
    let active = true
    warehouseRequest<Reference[]>('/references').then(rows => { if (active) setRefs(rows) })
      .catch(failure => { if (active) setError(failure.message) })
    return () => { active = false }
  }, [revision])
  useEffect(() => {
    if (tab !== 'inventory') return
    let active = true
    warehouseRequest<Inventory>(inventoryPath).then(data => { if (active) setReport({ path: inventoryPath, data }) })
      .catch(failure => { if (active) setError(failure.message) })
    return () => { active = false }
  }, [tab, revision, inventoryPath])

  const needsRooms = tab === 'inventory' || editor?.type === 'issue'
  const needsProducts = editor?.type === 'receive' || editor?.type === 'issue'
  useEffect(() => {
    if (!needsRooms) return
    let active = true
    warehouseRequest<Room[]>('/rooms').then(result => { if (active) setRooms(result) })
      .catch(failure => { if (active) setError(failure.message) })
    return () => { active = false }
  }, [needsRooms, revision])
  useEffect(() => {
    if (!needsProducts) return
    let active = true
    warehouseRequest<Item[]>('/product-options').then(result => { if (active) setProducts(result) })
      .catch(failure => { if (active) setEditorError(failure.message) })
    return () => { active = false }
  }, [needsProducts, revision])

  function chooseTab(next: Tab) {
    setTab(next)
    setQuery('')
    setKind('')
    setSale('')
    setCategory('')
    setMovement('')
    setPage(0)
    setNotice('')
  }

  function open(next: Editor) {
    setEditorError('')
    setVoucherDate(hotelDate(new Date().toISOString()))
    setAmount('')
    setUnitPrice('')
    setMovementUnit('')
    setParentUnit(next.type === 'reference' ? String(next.row?.parent_id ?? '') : '')
    setProductId('')
    setServiceUnit(next.type === 'item' ? String(next.row?.unit_id ?? '') : '')
    setEditor(next)
  }

  function refOptions(kind: RefKind) {
    return refs.filter(row => row.kind === kind).map(row => <option key={row.id} value={row.id}>{kind === 'units' ? unitLabel(row, units) : row.name}</option>)
  }

  function referenceSelect(label: string, name: string, kind: RefKind, selected?: number, required = false) {
    return <label>{label}<Dropdown name={name} defaultValue={String(selected ?? '')} required={required}>
      <option value="">{required ? 'Chọn ' + label.toLowerCase() : '—'}</option>{refOptions(kind)}
    </Dropdown></label>
  }

  async function addUnit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    const code = String(form.get('code') ?? '').trim()
    setBusy(true)
    setUnitError('')
    try {
      const id = await warehouseRequest<number>('/references/units', 'POST', { name, code: code || null })
      setRefs(current => [...current, { id, kind: 'units' as const, name, code }].sort((a, b) => a.name.localeCompare(b.name, 'vi')))
      setServiceUnit(String(id))
      setUnitEditor(false)
    } catch (failure) {
      setUnitError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor || busy) return
    const form = new FormData(event.currentTarget)
    const value = (key: string) => String(form.get(key) ?? '').trim()
    const optionalNumber = (key: string) => value(key) === '' ? null : Number(value(key))
    const entry = () => ({ supplierId: Number(value('supplierId')), quantity: Number(value('quantity')),
      unitPrice: Number(value('unitPrice')), vatPercent: optionalNumber('vatPercent'), unitId: optionalNumber('movementUnit') })
    const definition = { name: value('name'), unitId: Number(value('unitId')), categoryId: optionalNumber('categoryId'),
      brandId: optionalNumber('brandId') }
    const item = () => ({ ...definition, price: Number(value('price')), forSale: form.has('forSale') })

    setBusy(true)
    setEditorError('')
    try {
      let message = 'Đã lưu.'
      switch (editor.type) {
        case 'reference':
          await warehouseRequest('/references/' + editor.kind + (editor.row ? '/' + editor.row.id : ''),
            editor.row ? 'PUT' : 'POST', { name: value('name'), contact: value('contact') || null,
              ...(editor.kind === 'units' ? { code: value('code') || null, parentId: optionalNumber('parentId'),
                conversion: optionalNumber('conversion') } : {}) })
          break
        case 'deleteReference':
          await warehouseRequest('/references/' + editor.row.kind + '/' + editor.row.id, 'DELETE')
          message = 'Đã xóa danh mục.'
          break
        case 'delete':
          await warehouseRequest('/items/' + editor.row.id, 'DELETE')
          message = 'Đã xóa khỏi danh sách.'
          break
        case 'item':
          if (editor.row) await warehouseRequest('/items/' + editor.row.id, 'PUT', item())
          else if (editor.kind === 'SERVICE') await warehouseRequest('/services', 'POST', item())
          else {
            await warehouseRequest('/product-definitions', 'POST', definition)
            message = 'Đã thêm mặt hàng vào danh mục.'
          }
          break
        case 'receive': {
          const id = await warehouseRequest<number>('/items/' + productId + '/receive', 'POST', entry())
          message = 'Đã lập phiếu nhập #' + id + '.'
          break
        }
        case 'issue': {
          const id = await warehouseRequest<number>('/items/' + productId + '/issue', 'POST',
            { roomId: Number(value('roomId')), quantity: Number(value('quantity')), recipient: value('recipient'), unitId: optionalNumber('movementUnit') })
          message = 'Đã lập phiếu xuất #' + id + '.'
          break
        }
        default: return
      }
      setEditor(undefined)
      setPage(0)
      setNotice(message)
      refresh(current => current + 1)
    } catch (failure) {
      setEditorError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!printing) return
    const previousTitle = document.title
    document.title = 'rows' in printing ? 'Sunrise Hotel - Phiếu tồn kho' : 'Sunrise Hotel - ' + docName(printing.kind) + ' ' + printing.id
    const restore = () => { document.title = previousTitle; setPrinting(undefined) }
    window.addEventListener('afterprint', restore, { once: true })
    const frame = requestAnimationFrame(() => window.print())
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('afterprint', restore)
      document.title = previousTitle
    }
  }, [printing])

  async function printInventory() {
    setBusy(true)
    setError('')
    try {
      const data = await warehouseRequest<Inventory>(inventoryPath)
      setReport({ path: inventoryPath, data })
      setPrinting({ ...data, location })
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const voucherKind = editor?.type === 'receive' ? 'IN' : editor?.type === 'issue' ? 'OUT' : undefined
  const selectedProduct = products.find(row => String(row.id) === productId)
  const movementBase = selectedProduct?.unit_id
  const movementChoices = relatedUnits(movementBase, units)
  const chosenUnit = movementChoices.find(row => String(row.id) === movementUnit) ?? units.get(movementBase ?? 0)
  const maxMovement = selectedProduct && chosenUnit?.id === movementBase ? selectedProduct.stock : undefined
  function changeMovementUnit(value: string) {
    const base = units.get(movementBase ?? 0)
    const multiplier = stockMultiplier(base, units.get(Number(value))) / stockMultiplier(base, chosenUnit)
    const converted = Number(amount) * multiplier
    const rounded = Number(converted.toFixed(3))
    if (amount) {
      setAmount(Math.abs(converted - rounded) < 1e-10 && rounded >= 0.001 && rounded < 1e9 ? String(rounded) : '')
    }
    if (unitPrice) {
      const equivalentPrice = Number(unitPrice) / multiplier
      const roundedPrice = Math.round(equivalentPrice)
      setUnitPrice(Math.abs(equivalentPrice - roundedPrice) < 1e-8 && roundedPrice < 1e15 ? String(roundedPrice) : '')
    }
    setMovementUnit(value)
  }
  const selectStockUnit = (key: string, id: number) => setInventoryUnits(current => ({ ...current, [key]: id }))
  const listing = tab === 'documents' ? documents : items
  const itemRow = editor?.type === 'item' ? editor.row : undefined
  const definingProduct = editor?.type === 'item' && editor.kind === 'PRODUCT' && !itemRow
  const visibleReferences = refKind
    ? refs.filter(row => row.kind === refKind && matches(query, row.name, row.contact, row.code, row.parent_id ? units.get(row.parent_id)?.name : undefined)) : []
  const changeQuery = (next: string) => { setQuery(next); setPage(0) }
  const reload = () => { setError(''); refresh(current => current + 1) }

  return <section id="content" className="management-content warehouse">
    <h1>Quản lý kho</h1>
    <nav className="warehouse-menu" aria-label="Quản lý kho">
      {(Object.keys(menu) as Tab[]).map(key => <button key={key} type="button" aria-current={key === tab ? 'page' : undefined}
        onClick={() => chooseTab(key)}>{menu[key]}</button>)}
    </nav>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <div className="warehouse-toolbar">
      {tab !== 'inventory' && <input type="search" aria-label="Tìm kiếm" placeholder={tab === 'documents' ? 'Mã phiếu, hàng hóa, người lập…' : 'Tìm kiếm theo tên…'}
        value={query} onChange={event => changeQuery(event.target.value)}/>}
      {tab === 'sale' && <Dropdown aria-label="Phân loại" value={kind} onChange={event => { setKind(event.target.value); setPage(0) }}>
        <option value="">Hàng hóa và dịch vụ</option><option value="PRODUCT">Hàng hóa</option><option value="SERVICE">Dịch vụ</option>
      </Dropdown>}
      {activeItems && <>
        {tab !== 'services' && <Dropdown aria-label="Loại hàng" value={category} onChange={event => { setCategory(event.target.value); setPage(0) }}>
          <option value="">Tất cả loại hàng</option>{refOptions('categories')}
        </Dropdown>}
        <Dropdown aria-label="Trạng thái bán" value={sale} onChange={event => { setSale(event.target.value); setPage(0) }}>
          <option value="">Tất cả trạng thái bán</option><option value="YES">Đang bán</option><option value="NO">Ngừng bán</option>
        </Dropdown>
        {tab === 'products' && <button type="button" onClick={() => open({ type: 'item', kind: 'PRODUCT' })}>Thêm hàng</button>}
        {tab !== 'products' && <button type="button" onClick={() => open({ type: 'item', kind: 'SERVICE' })}>Thêm dịch vụ</button>}
      </>}
      {refKind && <button type="button" onClick={() => open({ type: 'reference', kind: refKind })}>
        Thêm {referenceLabels[refKind].toLocaleLowerCase('vi')}
      </button>}
      {tab === 'documents' && <><Dropdown aria-label="Loại phiếu" value={movement} onChange={event => { setMovement(event.target.value); setPage(0) }}>
        <option value="">Tất cả phiếu</option><option value="IN">Phiếu nhập</option><option value="OUT">Phiếu xuất</option>
      </Dropdown>
        <button type="button" onClick={() => open({ type: 'receive' })}>Nhập hàng</button>
        <button type="button" onClick={() => open({ type: 'issue' })}>Xuất hàng</button>
      </>}
      <button type="button" onClick={reload}>Tải lại</button>
      {tab === 'inventory' && <>
        <Dropdown aria-label="Vị trí tồn kho" value={location} onChange={event => { setLocation(event.target.value); setError('') }}>
          <option value="warehouse">Kho chính</option><option value="rooms">Tất cả phòng</option>
          {rooms.map(room => <option key={room.id} value={room.id}>Phòng {room.number}</option>)}
        </Dropdown>
        <button type="button" disabled={busy} onClick={printInventory}>In / Lưu PDF</button>
      </>}
    </div>
    {activeItems && <div className="warehouse-scroll"><table><thead><tr><th>Tên</th><th>Phân loại</th><th>Loại hàng</th><th>Nhãn hiệu</th><th>Giá bán / đơn vị bán</th><th>Đơn vị tồn</th><th>Tồn</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
      <tbody>{items.rows.map(row => <tr key={row.id}><th scope="row">{row.name}</th><td>{row.kind === 'PRODUCT' ? 'Hàng hóa' : 'Dịch vụ'}</td>
        <td>{row.category || '—'}</td><td>{row.brand || '—'}</td><td>{currency(row.price)} / {row.unit}</td>
        {row.kind === 'PRODUCT' ? <StockCells row={row} units={units} selected={catalogUnits[row.id]}
          onSelect={id => setCatalogUnits(current => ({ ...current, [row.id]: id }))}/> : <><td>—</td><td>—</td></>}
        <td>{row.for_sale ? 'Đang bán' : 'Ngừng bán'}</td><td><div className="warehouse-actions">
          <button onClick={() => open({ type: 'view', row })}>Xem</button>
          <button onClick={() => open({ type: 'item', kind: row.kind, row })}>Sửa</button>
          <button disabled={row.stock > 0} onClick={() => open({ type: 'delete', row })}>Xóa</button>
        </div></td></tr>)}</tbody></table></div>}
    {refKind && <div className="warehouse-scroll"><table><thead><tr>{refKind === 'units' && <th>Mã đơn vị</th>}<th>Tên</th>{refKind === 'units' && <><th>Đơn vị cha</th><th>Số quy đổi</th></>}{refKind === 'suppliers' && <th>Thông tin liên hệ</th>}<th>Thao tác</th></tr></thead>
      <tbody>{visibleReferences.map(row => <tr key={row.id}>
        {refKind === 'units' && <td>{row.code || '—'}</td>}
        <th scope="row">{row.name}</th>{refKind === 'units' && <>
          <td>{(row.parent_id && units.get(row.parent_id)?.name) || '—'}</td>
          <td>{row.conversion?.toLocaleString('vi-VN', { maximumFractionDigits: 6 }) ?? '—'}</td></>}{refKind === 'suppliers' && <td>{row.contact || '—'}</td>}<td><div className="warehouse-actions">
          <button onClick={() => open({ type: 'reference', kind: row.kind, row })}>Sửa</button>
          <button onClick={() => open({ type: 'deleteReference', row })}>Xóa</button>
        </div></td></tr>)}</tbody></table></div>}
    {refKind && !error && !visibleReferences.length && <p>Không có kết quả.</p>}
    {tab === 'documents' && <div className="warehouse-scroll"><table><thead><tr><th>Mã phiếu</th><th>Loại phiếu</th><th>Ngày giờ lập</th><th>Hàng hóa</th><th>Số lượng</th><th>Người lập</th><th>Nhà cung cấp / Người nhận</th><th>Phòng nhận</th><th>Thao tác</th></tr></thead>
      <tbody>{documents.rows.map(row => <tr key={row.id}><th scope="row">#{row.id}</th><td>{docName(row.kind)}</td><td>{hotelDate(row.recorded_at)}</td>
        <td>{row.item_name}</td><td>{quantity(row.quantity)} {row.unit}</td><td>{row.actor}</td><td>{row.supplier || row.recipient}</td><td>{row.room_name || '—'}</td>
        <td><button onClick={() => open({ type: 'document', row })}>Xem phiếu</button></td></tr>)}</tbody></table></div>}
    {tab === 'inventory' && (inventory ? <>
      <p>{inventory.rows.length ? `${inventory.rows.length} dòng tồn kho` : 'Không có hàng tồn tại vị trí này'} · {hotelDate(inventory.at)}</p>
      <div className="warehouse-scroll"><InventoryTable rows={inventory.rows} byRoom={byRoom} units={units} selections={inventoryUnits} onSelect={selectStockUnit}/></div>
    </> : !error && <p role="status">Đang tải tồn kho…</p>)}
    {(activeItems || tab === 'documents') && <>{listing.error ? <p role="alert">{listing.error}</p> : listing.loading
      ? <p role="status">Đang tải danh sách…</p> : !listing.rows.length && <p>Không có kết quả.</p>}
      {(page > 0 || listing.hasNext) && <div className="warehouse-toolbar">
        <button disabled={page === 0} onClick={() => setPage(page - 1)}>Trang trước</button><span>Trang {page + 1}</span>
        <button disabled={!listing.hasNext} onClick={() => setPage(page + 1)}>Trang sau</button>
      </div>}
    </>}
    {editor && <Modal title={editor.type === 'item' ? (editor.row ? 'Sửa ' : 'Thêm ') + (editor.kind === 'PRODUCT' ? 'hàng hóa' : 'dịch vụ')
      : editor.type === 'reference' ? referenceLabels[editor.kind] : editor.type === 'receive' ? 'Lập phiếu nhập' : editor.type === 'issue' ? 'Lập phiếu xuất'
        : editor.type === 'view' ? 'Chi tiết mặt hàng' : editor.type === 'document' ? docName(editor.row.kind) : 'Xác nhận xóa'}
      busy={busy} onClose={() => setEditor(undefined)} wide
      className={voucherKind || editor.type === 'document' ? 'warehouse-voucher-modal' : undefined}>
      {editor.type === 'view' ? <dl className="warehouse-detail">
        <dt>Tên</dt><dd>{editor.row.name}</dd><dt>Đơn vị</dt><dd>{editor.row.unit}</dd><dt>Loại hàng</dt><dd>{editor.row.category || '—'}</dd>
        <dt>Nhãn hiệu</dt><dd>{editor.row.brand || '—'}</dd><dt>Giá bán</dt><dd>{currency(editor.row.price)}</dd>
        {editor.row.kind === 'PRODUCT' && <><dt>Tồn kho</dt><dd>{quantity(editor.row.stock)}</dd></>}
        <dt>Trạng thái bán</dt><dd>{editor.row.for_sale ? 'Đang bán' : 'Ngừng bán'}</dd>
      </dl> : editor.type === 'document' ? <><MovementDetail row={editor.row}/><button type="button" onClick={() => {
        const row = editor.row
        flushSync(() => setEditor(undefined))
        setPrinting(row)
      }}>In / Lưu PDF</button></> : <form className="warehouse-form" onSubmit={save}>
        {editor.type === 'reference' && <>
          <label>Tên<input name="name" defaultValue={editor.row?.name} required maxLength={editor.kind === 'units' ? 40 : 200}/></label>
          {editor.kind === 'units' && <>
            <label>Mã đơn vị<input name="code" maxLength={40} placeholder="Tự sinh nếu để trống" defaultValue={editor.row?.code}/></label>
            <label>Đơn vị cha<Dropdown name="parentId" value={parentUnit} onChange={event => setParentUnit(event.target.value)}>
              <option value="">Không có</option>
              {[...units.values()].filter(unit => !unit.parent_id && unit.id !== editor.row?.id)
                .map(unit => <option key={unit.id} value={unit.id}>{unitLabel(unit, units)}</option>)}
            </Dropdown></label>
            {parentUnit && <label>Số đơn vị con trong 1 {units.get(Number(parentUnit))?.name}
              <MoneyInput name="conversion" fractionDigits={6} min={0.000001} defaultValue={editor.row?.conversion ?? undefined}/>
            </label>}
          </>}
          {editor.kind === 'suppliers' && <label>Thông tin liên hệ<input name="contact" defaultValue={editor.row?.contact} maxLength={200}/></label>}
        </>}
        {editor.type === 'item' && <>
          <label>Tên {editor.kind === 'PRODUCT' ? 'hàng' : 'dịch vụ'}<input name="name" defaultValue={itemRow?.name} required maxLength={200}/></label>
          {editor.kind === 'SERVICE' ? <div className="warehouse-unit-field">
            <label>Đơn vị tính<Dropdown name="unitId" value={serviceUnit} onChange={event => setServiceUnit(event.target.value)} required>
              <option value="">Chọn đơn vị tính</option>{refOptions('units')}
            </Dropdown></label>
            <button type="button" aria-label="Thêm đơn vị tính" onClick={() => { setUnitError(''); setUnitEditor(true) }}>+</button>
          </div> : definingProduct ? <label>Đơn vị tính<Dropdown name="unitId" required>
            <option value="">Chọn đơn vị tính</option>
            {[...units.values()].filter(unit => !unitsWithChildren.has(unit.id))
              .map(unit => <option key={unit.id} value={unit.id}>{unitLabel(unit, units)}</option>)}
          </Dropdown></label> : referenceSelect('Đơn vị tính', 'unitId', 'units', itemRow?.unit_id, true)}
          {editor.kind === 'PRODUCT' && <>
            {referenceSelect('Loại hàng', 'categoryId', 'categories', itemRow?.category_id, !itemRow)}
            {referenceSelect('Nhãn hiệu', 'brandId', 'brands', itemRow?.brand_id)}
          </>}
          {!definingProduct && <>
            <label>Giá bán (đồng)<MoneyInput name="price" defaultValue={itemRow?.price ?? 0}/></label>
            <label className="checkbox-label"><input name="forSale" type="checkbox" defaultChecked={itemRow?.for_sale ?? false}/>Cho phép lễ tân bán</label>
          </>}
        </>}
        {voucherKind && <Voucher kind={voucherKind} date={voucherDate}
          party={voucherKind === 'IN' ? referenceSelect('Nhà cung cấp', 'supplierId', 'suppliers', undefined, true)
            : <label>Người nhận<input name="recipient" required maxLength={200}/></label>}
          room={voucherKind === 'OUT' && <label>Phòng nhận hàng<Dropdown name="roomId" required>
            <option value="">Chọn phòng</option>{rooms.filter(room => room.active).map(room =>
              <option key={room.id} value={room.id}>Phòng {room.number}</option>)}
          </Dropdown></label>}>
          <label className="warehouse-voucher-product">Mặt hàng<Dropdown value={productId} onChange={event => {
            setProductId(event.target.value)
            setMovementUnit('')
            setAmount('')
            setUnitPrice('')
          }} required>
            <option value="">Chọn hàng hóa</option>
            {products.map(row => <option key={row.id} value={row.id} disabled={voucherKind === 'OUT' && row.stock <= 0}>
              {row.name} · {quantity(row.stock)} {row.unit}
            </option>)}
          </Dropdown></label>
          <VoucherTable kind={voucherKind}
            item={selectedProduct?.name || '—'}
            unit={movementChoices.length ? <Dropdown aria-label="Đơn vị nhập xuất" name="movementUnit"
              value={chosenUnit?.id} onChange={event => changeMovementUnit(event.target.value)}>{movementChoices.map(row => <option key={row.id} value={row.id}>{unitLabel(row, units)}</option>)}</Dropdown>
              : selectedProduct?.unit || '—'}
            amount={<MoneyInput label={voucherKind === 'IN' ? 'Số lượng nhập' : 'Số lượng xuất'} name="quantity" fractionDigits={3}
              min={0.001} max={voucherKind === 'OUT' ? maxMovement : undefined} rawValue={amount} onValueChange={setAmount}/>}
            price={<MoneyInput label="Đơn giá nhập sau thuế" name="unitPrice" rawValue={unitPrice} onValueChange={setUnitPrice}/>}
            vat={<MoneyInput label="Thuế GTGT (%)" name="vatPercent" fractionDigits={2} max={100} optional/>}
            total={currency(Number(amount) * Number(unitPrice))}/>
        </Voucher>}
        {(editor.type === 'delete' || editor.type === 'deleteReference') && <p>Xóa “{editor.row.name}” khỏi danh sách?</p>}
        {editorError && <p role="alert">{editorError}</p>}
        <div className="warehouse-actions"><button className="primary" disabled={busy}>{busy ? 'Đang lưu…' :
          editor.type === 'delete' || editor.type === 'deleteReference' ? 'Xác nhận xóa' :
            editor.type === 'issue' ? 'Lập phiếu xuất' :
              editor.type === 'receive' ? 'Lập phiếu nhập' : 'Lưu'}</button></div>
      </form>}
    </Modal>}
    {unitEditor && <Modal title="Thêm đơn vị tính" busy={busy} onClose={() => setUnitEditor(false)}>
      <form className="warehouse-form" onSubmit={addUnit}>
        <label>Tên đơn vị<input name="name" required maxLength={40} autoFocus/></label>
        <label>Mã đơn vị<input name="code" maxLength={40} placeholder="Tự sinh nếu để trống"/></label>
        {unitError && <p role="alert">{unitError}</p>}
        <div className="warehouse-actions"><button className="primary" disabled={busy}>Lưu đơn vị tính</button></div>
      </form>
    </Modal>}
    {printing && createPortal(<section className="warehouse-print-sheet">
      {'rows' in printing ? <><p>Sunrise Hotel</p><h1>Phiếu tồn kho</h1>
        <p>{printing.location === 'warehouse' ? 'Kho chính' : printing.location === 'rooms' ? 'Tất cả phòng'
          : `Phòng ${rooms.find(room => String(room.id) === printing.location)?.number ?? ''}`}</p>
        <p>{hotelDate(printing.at)} · Người lập {printing.actor} · {printing.rows.length} dòng</p>
        <InventoryTable rows={printing.rows} byRoom={printing.location !== 'warehouse'} units={units} selections={inventoryUnits}/></> : <MovementDetail row={printing}/>}
    </section>, document.body)}
  </section>
}
