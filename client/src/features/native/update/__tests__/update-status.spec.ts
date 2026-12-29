import { describe, expect, it } from 'vitest'
import { appUpdateStatus } from '../update-status'
import { installedApp, packageRelease } from './fixtures'

describe('appUpdateStatus', () => {
  it('offers only a newer package of this app, signed with its key, that this Android can run', () => {
    expect(appUpdateStatus(installedApp(), packageRelease())).toBe('available')
  })

  it.each([
    ['the server has no package', null, 'notOffered'],
    ['both are the same version', { versionCode: 3140001 }, 'current'],
    ['the server is older than the app', { versionCode: 3130002, versionName: '3.13.0-custom.2' }, 'appNewer'],
    ['the package is another app', { packageName: 'app.example.other' }, 'otherApp'],
    ['the package has another key', { signerSha256: 'f'.repeat(64) }, 'otherKey'],
    ['the package needs a newer Android', { minSdk: 36 }, 'androidTooOld'],
  ])('says so when %s', (_case, change, status) => {
    expect(appUpdateStatus(installedApp(), change && packageRelease(change))).toBe(status)
  })

  it('does not mention the key of a package it would not install anyway', () => {
    expect(appUpdateStatus(installedApp(), packageRelease({ versionCode: 3140001, signerSha256: 'f'.repeat(64) }))).toBe('current')
  })
})
