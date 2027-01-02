import { describe, expect, it } from 'vitest';

import { CUSTOM_RELEASE_NOTES } from './catalog';
import { compareCustomReleaseVersions, getCustomReleaseNotes } from './custom-releases';

describe('custom release notes', () => {
  it('shows the 3.13 integration after the last published custom release', () => {
    expect(getCustomReleaseNotes('v3.13.0-custom.1', 'v3.12.0-custom.3').map((release) => release.version)).toEqual(['v3.13.0-custom.1']);
    expect(CUSTOM_RELEASE_NOTES.find((release) => release.version === 'v3.13.0-custom.1')?.date).toBe('2026-12-21');
  });
  it.each([
    ['v3.9.0-custom.1', 'v3.8.0-custom.11', 1],
    ['v3.8.0-custom.2', 'v3.8.0-custom.1', 1],
    ['v3.8.0-custom.10', 'v3.8.0-custom.2', 1],
    ['v3.8.0-custom.1', 'v3.8.0', 1],
    ['v3.8.0-custom.1', 'v3.8.0.1', 0],
    ['v3.8.0-custom.2', 'v3.8.0-custom.2', 0],
    ['v3.8.1', 'v3.8.0-custom.99', 1],
    ['v3.8.0-custom.2', 'v3.9.0', -1],
    ['v3.8.0-custom.0', 'v3.8.0', null],
    ['v3.8.0-custom.01', 'v3.8.0', null],
    ['v3.8.0-custom.1junk', 'v3.8.0', null],
    ['v3.8.0-custom.9007199254740992', 'v3.8.0', null],
    ['v3.8.0-custom.2', 'sha-build', null],
  ])('orders %s against %s as %s', (candidate, baseline, expected) => {
    expect(compareCustomReleaseVersions(candidate, baseline)).toBe(expected);
  });

  it('caps notes at the installed custom version and orders revisions numerically', () => {
    expect(getCustomReleaseNotes('v3.8.0-custom.1').map((release) => release.version)).toEqual(['v3.8.0-custom.1']);
    const fixture = CUSTOM_RELEASE_NOTES[0];
    const catalog = ['v3.8.0-custom.2', 'v3.8.0-custom.11', 'v3.8.0-custom.1', 'v3.8.0-custom.10'].map((version) => ({ ...fixture, version }));
    expect(getCustomReleaseNotes('v3.8.0-custom.10', 'v3.8.0-custom.1', catalog).map((release) => release.version)).toEqual([
      'v3.8.0-custom.10',
      'v3.8.0-custom.2',
    ]);
  });

  it.each(['v3.8.0', 'sha-build', 'Local build', 'v3.8.0-custom.0', 'v3.8.0-custom.01'])('does not attach custom notes to %s', (version) => {
    expect(getCustomReleaseNotes(version)).toEqual([]);
  });

  it('selects the new base revision after custom eleven', () => {
    expect(getCustomReleaseNotes('v3.9.0-custom.1', 'v3.8.0-custom.11').map((release) => release.version)).toEqual(['v3.9.0-custom.1']);
  });

  it('shows only the bulk Story Guide revision after custom one', () => {
    expect(getCustomReleaseNotes('v3.9.0-custom.2', 'v3.9.0-custom.1').map((release) => release.version)).toEqual(['v3.9.0-custom.2']);
  });

  it('shows the new upstream base after the published bulk Story Guide release', () => {
    expect(getCustomReleaseNotes('v3.11.0-custom.1', 'v3.9.0-custom.2').map((release) => release.version)).toEqual(['v3.11.0-custom.1']);
  });

  it('shows the 3.12 integration after the published 3.11 custom release', () => {
    expect(getCustomReleaseNotes('v3.12.0-custom.1', 'v3.11.0-custom.1').map((release) => release.version)).toEqual(['v3.12.0-custom.1']);
  });

  it('shows the Android app server revision after the 3.12 integration', () => {
    expect(getCustomReleaseNotes('v3.12.0-custom.2', 'v3.12.0-custom.1').map((release) => release.version)).toEqual(['v3.12.0-custom.2']);
  });

  it('shows the request search again revision after the Android app server revision', () => {
    expect(getCustomReleaseNotes('v3.12.0-custom.3', 'v3.12.0-custom.2').map((release) => release.version)).toEqual(['v3.12.0-custom.3']);
  });

  it('shows the app routes revision after the 3.13 integration', () => {
    expect(getCustomReleaseNotes('v3.13.0-custom.2', 'v3.13.0-custom.1').map((release) => release.version)).toEqual(['v3.13.0-custom.2']);
  });

  it('shows only the page turning changes when updating from the fourth 3.14 revision', () => {
    expect(getCustomReleaseNotes('v3.14.0-custom.5', 'v3.14.0-custom.4').map((release) => release.version)).toEqual(['v3.14.0-custom.5']);
  });

  it('shows only the app reader when updating from the third 3.14 revision', () => {
    expect(getCustomReleaseNotes('v3.14.0-custom.4', 'v3.14.0-custom.3').map((release) => release.version)).toEqual(['v3.14.0-custom.4']);
  });

  it('shows only the app download when updating from the second 3.14 revision', () => {
    expect(getCustomReleaseNotes('v3.14.0-custom.3', 'v3.14.0-custom.2').map((release) => release.version)).toEqual(['v3.14.0-custom.3']);
  });

  it('shows the 3.14 integration after the last 3.13 revision', () => {
    expect(getCustomReleaseNotes('v3.14.0-custom.2', 'v3.13.0-custom.2').map((release) => release.version)).toEqual(['v3.14.0-custom.2']);
  });

  it('bundles unique, useful notes with source links and no empty highlights', () => {
    expect(new Set(CUSTOM_RELEASE_NOTES.map((release) => release.version)).size).toBe(CUSTOM_RELEASE_NOTES.length);
    for (const release of CUSTOM_RELEASE_NOTES) {
      expect(compareCustomReleaseVersions(release.version, release.version)).toBe(0);
      expect(release.changelogUrl).toBe(`https://github.com/Alpasyon007/bookorbit/tree/${release.version}`);
      expect(release.changelogBody?.trim().length).toBeGreaterThan(40);
      expect(Number.isNaN(Date.parse(release.date ?? ''))).toBe(false);
      expect(release.highlights.length).toBeGreaterThan(0);
      expect(release.highlights.length).toBeLessThanOrEqual(12);
      for (const highlight of release.highlights) {
        expect(highlight.title.trim().length).toBeGreaterThan(0);
        expect(highlight.title.length).toBeLessThanOrEqual(120);
        expect(highlight.body.trim().length).toBeGreaterThan(20);
        expect(highlight.body.length).toBeLessThanOrEqual(400);
      }
    }
  });
});
