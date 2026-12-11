/**
 * IEMAS Frontend - API Client
 *
 * Every request carries the signed-in user's Supabase access token. The
 * backend verifies it (backend/app/auth.py); a 401 means the session is gone,
 * so the user is sent back to the login page.
 */
import { supabase } from './supabase'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000'

/** Current access token. getSession() refreshes it when it has expired. */
export async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}

/** Browsers cannot set headers on a WebSocket, so the token goes in the query. */
export async function withAccessToken(url: string): Promise<string> {
  const token = await getAccessToken()
  if (!token) return url
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`
}

function handleUnauthorized() {
  if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`
  }
}

async function authHeaders(extra: HeadersInit = {}): Promise<HeadersInit> {
  const token = await getAccessToken()
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  }
}

export const api = {
  async fetch(endpoint: string, options: RequestInit = {}) {
    const response = await fetch(`${API_URL}${endpoint}`, {
      ...options,
      headers: await authHeaders({ 'Content-Type': 'application/json', ...options.headers }),
    })

    if (response.status === 401) {
      handleUnauthorized()
      throw new Error('Session expired. Please sign in again.')
    }
    if (!response.ok) {
      throw new Error(`API Error: ${response.statusText}`)
    }
    return response.json()
  },

  async get(endpoint: string) {
    return this.fetch(endpoint)
  },

  async post(endpoint: string, data: unknown) {
    return this.fetch(endpoint, { method: 'POST', body: JSON.stringify(data) })
  },

  async put(endpoint: string, data: unknown) {
    return this.fetch(endpoint, { method: 'PUT', body: JSON.stringify(data) })
  },

  async delete(endpoint: string) {
    return this.fetch(endpoint, { method: 'DELETE' })
  },

  /**
   * Authenticated file download (CSV/JSON export). window.open() cannot send
   * the Authorization header, so fetch the file and save it from a blob URL.
   */
  async download(endpoint: string, filename: string) {
    const response = await fetch(`${API_URL}${endpoint}`, { headers: await authHeaders() })
    if (response.status === 401) {
      handleUnauthorized()
      throw new Error('Session expired. Please sign in again.')
    }
    if (!response.ok) throw new Error(`Export failed: ${response.statusText}`)
    const url = URL.createObjectURL(await response.blob())
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  },
}
