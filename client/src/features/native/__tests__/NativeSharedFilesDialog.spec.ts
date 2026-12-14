import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { createI18n } from 'vue-i18n'
import NativeSharedFilesDialog from '../NativeSharedFilesDialog.vue'

const push = vi.fn<(to: unknown) => void>()
const addFiles = vi.fn<(fileList: FileList | File[], target?: unknown) => void>()
const hasPermission = vi.fn<(name: string) => boolean>()

vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('vue-sonner', () => ({ toast: { error: vi.fn<(message: string) => void>(), success: vi.fn<(message: string) => void>() } }))
vi.mock('@/features/auth/composables/usePermissions', () => ({ usePermissions: () => ({ hasPermission }) }))
vi.mock('@/features/book-dock/composables/useBookDockUpload', () => ({ useBookDockUpload: () => ({ addFiles }) }))
vi.mock('@/features/settings/composables/useAppInfo', () => ({
  useAppInfo: () => ({ maxUploadSizeMb: ref(1), ensureAppInfo: () => Promise.resolve() }),
}))

const i18n = createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false, messages: { en: {} } })

const ConfirmDialogStub = {
  props: ['open', 'confirmDisabled', 'busy'],
  emits: ['confirm', 'cancel'],
  template: `<div v-if="open"><slot /><button data-testid="confirm" :disabled="confirmDisabled" @click="$emit('confirm')" /><button data-testid="cancel" @click="$emit('cancel')" /></div>`,
}

const PENDING = [
  { id: 'f1', uri: 'content://docs/epub', name: 'Dune.epub', mimeType: 'application/epub+zip', size: 2048 },
  { id: 'f2', uri: 'content://docs/zip', name: 'photos.zip', mimeType: 'application/zip', size: 10 },
  { id: 'f3', uri: 'content://docs/m4b', name: 'Long.m4b', mimeType: 'audio/x-m4b', size: 5 * 1024 * 1024 },
]

let release: Mock<(options: { ids?: string[] }) => Promise<void>>

function installShell() {
  release = vi.fn<(options: { ids?: string[] }) => Promise<void>>().mockResolvedValue(undefined)
  ;(window as unknown as { Capacitor?: unknown }).Capacitor = {
    isNativePlatform: () => true,
    convertFileSrc: (path: string) => `https://books.example.com/_capacitor_content_${path.slice('content:/'.length)}`,
    Plugins: {
      BookOrbitSharedFiles: {
        addListener: vi.fn<() => { remove: () => void }>(() => ({ remove: vi.fn<() => void>() })),
        getPending: vi.fn<() => Promise<{ files?: unknown }>>().mockResolvedValue({ files: PENDING }),
        release,
      },
    },
  }
}

function mountDialog() {
  return mount(NativeSharedFilesDialog, { global: { plugins: [i18n], stubs: { ConfirmDialog: ConfirmDialogStub } } })
}

beforeEach(() => {
  push.mockReset()
  addFiles.mockReset()
  hasPermission.mockReset().mockReturnValue(true)
})

afterEach(() => {
  delete (window as unknown as { Capacitor?: unknown }).Capacitor
  vi.unstubAllGlobals()
})

describe('NativeSharedFilesDialog', () => {
  it('stays closed in a browser', async () => {
    const wrapper = mountDialog()
    await flushPromises()
    expect(wrapper.find('[data-testid="shared-files"]').exists()).toBe(false)
  })

  it('lists shared files and marks the ones it cannot upload', async () => {
    installShell()
    const wrapper = mountDialog()
    await flushPromises()
    const rows = wrapper.findAll('[data-testid="shared-files"] li')
    expect(rows.map((row) => row.text())).toEqual([
      expect.stringContaining('Dune.epub'),
      expect.stringContaining('bookorbitpp.native.sharedFiles.unsupported'),
      expect.stringContaining('bookorbitpp.native.sharedFiles.tooLarge'),
    ])
  })

  it('uploads the supported files to the Library Dock and opens it', async () => {
    installShell()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(new Blob(['epub'])) }))
    const wrapper = mountDialog()
    await flushPromises()

    await wrapper.get('[data-testid="confirm"]').trigger('click')
    await flushPromises()

    expect(addFiles).toHaveBeenCalledOnce()
    const [files, target] = addFiles.mock.calls[0] as [File[], unknown]
    expect(files.map((file) => file.name)).toEqual(['Dune.epub'])
    expect(target).toBeNull()
    expect(release).toHaveBeenCalledWith({ ids: ['f1', 'f2', 'f3'] })
    expect(push).toHaveBeenCalledWith({ name: 'book-dock' })
    expect(wrapper.find('[data-testid="shared-files"]').exists()).toBe(false)
  })

  it('does not offer the upload without Library Dock access', async () => {
    hasPermission.mockReturnValue(false)
    installShell()
    const wrapper = mountDialog()
    await flushPromises()
    expect(wrapper.find('[data-testid="shared-files-no-permission"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="confirm"]').attributes('disabled')).toBeDefined()
  })

  it('discards the files on cancel', async () => {
    installShell()
    const wrapper = mountDialog()
    await flushPromises()
    await wrapper.get('[data-testid="cancel"]').trigger('click')
    await flushPromises()
    expect(release).toHaveBeenCalledWith({ ids: ['f1', 'f2', 'f3'] })
    expect(addFiles).not.toHaveBeenCalled()
  })
})
