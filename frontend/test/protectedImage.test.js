import test from 'node:test'
import assert from 'node:assert/strict'

globalThis.localStorage = {
  getItem: () => '',
  setItem: () => {},
  removeItem: () => {}
}

const { fetchProtectedImage, setToken } = await import('../src/services/api.js')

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
    assert.equal(requestUrl, 'http://localhost:4000/api/brothers/12/photo')
    assert.equal(requestHeaders.Authorization, 'Bearer test-token')
  } finally {
    globalThis.fetch = originalFetch
    setToken('')
  }
})
