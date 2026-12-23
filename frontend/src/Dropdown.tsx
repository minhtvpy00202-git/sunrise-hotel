import { Children, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ComponentPropsWithoutRef, KeyboardEvent, ReactNode } from 'react'

type Option = { value: string; label: string; disabled: boolean }
type Props = Omit<ComponentPropsWithoutRef<'select'>, 'multiple' | 'size'>

function getOptions(children: ReactNode): Option[] {
  return Children.toArray(children).flatMap(child => {
    if (!isValidElement<{ children?: ReactNode; value?: string | number; disabled?: boolean }>(child)) return []
    if (child.type !== 'option') return getOptions(child.props.children)
    const label = Children.toArray(child.props.children).join('').trim()
    return [{ value: String(child.props.value ?? label), label, disabled: !!child.props.disabled }]
  })
}

export default function Dropdown({ children, id, value, defaultValue, onChange, onInvalid,
  className, disabled, required, 'aria-label': ariaLabel, 'aria-labelledby': labelledBy, ...fieldProps }: Props) {
  const listId = useId()
  const errorId = `${listId}-error`
  const field = useRef<HTMLSelectElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLSpanElement>(null)
  const typing = useRef({ text: '', time: 0 })
  const options = getOptions(children)
  const [current, setCurrent] = useState(() => String(defaultValue ?? options.find(option => !option.disabled)?.value ?? ''))
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [invalid, setInvalid] = useState(false)
  const selected = options.findIndex(option => option.value === String(value ?? current))
  const expanded = open && !disabled

  useLayoutEffect(() => {
    const select = field.current
    if (value === undefined && select && select.value !== current) setCurrent(select.value)
  }, [children, current, value])

  useEffect(() => {
    const select = field.current
    const form = select?.form
    if (!form || !select) return
    const reset = (event: Event) => {
      queueMicrotask(() => {
        if (event.defaultPrevented) return
        setCurrent(select.value)
        setInvalid(false)
        setOpen(false)
      })
    }
    form.addEventListener('reset', reset)
    return () => form.removeEventListener('reset', reset)
  }, [fieldProps.form])

  useLayoutEffect(() => {
    const button = trigger.current
    const popup = list.current
    if (!expanded || !button || !popup) return
    popup.showPopover?.()

    function place() {
      if (!button || !popup) return
      const anchor = button.getBoundingClientRect()
      const viewport = window.visualViewport
      const top = viewport?.offsetTop ?? 0
      const left = viewport?.offsetLeft ?? 0
      const bottom = top + (viewport?.height ?? window.innerHeight)
      const right = left + (viewport?.width ?? window.innerWidth)
      const gap = 6
      if (anchor.bottom <= top || anchor.top >= bottom) { setOpen(false); return }
      const below = bottom - anchor.bottom - gap * 2
      const above = anchor.top - top - gap * 2
      const flip = below < Math.min(240, popup.scrollHeight) && above > below
      const width = Math.min(anchor.width, right - left - gap * 2)
      popup.style.width = width + 'px'
      popup.style.maxHeight = Math.max(0, Math.min(280, flip ? above : below)) + 'px'
      popup.style.left = Math.max(left + gap, Math.min(anchor.left, right - gap - width)) + 'px'
      popup.style.top = flip ? 'auto' : anchor.bottom + gap + 'px'
      popup.style.bottom = flip ? window.innerHeight - anchor.top + gap + 'px' : 'auto'
    }
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !button?.contains(event.target) && !popup?.contains(event.target)) setOpen(false)
    }
    const viewport = window.visualViewport
    place()
    document.addEventListener('pointerdown', dismiss, true)
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    viewport?.addEventListener('resize', place)
    viewport?.addEventListener('scroll', place)
    return () => {
      popup.hidePopover?.()
      document.removeEventListener('pointerdown', dismiss, true)
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
      viewport?.removeEventListener('resize', place)
      viewport?.removeEventListener('scroll', place)
    }
  }, [expanded])

  useLayoutEffect(() => {
    if (expanded && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [active, expanded, listId])

  function choose(index: number) {
    const option = options[index]
    const select = field.current
    if (!option || option.disabled || !select || select.matches(':disabled')) return
    if (select.value !== option.value) {
      select.value = option.value
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }

  const first = options.findIndex(option => !option.disabled)
  function show(index = options[selected]?.disabled ? first : selected >= 0 ? selected : first) {
    if (first < 0) return
    setActive(index)
    setOpen(true)
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>) {
    const key = event.key
    if (key === 'Tab') { setOpen(false); return }
    if (key === 'Escape' && expanded) {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      return
    }
    if (key === 'Enter' || key === ' ') {
      event.preventDefault()
      if (expanded) choose(active)
      else show()
      return
    }
    if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
      event.preventDefault()
      const last = options.findLastIndex(option => !option.disabled)
      if (key === 'Home' || key === 'End') {
        const index = key === 'Home' ? first : last
        if (expanded) setActive(index)
        else show(index)
      } else if (!expanded) {
        show()
      } else {
        const step = key === 'ArrowDown' ? 1 : -1
        for (let next = active + step; next >= 0 && next < options.length; next += step) {
          if (!options[next].disabled) { setActive(next); break }
        }
      }
      return
    }
    if (key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    const now = Date.now()
    const character = key.toLocaleLowerCase('vi')
    const buffer = now - typing.current.time > 650 ? '' : typing.current.text
    const text = buffer === character ? character : buffer + character
    typing.current = { time: now, text }
    const start = expanded ? active : selected
    for (let offset = 0; offset < options.length; offset++) {
      const index = (start + offset + (text.length === 1 ? 1 : 0) + options.length) % options.length
      const option = options[index]
      if (!option.disabled && option.label.toLocaleLowerCase('vi').startsWith(text)) {
        show(index)
        break
      }
    }
  }

  return <span className="app-dropdown">
    <button id={id} ref={trigger} type="button" role="combobox" className={`app-dropdown-trigger ${className ?? ''}`}
      disabled={disabled} aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
      aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
      aria-required={required} aria-invalid={invalid || undefined} aria-label={ariaLabel} aria-labelledby={labelledBy}
      aria-describedby={[fieldProps['aria-describedby'], invalid ? errorId : null].filter(Boolean).join(' ') || undefined}
      onClick={() => expanded ? setOpen(false) : show()} onKeyDown={handleKey} onBlur={() => setOpen(false)}>
      <span className="app-dropdown-value">{options[selected]?.label ?? 'Chọn một mục'}</span>
      <span className="app-dropdown-chevron" aria-hidden="true" />
    </button>
    <select {...fieldProps} ref={field} className="app-dropdown-native" tabIndex={-1} aria-hidden="true"
      value={value} defaultValue={defaultValue} disabled={disabled} required={required}
      onInvalid={event => {
        onInvalid?.(event)
        event.preventDefault()
        setInvalid(true)
        const select = event.currentTarget
        const firstInvalid = select.form?.querySelector('input:invalid, select:invalid, textarea:invalid')
        if (!firstInvalid || firstInvalid === select) trigger.current?.focus()
      }}
      onChange={event => {
        setCurrent(event.currentTarget.value)
        setInvalid(false)
        onChange?.(event)
      }}>{children}</select>
    {invalid && <span id={errorId} className="app-dropdown-error" role="alert">Vui lòng chọn một mục.</span>}
    {expanded && <span ref={list} id={listId} className="app-dropdown-list" role="listbox" popover="manual"
      aria-label={ariaLabel ?? 'Các lựa chọn'} onMouseDown={event => event.preventDefault()}>
      {options.map((option, index) => <span id={`${listId}-${index}`} key={option.value} role="option"
        aria-selected={index === selected} aria-disabled={option.disabled || undefined}
        className={`app-dropdown-option${index === active ? ' is-active' : ''}`}
        onClick={event => { event.preventDefault(); choose(index) }}>
        <span>{option.label}</span>{index === selected && <span aria-hidden="true">✓</span>}
      </span>)}
    </span>}
  </span>
}
