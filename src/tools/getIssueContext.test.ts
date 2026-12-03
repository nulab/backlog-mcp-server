import { getIssue, getIssueComments, getRelatedIssues } from 'backlog-js';
import type { Entity } from 'backlog-js';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { runWithAccessToken } from '../auth/backlogAuthContext.js';
import { backlogErrorHandler } from '../backlog/backlogErrorHandler.js';
import { createDescriptionHelper } from '../createDescriptionHelper.js';
import { composeToolHandler } from '../handlers/builders/composeToolHandler.js';
import {
  createBacklogClientRegistry,
  resolveBacklogDomain,
} from '../utils/backlogClientRegistry.js';
import { getIssueContextTool } from './getIssueContext.js';

vi.mock('backlog-js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('backlog-js')>()),
  getIssue: vi.fn(),
  getIssueComments: vi.fn(),
  getRelatedIssues: vi.fn(),
}));

const registry = createBacklogClientRegistry({
  env: {
    BACKLOG_ORG_FIRST_DOMAIN: 'first.backlog.com',
    BACKLOG_ORG_FIRST_API_KEY: 'fake',
    BACKLOG_ORG_SECOND_DOMAIN: 'second.backlog.com',
    BACKLOG_ORG_SECOND_API_KEY: 'fake',
    BACKLOG_DEFAULT_ORG: 'FIRST',
  },
});
const backlog = registry.createScopedClient();
const tool = getIssueContextTool(backlog, createDescriptionHelper(), () =>
  resolveBacklogDomain(registry)
);

const primary = {
  issueKey: 'PROJ-123',
  summary: 'Update the docs',
  description: 'Check with the reviewers',
  status: { name: 'In progress', color: 'blue' },
  assignee: { name: 'Tess', mailAddress: 'unneeded@example.test' },
  customFields: [{ value: 'unneeded' }],
} as unknown as Entity.Issue.Issue;

describe('get_issue_context', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getIssue).mockResolvedValue(primary);
    vi.mocked(getIssueComments).mockResolvedValue([]);
    vi.mocked(getRelatedIssues).mockResolvedValue([]);
  });

  it('bounds both lists and preserves audit-only comments with source links', async () => {
    vi.mocked(getIssueComments).mockResolvedValue(
      Array.from({ length: 6 }, (_, i) => ({
        id: 12 - i,
        created: '2026-01-02T00:00:00Z',
        content: null,
        changeLog: [
          {
            field: 'status',
            originalValue: 'Open',
            newValue: 'In progress',
            attributeInfo: {},
          },
        ],
      })) as unknown as Entity.Issue.Comment[]
    );
    vi.mocked(getRelatedIssues).mockResolvedValue(
      Array.from({ length: 11 }, (_, i) => ({
        ...primary,
        issueKey: 'OTHER-' + (i + 1),
        type: 'RELATES',
      }))
    );

    const result = await tool.handler({ issueKey: 'PROJ-123' });
    expect(getIssueComments).toHaveBeenCalledWith(backlog, 'PROJ-123', {
      count: 6,
      order: 'desc',
    });
    expect(getRelatedIssues).toHaveBeenCalledWith(backlog, 'PROJ-123');
    expect(result).toMatchObject({
      issue: {
        issueKey: 'PROJ-123',
        description: 'Check with the reviewers',
        url: 'https://first.backlog.com/view/PROJ-123',
      },
      recentComments: {
        hasMore: true,
        items: expect.arrayContaining([
          expect.objectContaining({
            changeLog: [
              {
                field: 'status',
                originalValue: 'Open',
                newValue: 'In progress',
              },
            ],
            url: 'https://first.backlog.com/view/PROJ-123#comment-12',
          }),
        ]),
      },
      relatedIssues: {
        hasMore: true,
        items: expect.arrayContaining([
          expect.objectContaining({
            type: 'RELATES',
            url: 'https://first.backlog.com/view/OTHER-1',
          }),
        ]),
      },
    });
    if (Array.isArray(result)) throw new Error('Expected one context');
    expect(result.recentComments).toHaveProperty('items.length', 5);
    expect(result.relatedIssues).toHaveProperty('items.length', 10);
    expect(result.issue.assignee).toEqual({ name: 'Tess' });
    expect(result.issue).not.toHaveProperty('customFields');
  });

  it('distinguishes an unavailable enrichment from an empty list', async () => {
    vi.mocked(getIssueComments).mockRejectedValue(new Error('timed out'));
    expect(await tool.handler({ issueKey: 'PROJ-123' })).toMatchObject({
      recentComments: { unavailable: true },
      relatedIssues: { items: [], hasMore: false },
    });
  });

  it('uses the organization from the tool call for issue and comment links', async () => {
    vi.mocked(getIssueComments).mockResolvedValue([
      { id: 12, content: 'Review pending' } as Entity.Issue.Comment,
    ]);
    const { handler } = composeToolHandler(tool, {
      useFields: false,
      maxTokens: 10000,
      useOrganization: true,
    });
    const result = await handler(
      { issueKey: 'PROJ-123', organization: 'SECOND' },
      {} as never
    );
    expect(result.content[0]).toMatchObject({
      text: expect.stringContaining(
        'https://second.backlog.com/view/PROJ-123#comment-12'
      ),
    });
  });

  it('routes enrichment auth failures through the OAuth error handler', async () => {
    vi.mocked(getRelatedIssues).mockRejectedValue({
      _name: 'BacklogAuthError',
      _status: 401,
      _url: 'https://first.backlog.com',
    });
    const onAuthError = vi.fn();
    const { handler } = composeToolHandler(tool, {
      useFields: false,
      maxTokens: 10000,
      errorHandler: backlogErrorHandler,
    });

    const result = await runWithAccessToken(
      'fake',
      () => handler({ issueKey: 'PROJ-123' }, {} as never),
      onAuthError
    );
    expect(result).toMatchObject({
      isError: true,
      content: [{ text: expect.stringContaining('Re-authenticate') }],
    });
    expect(onAuthError).toHaveBeenCalledOnce();
  });

  it('propagates an unstructured HTTP 401 to the caller', async () => {
    const unauthorized = {
      _name: 'UnexpectedError',
      _status: 401,
      _url: 'https://first.backlog.com',
    };
    vi.mocked(getIssueComments).mockRejectedValue(unauthorized);
    await expect(tool.handler({ issueKey: 'PROJ-123' })).rejects.toBe(
      unauthorized
    );
  });

  it('does not fetch comments or relations if the issue lookup fails', async () => {
    vi.mocked(getIssue).mockRejectedValue(new Error('not found'));
    await expect(tool.handler({ issueKey: 'PROJ-123' })).rejects.toThrow(
      'not found'
    );
    expect(getIssueComments).not.toHaveBeenCalled();
    expect(getRelatedIssues).not.toHaveBeenCalled();
  });
});
