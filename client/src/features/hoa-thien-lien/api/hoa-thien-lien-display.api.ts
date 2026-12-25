import type { HoaThienLienDisplay } from '@bookorbit/types'
import { api } from '@/lib/api'

const ENDPOINT = '/api/v1/hoa-thien-lien/display'

async function readDisplay(res: Response): Promise<HoaThienLienDisplay> {
  if (!res.ok) throw new Error('display settings request failed')
  return res.json()
}

export async function fetchHoaThienLienDisplay(): Promise<HoaThienLienDisplay> {
  return readDisplay(await api(ENDPOINT))
}

export async function saveHoaThienLienDisplay({ effect, intervalSeconds }: HoaThienLienDisplay): Promise<HoaThienLienDisplay> {
  return readDisplay(
    await api(ENDPOINT, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ effect, intervalSeconds }),
    }),
  )
}
