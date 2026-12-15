import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { BulkRequestResearchDto, RequestResearchDto } from './request-research.dto';

/** Validated the way the global pipe does it: unknown fields are an error, not something dropped. */
async function invalidProperties<T extends object>(type: new () => T, body: Record<string, unknown>): Promise<string[]> {
  const errors = await validate(plainToInstance(type, body), { whitelist: true, forbidNonWhitelisted: true });
  return errors.map((error) => error.property);
}

describe('RequestResearchDto', () => {
  it('accepts an empty body, which means the instance floor and the profile as stored', async () => {
    await expect(invalidProperties(RequestResearchDto, {})).resolves.toEqual([]);
  });

  it.each([50, 80, 100])('accepts a floor of %i', async (minScore) => {
    await expect(invalidProperties(RequestResearchDto, { minScore, ignoreProfile: true })).resolves.toEqual([]);
  });

  it.each([49, 101, 60.5, '60'])('refuses a floor of %s', async (minScore) => {
    await expect(invalidProperties(RequestResearchDto, { minScore })).resolves.toEqual(['minScore']);
  });

  it('takes a boolean for ignoreProfile and nothing else', async () => {
    await expect(invalidProperties(RequestResearchDto, { ignoreProfile: 'yes' })).resolves.toEqual(['ignoreProfile']);
  });

  it('refuses a field it does not know', async () => {
    await expect(invalidProperties(RequestResearchDto, { autoGrabEnabled: true })).resolves.toEqual(['autoGrabEnabled']);
  });
});

describe('BulkRequestResearchDto', () => {
  /** The id column is a 32-bit serial, and a value past it is an error from the database rather than a missing row. */
  it('refuses an id no request can have', async () => {
    await expect(invalidProperties(BulkRequestResearchDto, { ids: [1, 2147483648] })).resolves.toEqual(['ids']);
    await expect(invalidProperties(BulkRequestResearchDto, { ids: [2147483647] })).resolves.toEqual([]);
  });

  it('accepts a selection with the same overrides one request takes', async () => {
    await expect(invalidProperties(BulkRequestResearchDto, { ids: [1, 2], minScore: 50, ignoreProfile: false })).resolves.toEqual([]);
  });

  it.each([{}, { ids: [] }, { ids: [0] }, { ids: ['1'] }, { ids: Array.from({ length: 101 }, (_, index) => index + 1) }])(
    'refuses a selection of %j',
    async (body) => {
      await expect(invalidProperties(BulkRequestResearchDto, body)).resolves.toEqual(['ids']);
    },
  );

  it('holds the floor to the same bounds', async () => {
    await expect(invalidProperties(BulkRequestResearchDto, { ids: [1], minScore: 49 })).resolves.toEqual(['minScore']);
  });
});
