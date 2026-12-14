import { describe, expect, it } from 'vitest'
import { sectionIndexFromCfi } from './cfi-section'

describe('sectionIndexFromCfi', () => {
  it('reads the spine step of an EPUB CFI', () => {
    expect(sectionIndexFromCfi('epubcfi(/6/14!/4/2/1:0)')).toBe(6)
    expect(sectionIndexFromCfi('epubcfi(/6/2!/4)')).toBe(0)
  })

  it('gives up on anything else', () => {
    expect(sectionIndexFromCfi(null)).toBeNull()
    expect(sectionIndexFromCfi('page:12')).toBeNull()
    expect(sectionIndexFromCfi('epubcfi(/6/3!/4)')).toBeNull()
  })
})
