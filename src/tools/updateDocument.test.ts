import { createClient } from 'backlog-js';
import { describe, expect, it, vi } from 'vite-plus/test';
import { createDescriptionHelper } from '../createDescriptionHelper.js';
import {
  updateDocumentContentTool,
  updateDocumentTool,
} from './updateDocument.js';

const summary = { id: 'document-id', title: 'Notes' };
const body = { plain: 'Existing body', json: { type: 'doc' } };
const helper = createDescriptionHelper();

function mockClient(response: object) {
  const fetch = vi.fn(async () => Response.json(response));
  return {
    client: createClient({ host: 'example.backlog.com', fetch }),
    fetch,
  };
}

describe('document update tools', () => {
  it('clears an explicitly empty metadata field and returns a summary', async () => {
    const { client, fetch } = mockClient({ ...summary, ...body, emoji: null });
    const tool = updateDocumentTool(client, helper);

    await expect(
      tool.handler(tool.schema.parse({ documentId: summary.id, emoji: '' }))
    ).resolves.toEqual({
      ...summary,
      emoji: null,
    });
    expect(fetch).toHaveBeenCalledWith(
      'https://example.backlog.com/api/v2/documents/document-id',
      expect.objectContaining({
        method: 'PATCH',
        body: 'emoji=',
      })
    );
  });

  it('rejects a metadata call without a title or emoji before sending', async () => {
    const { client, fetch } = mockClient(summary);

    await expect(
      updateDocumentTool(client, helper).handler({ documentId: summary.id })
    ).rejects.toThrow('Specify title or emoji.');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('preserves the content outcome without returning the large body', async () => {
    const outcome = { code: 'NO_CHANGE', markdownIsFallback: true };
    const { client, fetch } = mockClient({ ...summary, ...body, ...outcome });
    const tool = updateDocumentContentTool(client, helper);

    expect(tool.schema.safeParse({ documentId: summary.id }).success).toBe(
      false
    );
    await expect(
      tool.handler(tool.schema.parse({ documentId: summary.id, content: '' }))
    ).resolves.toEqual({ ...summary, ...outcome });
    expect(fetch).toHaveBeenCalledWith(
      'https://example.backlog.com/api/v2/documents/document-id/content',
      expect.objectContaining({
        method: 'PATCH',
        body: 'content=',
      })
    );
  });
});
