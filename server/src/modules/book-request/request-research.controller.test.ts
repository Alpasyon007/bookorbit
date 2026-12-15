import { type CanActivate, type ExecutionContext, ValidationPipe } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { Permission } from '@bookorbit/types';

import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { RequestResearchService } from './fulfillment/request-research.service';
import { RequestResearchController } from './request-research.controller';

const user = { id: 42 };

/** Stands in for the global auth guard, which is what puts the caller on the request. */
class SignedIn implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    context.switchToHttp().getRequest<{ user: unknown }>().user = user;
    return true;
  }
}

describe('RequestResearchController over Fastify HTTP', () => {
  const research = { getOptions: vi.fn(), search: vi.fn(), searchMany: vi.fn() };
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [RequestResearchController],
      providers: [{ provide: RequestResearchService, useValue: research }],
    }).compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter({ logger: false }));
    app.useGlobalGuards(new SignedIn());
    // The same three switches `main.ts` sets, since they decide what a body may carry.
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => app.close());

  beforeEach(() => {
    vi.resetAllMocks();
    research.getOptions.mockResolvedValue({ autoGrabMinScore: 80, lowestMinScore: 50, profileActive: { ebook: true, audiobook: false } });
    research.search.mockResolvedValue({ id: 7, status: 'searching' });
    research.searchMany.mockResolvedValue({ updated: [], failed: [] });
  });

  it('sits behind book request access as a whole', () => {
    expect(Reflect.getMetadata(PERMISSION_KEY, RequestResearchController)).toBe(Permission.BookRequestAccess);
  });

  it('serves the options the form needs', async () => {
    const response = await app.inject({ method: 'GET', url: '/book-request-research/options' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ autoGrabMinScore: 80, lowestMinScore: 50, profileActive: { ebook: true, audiobook: false } });
  });

  it('searches again for one request and answers 200 with it', async () => {
    const response = await app.inject({ method: 'POST', url: '/book-request-research/7/search', payload: { minScore: 60, ignoreProfile: true } });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ id: 7, status: 'searching' });
    expect(research.search).toHaveBeenCalledWith(7, { minScore: 60, ignoreProfile: true }, user);
  });

  it('accepts an empty body for one request', async () => {
    const response = await app.inject({ method: 'POST', url: '/book-request-research/7/search', payload: {} });

    expect(response.statusCode).toBe(200);
    expect(research.search).toHaveBeenCalledWith(7, {}, user);
  });

  /** `search` is a path segment here and an action there, and only one of them takes a selection. */
  it('routes a selection to the bulk action rather than to a request called search', async () => {
    const response = await app.inject({ method: 'POST', url: '/book-request-research/search', payload: { ids: [1, 2], minScore: 55 } });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ updated: [], failed: [] });
    expect(research.searchMany).toHaveBeenCalledWith({ ids: [1, 2], minScore: 55 }, user);
    expect(research.search).not.toHaveBeenCalled();
  });

  it.each([
    ['a floor below the lowest allowed', '/book-request-research/7/search', { minScore: 49 }],
    ['a floor above 100', '/book-request-research/7/search', { minScore: 101 }],
    ['a field nobody defined', '/book-request-research/7/search', { autoGrabEnabled: true }],
    ['a request id that is not a number', '/book-request-research/seven/search', {}],
    ['a selection with no ids', '/book-request-research/search', {}],
    ['a selection with a floor out of bounds', '/book-request-research/search', { ids: [1], minScore: 49 }],
  ])('refuses %s with 400 before the service is reached', async (_name, url, payload) => {
    const response = await app.inject({ method: 'POST', url, payload });

    expect(response.statusCode).toBe(400);
    expect(research.search).not.toHaveBeenCalled();
    expect(research.searchMany).not.toHaveBeenCalled();
  });
});
