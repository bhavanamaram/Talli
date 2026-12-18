import { afterEach, expect, test, vi } from 'vitest'
import { ready } from '../src/services/health'

afterEach(() => { vi.unstubAllGlobals() })

test('requires a healthy response', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({ status: 'UP' }))
    .mockResolvedValueOnce(Response.json({ status: 'DOWN' }, { status: 503 }))
    .mockRejectedValueOnce(new Error('offline')))
  expect(await ready()).toBe(true)
  expect(await ready()).toBe(false)
  expect(await ready()).toBe(false)
})
