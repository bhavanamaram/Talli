export async function ready(): Promise<boolean> {
  try {
    const response = await fetch('/api/v1/health', {
      cache: 'no-store', signal: AbortSignal.timeout(6000),
    })
    return response.ok && (await response.json()).status === 'UP'
  } catch {
    return false
  }
}
