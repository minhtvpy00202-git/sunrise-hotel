export async function readStayResponse(response: Response, fallback: string) {
  if (!response.ok) {
    const problem = await response.json().catch(() => null)
    throw new Error(problem?.detail ?? problem?.message ?? fallback)
  }
  return response
}

export async function postStay(path: string, payload: object) {
  const tokenResponse = await fetch('/api/v1/session/csrf')
  if (!tokenResponse.ok) throw new Error('Không lấy được phiên bảo mật.')
  const csrf = await tokenResponse.json()
  return readStayResponse(await fetch('/api/v1/reception' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [csrf.headerName]: csrf.token },
    body: JSON.stringify(payload),
  }), 'Chưa lưu được giao dịch.')
}

export function readGuest(data: FormData, prefix = '') {
  return Object.fromEntries(['kind', 'name', 'birthDate', 'gender', 'document', 'nationality', 'address', 'phone']
    .map(field => [field, data.get(prefix + field)]))
}

export const money = (value: number) => new Intl.NumberFormat('vi-VN').format(value)


export type SaleItem = { id: number; name: string; unit: string; kind: string; price: number; stock: number; room_stock_threshold?: number }
export type ChargeDraft = Record<number, { item: SaleItem; quantity: string; requestId: string }>

function getChargeLines(draft: ChargeDraft) {
  return Object.values(draft)
    .filter(({ quantity }) => Number(quantity) > 0)
    .map(({ item, quantity, requestId }) => ({
      catalogId: item.id, name: item.name, unit: item.unit, unitPrice: item.price,
      quantity: Number(quantity), requestId,
      stock: item.kind === 'PRODUCT' ? item.stock : undefined,
    }))
}

export function canSaveCharges(draft: ChargeDraft) {
  const lines = getChargeLines(draft)
  return lines.length > 0 && lines.every(({ quantity, stock }) => stock === undefined || quantity <= stock)
}

export function postCharges(roomId: number, stayId: number, draft: ChargeDraft) {
  const charges = getChargeLines(draft).map(({ stock: _stock, ...charge }) => charge)
  return postStay(`/rooms/${roomId}/stay/charges/batch`, { stayId, charges })
}
