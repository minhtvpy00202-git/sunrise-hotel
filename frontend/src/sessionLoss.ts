const sessionPath = '/api/v1/session'
const sessionMarker = 'sunrise.session.expiresAt'

export function rememberSession(expiresAt?: number) {
  sessionStorage.setItem(sessionMarker, String(expiresAt ?? 0))
}

export function forgetSession() {
  sessionStorage.removeItem(sessionMarker)
}

export function observeSessionLoss(onLoss: (reason: string) => void) {
  const original = window.fetch.bind(window)
  let watching = true
  let checking = false

  function notify(response: Response) {
    const marker = sessionStorage.getItem(sessionMarker)
    if (!watching || marker === null) return
    const reason = response.headers.get('X-Sunrise-Session-Reason')
    const deadline = Number(marker)
    onLoss(reason === 'account-unavailable' ? 'Tài khoản hiện không khả dụng'
      : reason === 'expired' || (deadline > 0 && Date.now() >= deadline)
        ? 'Phiên đăng nhập đã hết hạn' : 'Phiên đăng nhập không còn hợp lệ')
  }

  const fetchWithSession: typeof fetch = async (input, init) => {
    const response = await original(input, init)
    if (!watching || sessionStorage.getItem(sessionMarker) === null ||
        (response.status !== 401 && response.status !== 403)) return response

    const url = new URL(input instanceof Request ? input.url : input, window.location.href)
    if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/v1/') ||
        url.pathname.startsWith('/api/v1/public/') || url.pathname === sessionPath + '/login') return response

    if (response.status === 401) notify(response)
    else if (!checking && !['GET', 'HEAD', 'OPTIONS'].includes(
      (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase())) {
      // A stale CSRF token can return 403 before the server checks the session.
      checking = true
      void original(sessionPath, { cache: 'no-store' })
        .then(session => { if (session.status === 401) notify(session) })
        .catch(() => {})
        .finally(() => { checking = false })
    }
    return response
  }

  const previous = window.fetch
  window.fetch = fetchWithSession
  return () => {
    watching = false
    if (window.fetch === fetchWithSession) window.fetch = previous
  }
}
