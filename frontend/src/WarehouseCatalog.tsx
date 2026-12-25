import FeatureTabs from './FeatureTabs'
import { phoneInputProps } from './phoneInput'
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
  sale: 'Danh mục kho bán hàng', products: 'Hàng bán', outputs: 'Hàng sản xuất', services: 'Dịch vụ',
  documents: 'Phiếu nhập / xuất', inventory: 'Tồn kho', ...referenceLabels,
}
function isReferenceTab(tab: keyof typeof menu): tab is keyof typeof referenceLabels {
  return Object.hasOwn(referenceLabels, tab)
}
const primaryTabs = ['products', 'outputs', 'documents', 'inventory'] as const
const catalogTabs = ['sale', 'services', 'units', 'suppliers', 'brands', 'categories'] as const
const productColumns = {
  classification: 'Phân loại', category: 'Loại hàng', brand: 'Nhãn hiệu',
  importPrice: 'Giá nhập', salePrice: 'Giá bán', unit: 'Đơn vị tồn', stock: 'Tồn', status: 'Trạng thái',
}
type ProductColumn = keyof typeof productColumns
const productColumnKeys = Object.keys(productColumns) as ProductColumn[]
const defaultProductColumns: ProductColumn[] = ['importPrice', 'salePrice', 'unit', 'stock', 'status']

const documentColumns = {
  type: 'Loại phiếu', date: 'Ngày giờ lập',
  actor: 'Người lập', partner: 'Nhà cung cấp', recipient: 'Người nhận', destination: 'Nơi nhận',
}
const columnSettings = {
  products: { storage: 'productColumns', labels: productColumns, defaults: defaultProductColumns },
  outputs: { storage: 'outputColumns', labels: productColumns, defaults: defaultProductColumns },
  documents: { storage: 'documentColumnsV2', labels: documentColumns, defaults: ['type', 'date', 'recipient', 'destination'] },
}
type ColumnTab = keyof typeof columnSettings

function readColumns(tab: ColumnTab): string[] {
  const { storage, labels, defaults } = columnSettings[tab]
  try {
    const saved: unknown = JSON.parse(localStorage.getItem('sunrise.warehouse.' + storage) ?? 'null')
    if (Array.isArray(saved)) return Object.keys(labels).filter(key => saved.includes(key))
    if (tab === 'documents') {
      const previous: unknown = JSON.parse(localStorage.getItem('sunrise.warehouse.documentColumns') ?? 'null')
      if (Array.isArray(previous)) {
        return Object.keys(labels).filter(key => key === 'recipient' || key === 'destination' || previous.includes(key))
      }
    }
  } catch { /* Use defaults when storage is unavailable. */ }
  return defaults
}

type RefKind = keyof typeof referenceLabels
type Tab = keyof typeof menu
type Reference = { id: number; kind: RefKind; name: string; contact?: string; phone?: string; code?: string; parent_id?: number | null; conversion?: number | null }
type Item = {
  id: number; name: string; kind: 'PRODUCT' | 'SERVICE'; price: number; for_sale: boolean;
  sold_in_room?: boolean; production_output?: boolean; room_stock_threshold?: number; import_price?: number; import_unit?: string; supplier_ids?: string;
  stock: number; unit: string; category?: string; brand?: string; unit_id: number; category_id?: number; brand_id?: number; room_id?: number; room_number?: string
}
type Movement = {
  id: number; kind: 'IN' | 'OUT'; item_name: string; actor: string; supplier?: string; recipient?: string; recipient_username?: string; recipient_department?: string; room_name?: string; item_id: number;
  recorded_at: string; quantity: number; unit: string; unit_price?: number; vat_percent?: number; category?: string; brand?: string; stock_quantity?: number; stock_unit?: string; item_names?: string; receiving_room?: string
}
type Recipient = { username: string; name: string; department?: string | null }

function recipientLabel(name: string, department?: string | null) {
  return `${name} - ${department || 'Chưa có bộ phận'}`
}

function documentRecipient(row: Movement) {
  return row.recipient_username ? recipientLabel(row.recipient || row.recipient_username, row.recipient_department)
    : row.recipient || '—'
}

