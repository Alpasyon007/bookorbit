import { i18n } from '@/i18n'
import { compileIcuCatalog } from '@/i18n/icu'
import { bookorbitpp } from '@/locales/en.json'
const fragment = { bookorbitpp }

/** The integrator merges this fragment into `en.json`; specs merge it themselves so assertions read real copy. */
export function installNotebookMessages(): void {
  i18n.global.locale.value = 'en'
  i18n.global.mergeLocaleMessage('en', compileIcuCatalog(fragment, 'en') as never)
}
