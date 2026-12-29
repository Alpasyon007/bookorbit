import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { describe, expect, it, vi } from 'vitest';

import { INTERACTIVE_ONLY_KEY } from '../../common/decorators/api-key-policy.decorator';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { BookOrbitPpAppUpdateController } from './app-update-routes.controller';
import { BookOrbitPpPersonalController } from './personal-routes.controller';
import { BookOrbitPpReadingHelpController } from './reading-help-routes.controller';
import { BookOrbitPpScanController } from './scan-routes.controller';
import { BookOrbitPpStoryGuideController } from './story-guide-routes.controller';

const CONTROLLERS = [
  BookOrbitPpAppUpdateController,
  BookOrbitPpPersonalController,
  BookOrbitPpReadingHelpController,
  BookOrbitPpScanController,
  BookOrbitPpStoryGuideController,
];
const user = { id: 7 } as RequestUser;

describe('BookOrbit++ routes', () => {
  it.each(CONTROLLERS)('%o refuses API keys and asks for no app attestation', (controller) => {
    expect(Reflect.getMetadata(INTERACTIVE_ONLY_KEY, controller)).toBe(true);
    expect(Reflect.getMetadata(GUARDS_METADATA, controller)).toBeUndefined();
    for (const name of Object.getOwnPropertyNames(controller.prototype)) {
      const handler = (controller.prototype as Record<string, unknown>)[name];
      if (name !== 'constructor' && typeof handler === 'function') expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();
    }
  });

  it('keeps fixes to a shared guide to people who may build guides', () => {
    const proto = BookOrbitPpStoryGuideController.prototype;
    expect(Reflect.getMetadata(PERMISSION_KEY, proto.listFixes)).toBe('library_generate_story_guide');
    expect(Reflect.getMetadata(PERMISSION_KEY, proto.putFix)).toBe('library_generate_story_guide');
    expect(Reflect.getMetadata(PERMISSION_KEY, proto.read)).toBeUndefined();
  });

  it('hands each call to the caller-scoped service with the signed-in user', async () => {
    const notebook = { entries: vi.fn().mockResolvedValue({ items: [] }) };
    const yearReview = { getYear: vi.fn().mockResolvedValue({ year: 2026 }) };
    const preferences = { getAnnotationColorNamePreferences: vi.fn().mockResolvedValue({ ff0000: 'Quotes' }) };
    const achievements = { acknowledgeCelebration: vi.fn().mockResolvedValue(undefined) };
    const controller = new BookOrbitPpPersonalController(notebook as never, yearReview as never, preferences as never, achievements as never);

    await controller.notebookEntries(user, {} as never);
    await controller.yearInReview(2026, user);
    expect(await controller.annotationColors(user)).toEqual({ settings: { ff0000: 'Quotes' } });
    await controller.acknowledgeCelebration(user, 'claim');
    expect(notebook.entries).toHaveBeenCalledWith(user, {});
    expect(yearReview.getYear).toHaveBeenCalledWith(user, 2026);
    expect(preferences.getAnnotationColorNamePreferences).toHaveBeenCalledWith(7);
    expect(achievements.acknowledgeCelebration).toHaveBeenCalledWith(user, 'claim');
  });

  it('serves the story guide through the same checks as upstream', async () => {
    const guides = { content: vi.fn().mockResolvedValue({ kind: 'missing', reason: 'none' }) };
    const controller = new BookOrbitPpStoryGuideController(guides as never, {} as never, {} as never);
    const reply = { status: vi.fn().mockReturnThis(), header: vi.fn().mockReturnThis(), send: vi.fn() };

    await controller.read(4, { format: '1' } as never, user, reply as never);
    expect(guides.content).toHaveBeenCalledWith(4, [1], user, undefined);
    expect(reply.status).toHaveBeenCalledWith(404);
    expect(reply.send).toHaveBeenCalledWith({ reason: 'none' });
  });
});