type Inventory = { at: string; actor: string; rows: Item[] }
type Room = { id: number; number: string; active: boolean }
type Editor =
  | { type: 'reference'; kind: RefKind; row?: Reference }
  | { type: 'item'; kind: Item['kind']; row?: Item }
  | { type: 'receive' | 'issue' }
  | { type: 'view' | 'delete'; row: Item }
  | { type: 'deleteReference' | 'viewSupplier'; row: Reference }
  | { type: 'document'; row: Movement; lines: Movement[] }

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
function StockCells({ row, units, selected, onSelect, showUnit = true, showStock = true }: {
  row: Item; units: Map<number, Reference>; selected?: number; onSelect?: (id: number) => void; showUnit?: boolean; showStock?: boolean
}) {
  const choices = relatedUnits(row.unit_id, units)
  const unit = choices.find(option => option.id === selected) ?? units.get(row.unit_id)
  const stock = row.stock * stockMultiplier(units.get(row.unit_id), unit)
  const formatted = stock.toLocaleString('vi-VN', { maximumFractionDigits: 6 })
  const approximate = Math.abs(stock - Number(stock.toFixed(6))) > 1e-10
  const parent = unit?.parent_id ? units.get(unit.parent_id) : undefined
  const details = [unit?.code, parent?.name].filter(Boolean).join(' · ')
  return <>{showUnit && <td>{onSelect ? <div className="warehouse-stock-unit">
    {choices.length > 1
      ? <Dropdown aria-label={`Đơn vị tồn của ${row.name}${row.room_number ? ' phòng ' + row.room_number : ''}`}
        value={unit?.id} displayValue={unit?.name} onChange={event => onSelect(Number(event.target.value))}>
        {choices.map(option => <option key={option.id} value={option.id}>{unitLabel(option, units)}</option>)}
      </Dropdown> : <span>{unit?.name ?? row.unit}</span>}
    {details && <span className="warehouse-stock-unit-details">{details}</span>}
  </div> : unit?.name ?? row.unit}</td>}
    {showStock && <td>{approximate && '≈ '}{formatted}</td>}</>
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

type VoucherRow = {
  key: string | number; item: ReactNode; unit: ReactNode; amount: ReactNode;
  price?: ReactNode; vat?: ReactNode; total?: ReactNode; action?: ReactNode
}
type DraftLine = {
  key: string; productId: string; unitId: string; amount: string; price: string; vat: string;
  fillThreshold: boolean; message: string
}
function draftLine(key: string = crypto.randomUUID()): DraftLine {
  return { key, productId: '', unitId: '', amount: '', price: '', vat: '', fillThreshold: false, message: '' }
}

function VoucherTable({ kind, rows, editing = false }: { kind: Movement['kind']; rows: VoucherRow[]; editing?: boolean }) {
  return <div className="warehouse-voucher-lines" data-kind={kind}><table><thead><tr>
    <th>STT</th><th>Tên hàng</th><th>Đơn vị</th><th>Số lượng</th>
    {kind === 'IN' && <><th>Đơn giá sau thuế</th><th>VAT</th><th>Thành tiền</th></>}
    {editing && <th className="voucher-remove-column">Bỏ dòng</th>}
  </tr></thead><tbody>{rows.map((row, index) => <tr key={row.key}>
    <td>{index + 1}</td><td>{row.item}</td><td>{row.unit}</td><td>{row.amount}</td>
    {kind === 'IN' && <><td>{row.price}</td><td>{row.vat}</td><td>{row.total}</td></>}
    {editing && <td>{row.action}</td>}
  </tr>)}</tbody></table></div>
}

function MovementDetail({ row, lines }: { row: Movement; lines: Movement[] }) {
  const room = row.receiving_room || row.room_name
  return <Voucher kind={row.kind} number={row.id} date={hotelDate(row.recorded_at)} actor={row.actor}
    party={<div><strong>{row.kind === 'IN' ? 'Nhà cung cấp' : 'Người nhận'}</strong><span>{row.kind === 'IN' ? row.supplier || '—' : documentRecipient(row)}</span></div>}
    room={room && <div><strong>Phòng nhận</strong><span>{room}</span></div>} signatures>
    <VoucherTable kind={row.kind} rows={lines.map(line => ({
      key: line.id, item: <><strong>{line.item_name}</strong>
        <small>{[line.category, line.brand].filter(Boolean).join(' · ')}</small>
        {room && row.kind === 'OUT' && lines.length > 1 && <small>{line.room_name ? `Phòng ${line.room_name}` : 'Xuất nội bộ'}</small>}
        {line.stock_unit && line.stock_unit !== line.unit && line.stock_quantity != null &&
          <small>Quy đổi tồn kho {quantity(line.stock_quantity)} {line.stock_unit}</small>}</>,
      unit: line.unit, amount: quantity(line.quantity), price: currency(line.unit_price ?? 0),
      vat: `${quantity(line.vat_percent ?? 0)}%`, total: currency(line.quantity * (line.unit_price ?? 0)),
    }))}/>
  </Voucher>
}

export default function WarehouseCatalog({ owner }: { owner: boolean }) {
  const [tab, setTab] = useState<Tab>('products')
  const [columns, setColumns] = useState(() => ({
    products: readColumns('products'), outputs: readColumns('outputs'), documents: readColumns('documents'),
  }))
  useEffect(() => {
    try {
      for (const key of ['products', 'outputs', 'documents'] as const) {
        localStorage.setItem('sunrise.warehouse.' + columnSettings[key].storage, JSON.stringify(columns[key]))
      }
    } catch { /* Keep the choices in memory if storage is unavailable. */ }
  }, [columns])
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('')
  const [sale, setSale] = useState('')
  const [category, setCategory] = useState('')
  const [brand, setBrand] = useState('')
  const [supplier, setSupplier] = useState('')
  const [roomSale, setRoomSale] = useState(false)
  const [productionOutput, setProductionOutput] = useState(false)
  const [movement, setMovement] = useState('')
  const refKind = isReferenceTab(tab) ? tab : null
  const [refs, setRefs] = useState<Reference[]>([])
  const [report, setReport] = useState<{ path: string; data: Inventory }>()
  const [location, setLocation] = useState('warehouse')
  const [rooms, setRooms] = useState<Room[]>([])
  const [products, setProducts] = useState<Item[]>([])
  const [draftLines, setDraftLines] = useState(() => [draftLine()])
  const [issueRoom, setIssueRoom] = useState('')
  const [recipients, setRecipients] = useState<Recipient[]>([])
  const [parentUnit, setParentUnit] = useState('')
  const [inventoryUnits, setInventoryUnits] = useState<Record<string, number>>({})
  const [catalogUnits, setCatalogUnits] = useState<Record<string, number>>({})
  const units = new Map(refs.filter(row => row.kind === 'units').map(row => [row.id, row]))
  const unitsWithChildren = new Set([...units.values()].map(row => row.parent_id))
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
  const [printing, setPrinting] = useState<(Inventory & { location: string }) | (Movement & { lines: Movement[] })>()
  const activeItems = tab === 'sale' || tab === 'products' || tab === 'outputs' || tab === 'services'
  const itemKind = (tab === 'products' || tab === 'outputs') ? 'PRODUCT' : tab === 'services' ? 'SERVICE' : kind
  const use = tab === 'products' ? 'INPUT' : tab === 'outputs' ? 'OUTPUT' : ''
  const filterItems = useCallback((rows: Item[]) => rows.filter(row =>
    (!itemKind || row.kind === itemKind) && (!category || String(row.category_id) === category)
    && (!brand || String(row.brand_id) === brand)
    && (!supplier || (JSON.parse(row.supplier_ids ?? '[]') as number[]).includes(Number(supplier)))
    && (!use || Boolean(row.production_output) === (use === 'OUTPUT'))
    && (!sale || row.for_sale === (sale === 'YES')) && matches(query, row.name, row.unit, row.category, row.brand)),
  [itemKind, category, brand, supplier, use, sale, query])
  const filterDocuments = useCallback((rows: Movement[]) => rows.filter(row =>
    (!movement || row.kind === movement) && matches(query, row.id, row.item_names || row.item_name, row.actor, row.supplier, row.recipient, row.recipient_username, row.recipient_department, row.receiving_room || row.room_name)), [query, movement])
  const itemParams = new URLSearchParams({ query, kind: itemKind, sale, use })
  if (category) itemParams.set('categoryId', category)
  if (brand) itemParams.set('brandId', brand)
  if (supplier) itemParams.set('supplierId', supplier)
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

  const issuing = editor?.type === 'issue'
  useEffect(() => {
    if (!issuing) return
    let active = true
    warehouseRequest<Recipient[]>('/issue-recipients')
      .then(rows => { if (active) setRecipients(rows) })
      .catch(failure => { if (active) setEditorError(failure.message) })
    return () => { active = false }
  }, [issuing])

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
    setBrand('')
    setSupplier('')
    setMovement('')
    setPage(0)
    setNotice('')
  }

  function open(next: Editor) {
    setEditorError('')
    setVoucherDate(hotelDate(new Date().toISOString()))
    setDraftLines([draftLine()])
    setParentUnit(next.type === 'reference' ? String(next.row?.parent_id ?? '') : '')
    setIssueRoom('')
    setServiceUnit(next.type === 'item' ? String(next.row?.unit_id ?? '') : '')
    setRoomSale(next.type === 'item' && !!next.row?.sold_in_room)
    setProductionOutput(next.type === 'item' && (next.row ? !!next.row.production_output : tab === 'outputs'))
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
    const linePayload = (line: DraftLine) => ({
      itemId: Number(line.productId), quantity: Number(line.amount), unitId: Number(line.unitId) || null,
    })
    const definition = { name: value('name'), unitId: Number(value('unitId')), categoryId: optionalNumber('categoryId'),
      brandId: optionalNumber('brandId') }
    const item = () => ({ ...definition, price: value('price') ? Number(value('price')) : editor.type === 'item' ? editor.row?.price ?? 0 : 0,
      forSale: form.has('forSale'), ...(editor.type === 'item' && editor.kind === 'PRODUCT'
        ? { soldInRoom: roomSale, productionOutput, roomStockThreshold: optionalNumber('roomStockThreshold') ?? 0 } : {}) })

    setBusy(true)
    setEditorError('')
    try {
      let message = 'Đã lưu.'
      switch (editor.type) {
        case 'reference':
          await warehouseRequest('/references/' + editor.kind + (editor.row ? '/' + editor.row.id : ''),
            editor.row ? 'PUT' : 'POST', { name: value('name'), contact: value('contact') || null,
              ...(editor.kind === 'suppliers' ? { phone: value('phone') || null } : {}),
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
            await warehouseRequest('/product-definitions', 'POST', { ...definition, productionOutput,
              soldInRoom: roomSale, roomStockThreshold: optionalNumber('roomStockThreshold') ?? 0 })
            message = 'Đã thêm mặt hàng vào danh mục.'
          }
          break
        case 'receive': {
          const id = await warehouseRequest<number>('/vouchers/receive', 'POST', {
            supplierId: Number(value('supplierId')), lines: draftLines.map(line => ({
              ...linePayload(line), unitPrice: Number(line.price), vatPercent: line.vat === '' ? null : Number(line.vat),
            })),
          })
          message = 'Đã lập phiếu nhập #' + id + '.'
          break
        }
        case 'issue': {
          const id = await warehouseRequest<number>('/vouchers/issue', 'POST', {
            roomId: optionalNumber('roomId'), recipient: value('recipient'),
            lines: draftLines.map(line => ({ ...linePayload(line), fillThreshold: line.fillThreshold })),
          })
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
  const productsById = new Map(products.map(product => [String(product.id), product]))
  const needsIssueRoom = voucherKind === 'OUT' && draftLines.some(line => productsById.get(line.productId)?.sold_in_room)

  function updateLine(key: string, changes: Partial<DraftLine>) {
    setDraftLines(current => current.map(line => line.key === key ? { ...line, ...changes } : line))
  }

  async function viewDocument(row: Movement) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const lines = await warehouseRequest<Movement[]>(`/documents/${row.id}/lines`)
      open({ type: 'document', row, lines })
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function fillRoomThreshold(line: DraftLine, product: Item) {
    if (!issueRoom || busy) return
    setBusy(true)
    setEditorError('')
    try {
      const result = await warehouseRequest<{ needed: number; warehouseStock: number }>(
        `/items/${product.id}/room-top-up?roomId=${issueRoom}`)
      updateLine(line.key, { unitId: String(product.unit_id ?? ''), amount: result.needed ? String(result.needed) : '',
        fillThreshold: result.needed > 0, message: result.needed === 0 ? 'Phòng đã đủ ngưỡng.'
          : result.needed > result.warehouseStock ? `Phòng còn thiếu ${quantity(result.needed)} ${product.unit}, kho chỉ còn ${quantity(result.warehouseStock)}.`
            : `Cần xuất thêm ${quantity(result.needed)} ${product.unit}.` })
    } catch (failure) {
      setEditorError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function changeMovementUnit(line: DraftLine, base: Reference | undefined, chosen: Reference | undefined, value: string) {
    const multiplier = stockMultiplier(base, units.get(Number(value))) / stockMultiplier(base, chosen)
    const converted = Number(line.amount) * multiplier
    const rounded = Number(converted.toFixed(3))
    const equivalentPrice = Number(line.price) / multiplier
    const roundedPrice = Math.round(equivalentPrice)
    const amount = line.amount && Math.abs(converted - rounded) < 1e-10 && rounded >= 0.001 && rounded < 1e9 ? String(rounded) : ''
    const price = line.price && Math.abs(equivalentPrice - roundedPrice) < 1e-8 && roundedPrice < 1e15 ? String(roundedPrice) : ''
    updateLine(line.key, { unitId: value, amount, price, fillThreshold: Boolean(amount) && line.fillThreshold })
  }

  function voucherRows(kind: Movement['kind']): VoucherRow[] {
    return draftLines.map((line, index) => {
      const product = productsById.get(line.productId)
      const base = product ? units.get(product.unit_id) : undefined
      const choices = relatedUnits(product?.unit_id, units)
      const chosen = choices.find(option => String(option.id) === line.unitId) ?? base
      const max = kind === 'OUT' && product && chosen?.id === base?.id ? product.stock : undefined
      const suffix = index === 0 ? '' : ` dòng ${index + 1}`
      return {
        key: line.key,
        item: <><div className="warehouse-voucher-item">
          <Dropdown aria-label={'Mặt hàng' + suffix} value={line.productId} required disabled={busy}
            onChange={event => updateLine(line.key, { ...draftLine(line.key), productId: event.target.value })}>
            <option value="">Chọn hàng hóa</option>
            {products.map(row => <option key={row.id} value={row.id}
              disabled={(kind === 'OUT' && row.stock <= 0) || draftLines.some(other => other.key !== line.key && other.productId === String(row.id))}>
              {row.name} · {quantity(row.stock)} {row.unit}
            </option>)}
          </Dropdown>
          {kind === 'OUT' && product?.sold_in_room && <button type="button" disabled={!issueRoom || busy}
            onClick={() => fillRoomThreshold(line, product)}>Xuất đủ ngưỡng</button>}
        </div>{line.message && <small role="status">{line.message}</small>}</>,
        unit: choices.length > 1 ? <Dropdown aria-label={'Đơn vị nhập xuất' + suffix} value={chosen?.id} disabled={busy}
          onChange={event => changeMovementUnit(line, base, chosen, event.target.value)}>
          {choices.map(unit => <option key={unit.id} value={unit.id}>{unitLabel(unit, units)}</option>)}
        </Dropdown> : product?.unit || '—',
        amount: <MoneyInput label={(kind === 'IN' ? 'Số lượng nhập' : 'Số lượng xuất') + suffix}
          name={`quantity-${line.key}`} fractionDigits={3} min={0.001} max={max} rawValue={line.amount}
          onValueChange={value => updateLine(line.key, { amount: value, fillThreshold: false, message: '' })}/>,
        price: <MoneyInput label={'Đơn giá nhập sau thuế' + suffix} name={`price-${line.key}`}
          rawValue={line.price} onValueChange={value => updateLine(line.key, { price: value })}/>,
        vat: <MoneyInput label={'Thuế GTGT (%)' + suffix} fractionDigits={2} max={100} rawValue={line.vat}
          onValueChange={value => updateLine(line.key, { vat: value })}/>,
        total: currency(Number(line.amount) * Number(line.price)),
        action: <button type="button" disabled={draftLines.length === 1 || busy}
          aria-label={`Bỏ dòng ${index + 1}`} onClick={() => setDraftLines(current => current.filter(item => item.key !== line.key))}>×</button>,
      }
    })
  }

  const selectStockUnit = (key: string, id: number) => setInventoryUnits(current => ({ ...current, [key]: id }))
  const listing = tab === 'documents' ? documents : items
  const itemRow = editor?.type === 'item' ? editor.row : undefined
  const definingProduct = editor?.type === 'item' && editor.kind === 'PRODUCT' && !itemRow
  const visibleReferences = refKind
    ? refs.filter(row => row.kind === refKind && matches(query, row.name, row.contact, row.phone, row.code, row.parent_id ? units.get(row.parent_id)?.name : undefined)) : []
  const changeQuery = (next: string) => { setQuery(next); setPage(0) }
  const reload = () => { setError(''); refresh(current => current + 1) }

  const columnTab = tab === 'products' || tab === 'outputs' || tab === 'documents' ? tab : null
  const showColumn = (column: ProductColumn) => (tab !== 'products' && tab !== 'outputs') || columns[tab].includes(column)
  const showDocumentColumn = (column: keyof typeof documentColumns) => columns.documents.includes(column)

  return <section id="content" className="management-content warehouse">
    <h1>Quản lý kho</h1>
    <FeatureTabs<Tab> label="Quản lý kho" current={tab} tabs={primaryTabs.map(key => [key, menu[key]])}
      onChange={chooseTab} extra={<Dropdown aria-label="Danh mục kho" value={catalogTabs.find(key => key === tab) ?? ''}
        onChange={event => { if (event.target.value) chooseTab(event.target.value as Tab) }}>
        <option value="" disabled>Danh mục kho</option>
        {catalogTabs.map(key => <option key={key} value={key}>{menu[key]}</option>)}
      </Dropdown>
    }/>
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
        {tab !== 'services' && <>
          <Dropdown aria-label="Nhãn hiệu" value={brand} onChange={event => { setBrand(event.target.value); setPage(0) }}>
            <option value="">Tất cả nhãn hiệu</option>{refOptions('brands')}
          </Dropdown>
          <Dropdown aria-label="Nhà cung cấp" value={supplier} onChange={event => { setSupplier(event.target.value); setPage(0) }}>
            <option value="">Tất cả nhà cung cấp</option>{refOptions('suppliers')}
          </Dropdown>
        </>}
        <Dropdown aria-label="Trạng thái bán" value={sale} onChange={event => { setSale(event.target.value); setPage(0) }}>
          <option value="">Tất cả trạng thái bán</option><option value="YES">Đang bán</option><option value="NO">Ngừng bán</option>
        </Dropdown>
        {(tab === 'products' || tab === 'outputs') && <button type="button" onClick={() => open({ type: 'item', kind: 'PRODUCT' })}>Thêm hàng</button>}
        {(tab === 'sale' || tab === 'services') && <button type="button" onClick={() => open({ type: 'item', kind: 'SERVICE' })}>Thêm dịch vụ</button>}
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
      {columnTab && <details className="warehouse-columns" key={columnTab}>
        <summary>Cột hiển thị</summary>
        <div className="warehouse-column-options">
          {Object.entries(columnSettings[columnTab].labels).map(([key, label]) => <label className="checkbox-label" key={key}>
            <input type="checkbox" checked={columns[columnTab].includes(key)} onChange={event => {
              const checked = event.target.checked
              setColumns(current => ({ ...current, [columnTab]: checked
                ? [...current[columnTab], key] : current[columnTab].filter(column => column !== key) }))
            }}/>{label}
          </label>)}
          <button type="button" onClick={() => setColumns(current => ({
            ...current, [columnTab]: columnSettings[columnTab].defaults,
          }))}>Khôi phục mặc định</button>
        </div>
      </details>}
      <button type="button" onClick={reload}>Tải lại</button>
      {tab === 'inventory' && <>
        <Dropdown aria-label="Vị trí tồn kho" value={location} onChange={event => { setLocation(event.target.value); setError('') }}>
          <option value="warehouse">Kho chính</option><option value="rooms">Tất cả phòng</option>
          {rooms.map(room => <option key={room.id} value={room.id}>Phòng {room.number}</option>)}
        </Dropdown>
        <button type="button" disabled={busy} onClick={printInventory}>In / Lưu PDF</button>
      </>}
    </div>
    {activeItems && <div className="warehouse-scroll"><table className="warehouse-item-table"><thead><tr>
      <th>Tên</th>{productColumnKeys.filter(showColumn).map(key => <th key={key}>{productColumns[key]}</th>)}<th>Thao tác</th>
      </tr></thead>
      <tbody>{items.rows.map(row => <tr key={row.id}><th scope="row">{row.name}</th>
        {showColumn('classification') && <td>{row.kind === 'SERVICE' ? 'Dịch vụ' : row.production_output ? 'Hàng sản xuất' : row.sold_in_room ? 'Bán theo phòng' : 'Vật tư vận hành'}</td>}
        {showColumn('category') && <td>{row.category || '—'}</td>}
        {showColumn('brand') && <td>{row.brand || '—'}</td>}
        {showColumn('importPrice') && <td>{row.import_price != null ? `${currency(row.import_price)} / ${row.import_unit}` : '—'}</td>}
        {showColumn('salePrice') && <td>{currency(row.price)} / {row.unit}</td>}
        {row.kind === 'PRODUCT' ? <StockCells row={row} units={units}
          selected={showColumn('unit') ? catalogUnits[row.id] : undefined} showUnit={showColumn('unit')} showStock={showColumn('stock')}
          onSelect={id => setCatalogUnits(current => ({ ...current, [row.id]: id }))}/>
          : <>{showColumn('unit') && <td>—</td>}{showColumn('stock') && <td>—</td>}</>}
        {showColumn('status') && <td>{row.for_sale ? 'Đang bán' : 'Ngừng bán'}</td>}<td><div className="warehouse-actions">
          <button onClick={() => open({ type: 'view', row })}>Xem</button>
          <button onClick={() => open({ type: 'item', kind: row.kind, row })}>Sửa</button>
          <button disabled={row.stock > 0} onClick={() => open({ type: 'delete', row })}>Xóa</button>
        </div></td></tr>)}</tbody></table></div>}
    {refKind && <div className="warehouse-scroll"><table><thead><tr>{refKind === 'units' && <th>Mã đơn vị</th>}<th>Tên</th>{refKind === 'units' && <><th>Đơn vị cha</th><th>Số quy đổi</th></>}{refKind === 'suppliers' && <><th>Địa chỉ</th><th>Số điện thoại</th></>}<th>Thao tác</th></tr></thead>
      <tbody>{visibleReferences.map(row => <tr key={row.id}>
        {refKind === 'units' && <td>{row.code || '—'}</td>}
        <th scope="row">{row.name}</th>{refKind === 'units' && <>
          <td>{(row.parent_id && units.get(row.parent_id)?.name) || '—'}</td>
          <td>{row.conversion?.toLocaleString('vi-VN', { maximumFractionDigits: 6 }) ?? '—'}</td></>}{refKind === 'suppliers' && <><td>{row.contact || '—'}</td><td>{row.phone || '—'}</td></>}<td><div className="warehouse-actions">
          {row.kind === 'suppliers' && <button onClick={() => open({ type: 'viewSupplier', row })}>Xem</button>}
          <button onClick={() => open({ type: 'reference', kind: row.kind, row })}>Sửa</button>
          <button onClick={() => open({ type: 'deleteReference', row })}>Xóa</button>
        </div></td></tr>)}</tbody></table></div>}
    {refKind && !error && !visibleReferences.length && <p>Không có kết quả.</p>}
    {tab === 'documents' && <div className="warehouse-scroll"><table className="warehouse-item-table"><thead><tr>
      <th>Mã phiếu</th>{Object.entries(documentColumns).filter(([key]) => columns.documents.includes(key))
        .map(([key, label]) => <th key={key}>{label}</th>)}<th>Thao tác</th>
      </tr></thead>
      <tbody>{documents.rows.map(row => <tr key={row.id}><th scope="row">#{row.id}</th>
        {showDocumentColumn('type') && <td>{docName(row.kind)}</td>}
        {showDocumentColumn('date') && <td>{hotelDate(row.recorded_at)}</td>}
        {showDocumentColumn('actor') && <td>{row.actor}</td>}
        {showDocumentColumn('partner') && <td>{row.supplier || '—'}</td>}
        {showDocumentColumn('recipient') && <td>{documentRecipient(row)}</td>}
        {showDocumentColumn('destination') && <td>{row.kind === 'IN' ? 'Kho chính'
          : row.receiving_room || row.room_name ? `Phòng ${row.receiving_room || row.room_name}` : 'Xuất nội bộ'}</td>}
        <td><button disabled={busy} onClick={() => viewDocument(row)}>Xem phiếu</button></td></tr>)}</tbody></table></div>}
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
        : editor.type === 'viewSupplier' ? 'Chi tiết nhà cung cấp' : editor.type === 'view' ? 'Chi tiết mặt hàng' : editor.type === 'document' ? docName(editor.row.kind) : 'Xác nhận xóa'}
      busy={busy} onClose={() => setEditor(undefined)} wide
      className={voucherKind || editor.type === 'document' ? 'warehouse-voucher-modal' : undefined}>
      {editor.type === 'viewSupplier' ? <dl className="warehouse-detail">
        <dt>Tên</dt><dd>{editor.row.name}</dd><dt>Địa chỉ</dt><dd>{editor.row.contact || '—'}</dd>
        <dt>Số điện thoại</dt><dd>{editor.row.phone || '—'}</dd>
      </dl> : editor.type === 'view' ? <dl className="warehouse-detail">
        <dt>Tên</dt><dd>{editor.row.name}</dd><dt>Đơn vị</dt><dd>{editor.row.unit}</dd><dt>Loại hàng</dt><dd>{editor.row.category || '—'}</dd>
        <dt>Nhãn hiệu</dt><dd>{editor.row.brand || '—'}</dd><dt>Giá bán</dt><dd>{currency(editor.row.price)}</dd>
        {editor.row.kind === 'PRODUCT' && <><dt>Giá nhập gần nhất</dt><dd>{editor.row.import_price != null
          ? `${currency(editor.row.import_price)} / ${editor.row.import_unit}` : '—'}</dd>
          <dt>Bán theo phòng</dt><dd>{editor.row.sold_in_room ? 'Có' : 'Không'}</dd><dt>Tồn kho</dt><dd>{quantity(editor.row.stock)}</dd></>}
        <dt>Trạng thái bán</dt><dd>{editor.row.for_sale ? 'Đang bán' : 'Ngừng bán'}</dd>
      </dl> : editor.type === 'document' ? <><MovementDetail row={editor.row} lines={editor.lines}/><button type="button" onClick={() => {
        const row = { ...editor.row, lines: editor.lines }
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
          {editor.kind === 'suppliers' && <>
            <label>Địa chỉ<input name="contact" defaultValue={editor.row?.contact} maxLength={200}/></label>
            <label>Số điện thoại<input name="phone" {...phoneInputProps} defaultValue={editor.row?.phone ?? ''}/></label>
          </>}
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
          {editor.kind === 'PRODUCT' && <>
            <label className="checkbox-label"><input type="checkbox" checked={productionOutput} onChange={event => {
              setProductionOutput(event.target.checked)
              if (event.target.checked) setRoomSale(false)
            }}/>Hàng sản xuất</label>
            <label className="checkbox-label"><input type="checkbox" checked={roomSale} onChange={event => {
              setRoomSale(event.target.checked)
              if (event.target.checked) setProductionOutput(false)
            }}/>Bán theo phòng</label>
            {roomSale && <label>Ngưỡng cảnh báo mỗi phòng {itemRow?.unit && `(${itemRow.unit})`}
              <MoneyInput name="roomStockThreshold" fractionDigits={3} min={0} defaultValue={itemRow?.room_stock_threshold ?? 0}/>
            </label>}
          </>}
          {!definingProduct && <>
            {(owner || editor.kind === 'SERVICE') && <label>Giá bán (đồng)<MoneyInput name="price" defaultValue={itemRow?.price ?? 0}/></label>}
            {(editor.kind === 'SERVICE' || roomSale) && <label className="checkbox-label">
              <input name="forSale" type="checkbox" defaultChecked={itemRow?.for_sale || (roomSale && !itemRow?.sold_in_room)}/>Cho phép lễ tân bán
            </label>}
          </>}
        </>}
        {voucherKind && <Voucher kind={voucherKind} date={voucherDate}
          party={voucherKind === 'IN' ? referenceSelect('Nhà cung cấp', 'supplierId', 'suppliers', undefined, true)
            : <label>Người nhận<Dropdown name="recipient" required>
              <option value="">Chọn tài khoản người nhận</option>
              {recipients.map(person => <option key={person.username} value={person.username}>
                {recipientLabel(person.name, person.department)}
              </option>)}
            </Dropdown></label>}
          room={needsIssueRoom && <label>Phòng nhận hàng<Dropdown name="roomId" required value={issueRoom} disabled={busy}
            onChange={event => {
              setIssueRoom(event.target.value)
              setDraftLines(current => current.map(line => ({ ...line, amount: line.fillThreshold ? '' : line.amount,
                fillThreshold: false, message: '' })))
            }}>
            <option value="">Chọn phòng</option>{rooms.filter(room => room.active).map(room =>
              <option key={room.id} value={room.id}>Phòng {room.number}</option>)}
          </Dropdown></label>}>
          <VoucherTable kind={voucherKind} rows={voucherRows(voucherKind)} editing/>
          <div className="warehouse-actions warehouse-voucher-footer">
            <button type="button" disabled={busy || draftLines.length >= 100}
              onClick={() => setDraftLines(current => [...current, draftLine()])}>+ Thêm dòng hàng</button>
            {voucherKind === 'IN' && <strong>Tổng tiền {currency(draftLines.reduce((sum, line) => sum + Number(line.amount) * Number(line.price), 0))}</strong>}
          </div>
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
        <InventoryTable rows={printing.rows} byRoom={printing.location !== 'warehouse'} units={units} selections={inventoryUnits}/></> : <MovementDetail row={printing} lines={printing.lines}/>}
    </section>, document.body)}
  </section>
}
