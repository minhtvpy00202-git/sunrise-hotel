import { useLayoutEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'

export default function MoneyInput({ name, defaultValue }: { name: string; defaultValue?: number }) {
  const [digits, setDigits] = useState(defaultValue === undefined ? '' : String(defaultValue))
  const input = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null)
  const formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  useLayoutEffect(() => {
    if (caret.current !== null) {
      input.current?.setSelectionRange(caret.current, caret.current)
      caret.current = null
    }
  })
  function change(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value
    if (!/^[\d.]*$/.test(value)) return
    const position = event.target.selectionStart ?? value.length
    const count = value.slice(0, position).replace(/\D/g, '').length
    const next = value.replace(/\D/g, '').replace(/^0+(?=\d)/, '')
    if (next.length > 15) return
    const display = next.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
    let seen = 0
    let offset = 0
    while (offset < display.length && seen < count) {
      if (/\d/.test(display[offset])) seen += 1
      offset += 1
    }
    caret.current = offset
    setDigits(next)
  }
  return <><input ref={input} type="text" inputMode="numeric" required value={formatted} onChange={change} />
    <input type="hidden" name={name} value={digits} /></>
}
