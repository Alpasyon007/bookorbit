import { ref } from 'vue'
import { nativePlugin } from './platform'

interface ServerConfigPlugin {
  get(): Promise<{ url: string | null; recent: string[] }>
  change(): Promise<void>
}

/** The server the Android shell opened, and a way back to its connect screen. */
export function useNativeServer() {
  const plugin = nativePlugin<ServerConfigPlugin>('ServerConfig')
  const server = ref<string | null>(null)
  const changing = ref(false)

  async function load(): Promise<void> {
    if (!plugin) return
    try {
      server.value = (await plugin.get()).url
    } catch {
      server.value = null
    }
  }

  async function changeServer(): Promise<void> {
    if (!plugin || changing.value) return
    changing.value = true
    try {
      await plugin.change()
    } finally {
      changing.value = false
    }
  }

  return { available: plugin !== undefined, server, changing, load, changeServer }
}
