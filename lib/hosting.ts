export const hosted = process.env.NEXT_PUBLIC_OPSHUB_HOSTED === '1'
export const apiBase = hosted ? '/api' : (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:8000/api').replace(/\/$/, '')
