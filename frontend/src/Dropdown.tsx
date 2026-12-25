import { Children, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ComponentPropsWithoutRef, KeyboardEvent, ReactNode } from 'react'

import { foldSearch } from './useLocalDirectory'

type Option = { value: string; label: string; disabled: boolean }
type Props = Omit<ComponentPropsWithoutRef<'select'>, 'multiple' | 'size'> & { displayValue?: string }

function getOptions(children: ReactNode): Option[] {
  return Children.toArray(children).flatMap(child => {
    if (!isValidElement<{ children?: ReactNode; value?: string | number; disabled?: boolean }>(child)) return []
    if (child.type !== 'option') return getOptions(child.props.children)
    const label = Children.toArray(child.props.children).join('').trim()
    return [{ value: String(child.props.value ?? label), label, disabled: !!child.props.disabled }]
  })
}

export default function Dropdown({ children, id, value, defaultValue, onChange, onInvalid,
  className, disabled, required, displayValue, 'aria-label': ariaLabel, 'aria-labelledby': labelledBy, ...fieldProps }: Props) {
  const listId = useId()
  const errorId = `${listId}-error`
  const field = useRef<HTMLSelectElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLSpanElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const options = getOptions(children)
  const [current, setCurrent] = useState(() => String(defaultValue ?? options.find(option => !option.disabled)?.value ?? ''))
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [invalid, setInvalid] = useState(false)
  const selected = options.findIndex(option => option.value === String(value ?? current))
  const expanded = open && !disabled
  const term = foldSearch(query.trim())
  const visible = options.map((option, index) => ({ option, index }))
    .filter(({ option }) => foldSearch(option.label).includes(term))
  const enabled = visible.filter(({ option }) => !option.disabled).map(({ index }) => index)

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
      const width = Math.min(Math.max(anchor.width, 200), right - left - gap * 2)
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
    search.current?.focus({ preventScroll: true })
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
    if (expanded && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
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

  function show(text = '', preferred?: number) {
    const match = options.findIndex(option => !option.disabled && foldSearch(option.label).includes(foldSearch(text)))
    setQuery(text)
    setActive(preferred ?? (!text && selected >= 0 && !options[selected].disabled ? selected : match))
    setOpen(true)
  }

  function triggerKey(event: KeyboardEvent<HTMLButtonElement>) {
    const key = event.key
    if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
      event.preventDefault()
      show('', key === 'End' ? options.findLastIndex(option => !option.disabled) : key === 'Home'
        ? options.findIndex(option => !option.disabled) : undefined)
    } else if (key.length === 1 && key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey
        && !event.nativeEvent.isComposing) {
      event.preventDefault()
      show(key)
    }
  }

  function searchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      trigger.current?.focus({ preventScroll: true })
    } else if (event.key === 'Enter') {
      event.preventDefault()
      choose(active)
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const index = enabled.indexOf(active)
      setActive(enabled[event.key === 'ArrowDown' ? Math.min(enabled.length - 1, index + 1)
        : index < 0 ? enabled.length - 1 : Math.max(0, index - 1)] ?? -1)
    }
  }

  return <span className="app-dropdown" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <button id={id} ref={trigger} type="button" role="combobox" className={`app-dropdown-trigger ${className ?? ''}`}
      disabled={disabled} aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
      aria-required={required} aria-invalid={invalid || undefined} aria-label={ariaLabel} aria-labelledby={labelledBy}
      aria-describedby={[fieldProps['aria-describedby'], invalid ? errorId : null].filter(Boolean).join(' ') || undefined}
      onClick={() => expanded ? setOpen(false) : show()} onKeyDown={triggerKey}>
      <span className="app-dropdown-value">{displayValue ?? options[selected]?.label ?? 'Chọn một mục'}</span>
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
    {expanded && <span ref={list} className="app-dropdown-list" popover="manual">
      <span className="app-dropdown-search"><input ref={search} role="combobox" aria-label="Tìm trong danh sách"
        aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        type="text" autoComplete="off" placeholder="Gõ để tìm…" value={query} onKeyDown={searchKey}
        onChange={event => {
          const text = event.target.value
          setQuery(text)
          setActive(options.findIndex(option => !option.disabled && foldSearch(option.label).includes(foldSearch(text.trim()))))
        }}/></span>
      <span className="app-dropdown-options" id={listId} role="listbox" aria-label={ariaLabel ?? 'Các lựa chọn'}
        onMouseDown={event => event.preventDefault()}>
        {visible.map(({ option, index }) => <span id={`${listId}-${index}`} key={option.value} role="option"
          aria-selected={index === selected} aria-disabled={option.disabled || undefined}
          className={`app-dropdown-option${index === active ? ' is-active' : ''}`}
          onClick={event => { event.preventDefault(); choose(index) }}>
          <span>{option.label}</span>{index === selected && <span aria-hidden="true">✓</span>}
        </span>)}
      </span>
      {!visible.length && <span className="app-dropdown-empty" role="status">Không có lựa chọn phù hợp.</span>}
    </span>}
  </span>
}
