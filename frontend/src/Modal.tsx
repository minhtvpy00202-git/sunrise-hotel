import { useEffect, useId, useRef } from 'react'
import type { PointerEvent, ReactNode } from 'react'

export default function Modal({ title, busy, onClose, children, wide = false, draggable = false, className }: {
  className?: string; wide?: boolean; draggable?: boolean; title: string; busy: boolean; onClose: () => void; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const offset = useRef({ x: 0, y: 0 })
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null)
  useEffect(() => {
    const dialog = ref.current!
    const previous = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    function resetPosition() {
      pointer.current = null
      offset.current = { x: 0, y: 0 }
      dialog.style.translate = ''
    }
    if (draggable) window.addEventListener('resize', resetPosition)
    return () => {
      if (draggable) window.removeEventListener('resize', resetPosition)
      dialog.close()
      document.body.style.overflow = overflow
      previous?.focus()
    }
  }, [draggable])
  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!draggable || event.button !== 0 || !event.isPrimary || (event.target as HTMLElement).closest('button')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const dialog = ref.current
    const previous = pointer.current
    if (!dialog || previous?.id !== event.pointerId) return
    const { left, right, top, bottom } = dialog.getBoundingClientRect()
    const gap = 8
    offset.current.x += Math.max(gap - left, Math.min(event.clientX - previous.x, document.documentElement.clientWidth - gap - right))
    offset.current.y += Math.max(gap - top, Math.min(event.clientY - previous.y, window.innerHeight - gap - bottom))
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
    dialog.style.translate = `${offset.current.x}px ${offset.current.y}px`
  }

  return <dialog ref={ref} className={`editor-modal${wide ? " editor-modal-wide" : ""}${className ? ` ${className}` : ""}`} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); if (!busy) onClose() }}>
    <div className={`modal-heading${draggable ? ' modal-heading-draggable' : ''}`}
      onPointerDown={draggable ? startDrag : undefined} onPointerMove={draggable ? moveDrag : undefined}
      onLostPointerCapture={draggable ? () => { pointer.current = null } : undefined}><h2 id={titleId}>{title}</h2><button type="button" disabled={busy} onClick={onClose} aria-label="Đóng cửa sổ">Đóng</button></div>
    {children}
  </dialog>
}
