import { useLayoutEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'

function format(value: string) {
  const [whole, fraction] = value.split(',')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return fraction === undefined ? grouped : `${grouped},${fraction}`
}

export default function MoneyInput({ name, defaultValue, fractionDigits = 0, min, max, rawValue, onValueChange, label, optional = false }: {
  name?: string; defaultValue?: number; fractionDigits?: number; min?: number; max?: number
  rawValue?: string; onValueChange?: (value: string) => void; label?: string; optional?: boolean
}) {
  const [localValue, setValue] = useState(() => defaultValue === undefined ? '' : String(defaultValue).replace('.', ','))
  const input = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null)
  const value = rawValue === undefined ? localValue : rawValue.replace('.', ',')
  const numeric = value.replace(',', '.')
  const amount = Number(numeric)
  useLayoutEffect(() => {
    const invalid = numeric !== '' && ((min !== undefined && amount < min) || (max !== undefined && amount > max))
    input.current?.setCustomValidity(invalid ? 'Số lượng nằm ngoài khoảng cho phép.' : '')
    if (caret.current !== null) {
      input.current?.setSelectionRange(caret.current, caret.current)
      caret.current = null
    }
  })
  function change(event: ChangeEvent<HTMLInputElement>) {
    const typed = event.target.value
    if (!/^[\d.]*(,\d*)?$/.test(typed)) return
    const position = event.target.selectionStart ?? typed.length
    const [whole, fraction] = typed.replaceAll('.', '').split(',')
    if (fraction !== undefined && (!fractionDigits || fraction.length > fractionDigits)) return
    const integer = whole.replace(/^0+(?=\d)/, '')
    if (integer.length > (fractionDigits ? 9 : 15)) return
    const next = fraction === undefined ? integer : `${integer || '0'},${fraction}`
    const display = format(next)
    const count = typed.slice(0, position).replaceAll('.', '').length
    let seen = 0
    let offset = 0
    while (offset < display.length && seen < count) {
      if (display[offset] !== '.') seen += 1
      offset += 1
    }
    if (next === value) {
      event.target.value = display
      event.target.setSelectionRange(offset, offset)
      return
    }
    caret.current = offset
    if (onValueChange) onValueChange(next.replace(',', '.'))
    else setValue(next)
  }
  return <><input ref={input} type="text" aria-label={label} inputMode={fractionDigits ? 'decimal' : 'numeric'} required={!!name && !optional} value={format(value)} onChange={change} />
    {name && <input type="hidden" name={name} value={numeric} />}</>
}
