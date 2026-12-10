import { StoryGuidesBulkController } from './story-guides-bulk.controller';

describe('StoryGuidesBulkController', () => {
  it('queues the whole resolved selection through the native handler', async () => {
    const ids = Array.from({ length: 51 }, (_, index) => index + 1);
    const books = { resolveSelectionToIds: vi.fn().mockResolvedValue(ids) };
    const runs = { startAndStream: vi.fn().mockResolvedValue(undefined) };
    const controller = new StoryGuidesBulkController(books as never, runs as never);
    const dto = { query: { libraryId: 1 } };
    const actor = { id: 1 };
    const reply = {};
    await controller.build(dto, actor as never, reply as never);
    expect(books.resolveSelectionToIds).toHaveBeenCalledWith(dto, actor);
    expect(runs.startAndStream).toHaveBeenCalledWith(reply, expect.objectContaining({ kind: 'book-story-guide', subjectIds: ids, actor }));
  });
});
