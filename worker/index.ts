export interface Env {
  ASSETS: Fetcher
  DB: D1Database
}

const ALLOWED_KEYS = new Set([
  'pc_users',
  'pc_pedidos',
  'pc_registros',
  'pc_noticias',
  'pc_lastseen',
])

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,PUT,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  }
}

function json(data: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(), ...(init.headers || {}) },
  })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
      return new Response(null, { headers: corsHeaders() })
    }

    const match = url.pathname.match(/^\/api\/kv\/([a-zA-Z0-9_]+)$/)
    if (match) {
      const key = match[1]
      if (!ALLOWED_KEYS.has(key)) {
        return json({ error: 'unknown key' }, { status: 400 })
      }

      if (request.method === 'GET') {
        const row = await env.DB.prepare('SELECT value FROM kv_store WHERE key = ?').bind(key).first<{ value: string }>()
        if (!row) return json({ value: null })
        return json({ value: JSON.parse(row.value) })
      }

      if (request.method === 'PUT') {
        let body: unknown
        try {
          body = await request.json()
        } catch {
          return json({ error: 'invalid json body' }, { status: 400 })
        }
        const now = new Date().toISOString()
        await env.DB.prepare(
          'INSERT INTO kv_store (key, value, updated_at) VALUES (?, ?, ?) ' +
          'ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
        ).bind(key, JSON.stringify(body), now).run()
        return json({ ok: true })
      }

      return json({ error: 'method not allowed' }, { status: 405 })
    }

    // Not an API route: fall back to the static frontend build.
    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>
