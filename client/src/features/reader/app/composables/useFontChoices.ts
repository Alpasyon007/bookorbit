import { computed, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { isCustomFontCssFamily, type FontNamedInstance, type FontVariant } from '@bookorbit/types'
import type { ReaderState } from '@/features/reader/epub/composables/useReaderState'
import type { FontFamily, useCustomFonts } from '@/features/reader/epub/composables/useCustomFonts'
import { BUILTIN_READER_FONT_OPTIONS } from '@/features/reader/shared/constants/font-options'
import { formatFontFamilyLabel } from '@/features/reader/shared/lib/font-display'
import { builtInVariants, closestVariant, familyVariants, fontVariantLabel, isSameVariant } from '@/features/reader/shared/lib/font-variants'

export interface FontChoice {
  key: string
  label: string
  /** CSS font-family the choice draws its own name in. */
  preview: string | undefined
  selected: boolean
  update: Partial<ReaderState>
}

export interface FontStyleChoice {
  key: string
  label: string
  variant: FontVariant
  selected: boolean
}

function quoted(cssFamily: string): string {
  return `'${cssFamily}', sans-serif`
}

/** Every typeface the reader can pick, built-in, server and personal alike, as one list of choices. */
export function useFontChoices(state: () => ReaderState, customFonts: () => ReturnType<typeof useCustomFonts> | undefined) {
  const { t } = useI18n()

  const currentVariant = computed<FontVariant>(() => ({ weight: state().fontWeight, style: state().fontStyle }))

  // A family without the current style would leave no style selected, so its nearest one takes over.
  function withVariant(variants: FontVariant[]): Partial<ReaderState> {
    if (variants.some((variant) => isSameVariant(variant, currentVariant.value))) return {}
    const nearest = closestVariant(variants, currentVariant.value)
    return nearest ? { fontWeight: nearest.weight, fontStyle: nearest.style } : {}
  }

  const families = computed<FontFamily[]>(() => {
    const fonts = customFonts()
    return fonts ? [...fonts.visibleServerFamilies.value, ...fonts.families.value] : []
  })

  const fonts = computed<FontChoice[]>(() => [
    ...BUILTIN_READER_FONT_OPTIONS.map((font) => ({
      key: `built-in:${font.value ?? 'book'}`,
      label: t(font.labelKey),
      preview: font.value ?? undefined,
      selected: state().fontFamily === font.value,
      update: { fontFamily: font.value, ...withVariant(builtInVariants()) },
    })),
    ...families.value.map((family) => ({
      key: `${family.scope}:${family.cssFamilyName}`,
      label: formatFontFamilyLabel(family.name),
      preview: quoted(family.cssFamilyName),
      selected: customFonts()?.isFontFamilySelected(family.name, state().fontFamily, family.scope) === true,
      update: {
        fontFamily: customFonts()?.getCssFamilyForDisplay(family.name, family.scope) ?? family.cssFamilyName,
        ...withVariant(familyVariants(family.variants)),
      },
    })),
  ])

  const stylePreview = computed(() => {
    const selected = state().fontFamily
    if (!selected) return undefined
    return isCustomFontCssFamily(selected) ? quoted(selected) : selected
  })

  const availableVariants = computed<FontNamedInstance[]>(() => {
    const family = families.value.find((candidate) => candidate.cssFamilyName === state().fontFamily)
    return family ? familyVariants(family.variants) : builtInVariants()
  })

  /** Empty when the family has a single style, which is no choice at all. */
  const styles = computed<FontStyleChoice[]>(() => {
    if (availableVariants.value.length < 2) return []
    return availableVariants.value.map((variant) => ({
      key: `${variant.weight}:${variant.style}`,
      label: fontVariantLabel(variant, t),
      variant,
      selected: isSameVariant(variant, currentVariant.value),
    }))
  })

  let previewStyles: HTMLStyleElement | null = null

  function removePreviewStyles() {
    previewStyles?.remove()
    previewStyles = null
  }

  // Lets each custom font draw its own name, which is the point of showing it.
  watch(
    () => [customFonts()?.fonts.value, customFonts()?.serverFonts.value],
    () => {
      removePreviewStyles()
      const css = customFonts()?.generateFontFaceCSS()
      if (!css) return
      previewStyles = document.createElement('style')
      previewStyles.setAttribute('data-reader-font-preview', '')
      previewStyles.textContent = css
      document.head.appendChild(previewStyles)
    },
    { immediate: true },
  )
  onUnmounted(removePreviewStyles)

  return { fonts, styles, stylePreview }
}
