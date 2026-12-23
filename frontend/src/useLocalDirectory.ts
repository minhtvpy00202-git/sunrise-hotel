import { useEffect, useMemo, useState } from 'react'
import { readStayResponse } from './stayApi'

const pageSize = 30
const preloadSize = 200
type DirectoryPage<T> = { rows?: T[]; content?: T[]; hasNext: boolean }

export const foldSearch = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd')

export function useLocalDirectory<T>(path: string | null, query: string, page: number, revision: number,
  filter: (rows: T[]) => T[]) {
  const [snapshot, setSnapshot] = useState<{ path: string; rows: T[] | null }>()
  const [remote, setRemote] = useState<DirectoryPage<T>>()
  const [error, setError] = useState('')
  const local = path === snapshot?.path ? snapshot?.rows : undefined
  const remoteMode = local === null

  useEffect(() => {
    if (!path) return
    const request = new AbortController()
    Promise.resolve().then(async () => {
      request.signal.throwIfAborted()
      const response = await readStayResponse(await fetch(path + '?size=' + preloadSize, {
        signal: request.signal, cache: 'no-store',
      }), 'Không tải được danh sách.')
      const result: DirectoryPage<T> = await response.json()
      if (!request.signal.aborted) {
        setSnapshot({ path, rows: result.hasNext ? null : result.rows ?? result.content ?? [] })
        setError('')
      }
    }).catch(() => { if (!request.signal.aborted) setSnapshot({ path, rows: null }) })
    return () => request.abort()
  }, [path, revision])

  useEffect(() => {
    if (!path || !remoteMode) return
    const request = new AbortController()
    const params = new URLSearchParams(query)
    params.set('page', String(page))
    Promise.resolve().then(async () => {
      request.signal.throwIfAborted()
      const response = await readStayResponse(await fetch(path + '?' + params, {
        signal: request.signal, cache: 'no-store',
      }), 'Không tải được danh sách.')
      const result: DirectoryPage<T> = await response.json()
      if (!request.signal.aborted) { setRemote(result); setError('') }
    }).catch(failure => {
      if (!request.signal.aborted) { setError(failure.message); setRemote(undefined) }
    })
    return () => request.abort()
  }, [path, query, page, revision, remoteMode])

  const matched = useMemo(() => local ? filter(local) : null, [local, filter])
  function updateRow(update: (row: T) => T) {
    setSnapshot(current => current?.rows ? { ...current, rows: current.rows.map(update) } : current)
    setRemote(current => current && { ...current, rows: (current.rows ?? current.content ?? []).map(update) })
  }

  return {
    updateRow,
    rows: matched ? matched.slice(page * pageSize, (page + 1) * pageSize) : remoteMode ? remote?.rows ?? remote?.content ?? [] : [],
    hasNext: matched ? matched.length > (page + 1) * pageSize : remoteMode && !!remote?.hasNext,
    loading: !!path && (local === undefined || (remoteMode && !remote && !error)),
    error,
  }
}
