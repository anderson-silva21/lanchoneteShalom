import test from 'node:test'
import assert from 'node:assert/strict'

globalThis.localStorage = {
  getItem: () => '',
  setItem: () => {},
  removeItem: () => {}
}

const { fetchProtectedImage, resolveProtectedMediaUrl, setToken } = await import('../src/services/api.js')

test('resolveProtectedMediaUrl aceita API relativa /api usada no build de produção', () => {
  assert.equal(
    resolveProtectedMediaUrl('/api/brothers/12/photo?source=manual', '/api', 'http://intranet.example:4173'),
    'http://intranet.example:4173/api/brothers/12/photo?source=manual'
  )
  assert.equal(
    resolveProtectedMediaUrl('/api/brothers/12/photo', 'http://127.0.0.1:4000/api', 'http://127.0.0.1:4173'),
    'http://127.0.0.1:4000/api/brothers/12/photo'
  )
})

test('foto protegida usa a rota completa sem duplicar /api e envia o token', async () => {
  const originalFetch = globalThis.fetch
  let requestUrl
  let requestHeaders
  globalThis.fetch = async (url, options) => {
    requestUrl = String(url)
    requestHeaders = options.headers
    return {
      ok: true,
      headers: { get: (name) => (String(name).toLowerCase() === 'content-type' ? 'image/webp' : null) },
      blob: async () => new Blob(['photo'])
    }
  }
  setToken('test-token')
  try {
    await fetchProtectedImage('/api/brothers/12/photo')
    assert.match(requestUrl, /\/api\/brothers\/12\/photo$/)
    assert.equal(requestHeaders.Authorization, 'Bearer test-token')
  } finally {
    globalThis.fetch = originalFetch
    setToken('')
  }
})
