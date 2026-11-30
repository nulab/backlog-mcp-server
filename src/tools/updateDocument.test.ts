import { createClient } from 'backlog-js';
import { describe, expect, it, vi } from 'vite-plus/test';
import { createDescriptionHelper } from '../createDescriptionHelper.js';
import {
  updateDocumentContentTool,
  updateDocumentTool,
} from './updateDocument.js';

const summary = {
  id: 'document-id',
  projectId: 10,
  title: 'Notes',
  emoji: null,
  updated: '2026-10-23T00:00:00Z',
};
const longBody = 'A document paragraph.\n\n'.repeat(10_000);
const fullDocument = {
  ...summary,
  plain: longBody,
  json: { type: 'doc', content: [{ type: 'text', text: longBody }] },
  statusId: 1,
  created: '2026-10-01T00:00:00Z',
  createdUserId: 1,
  updatedUserId: 2,
  tags: [{ id: 3, name: 'notes' }],
};
const helper = createDescriptionHelper();

function mockClient(response: object) {
  const fetch = vi.fn(async () => Response.json(response));
  return {
    client: createClient({ host: 'example.backlog.com', fetch }),
    fetch,
  };
}

describe('document update tools', () => {
  it('clears an emoji with one PATCH and returns only the document summary', async () => {
    const { client, fetch } = mockClient(fullDocument);
    const tool = updateDocumentTool(client, helper);

    await expect(
      tool.handler(tool.schema.parse({ documentId: summary.id, emoji: '' }))
    ).resolves.toStrictEqual(summary);
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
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

  it.each([
    { flags: {}, expected: {} },
    {
      flags: { code: null, markdownIsFallback: false },
      expected: { markdownIsFallback: false },
    },
    {
      flags: { code: 'NO_CHANGE', markdownIsFallback: true },
      expected: { code: 'NO_CHANGE', markdownIsFallback: true },
    },
  ])(
    'returns only the summary and supplied outcome from a single content PATCH ($flags)',
    async ({ flags, expected }) => {
      const { client, fetch } = mockClient({ ...fullDocument, ...flags });
      const tool = updateDocumentContentTool(client, helper);

      await expect(
        tool.handler(tool.schema.parse({ documentId: summary.id, content: '' }))
      ).resolves.toStrictEqual({ ...summary, ...expected });
      expect(fetch).toHaveBeenCalledExactlyOnceWith(
        'https://example.backlog.com/api/v2/documents/document-id/content',
        expect.objectContaining({
          method: 'PATCH',
          body: 'content=',
        })
      );
    }
  );

  it('requires the replacement body in the content schema', () => {
    const { client } = mockClient(fullDocument);
    const tool = updateDocumentContentTool(client, helper);
    expect(tool.schema.safeParse({ documentId: summary.id }).success).toBe(
      false
    );
  });
});
