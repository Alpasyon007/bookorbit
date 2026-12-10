import { BookGenerationModule } from './book-generation.module';
import type { BulkRunHandler } from '../bulk-runs/bulk-run-handler';

describe('story guide batch continuation', () => {
  it('reuses the same job id when an item is replayed after interruption', async () => {
    const handlers: BulkRunHandler[] = [];
    const registry = { register: (handler: BulkRunHandler) => handlers.push(handler) };
    const guides = { queueBatchItem: vi.fn().mockResolvedValue(null) };
    new BookGenerationModule(registry as never, {} as never, guides as never).onModuleInit();
    const handler = handlers.find(({ kind }) => kind === 'book-story-guide')!;
    const context = { run: { id: '12345678-1234-4234-8234-123456789abc', options: {} }, actor: { id: 1 }, state: null } as never;
    await handler.processItem(51, context);
    await handler.processItem(51, context);
    expect(guides.queueBatchItem).toHaveBeenCalledTimes(2);
    expect(guides.queueBatchItem.mock.calls[0]).toEqual(guides.queueBatchItem.mock.calls[1]);
    expect(guides.queueBatchItem.mock.calls[0][1]).toMatch(/^[0-9a-f-]{36}$/);
  });
});
