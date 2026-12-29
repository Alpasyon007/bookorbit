import type { AppPackageRelease, AppUpdateResponse } from '@bookorbit/types'
import { api } from '@/lib/api'

/** The app package this server carries, or null. An official or older server has no such route. */
export async function fetchAppRelease(): Promise<AppPackageRelease | null> {
  const response = await api('/api/v1/bookorbitpp/app-update')
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`App update check answered ${response.status}`)
  const update: AppUpdateResponse = await response.json()
  return update.release
}
