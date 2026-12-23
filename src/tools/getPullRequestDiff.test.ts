import { createClient } from 'backlog-js';
import { describe, expect, it, vi } from 'vite-plus/test';
import { createDescriptionHelper } from '../createDescriptionHelper.js';
import { getPullRequestDiffTool } from './getPullRequestDiff.js';
import { allTools } from './tools.js';

const input = { projectKey: 'TEST', repoName: 'app', number: 42 };
const file = {
  path: 'app.ts',
  changeType: 'MODIFY',
  diffType: 'text',
  patch: '@@ -1 +1 @@\n-old\n+new',
};
const binary = { path: 'logo.png', changeType: 'ADD', diffType: 'binary' };

function setup(page: object = { files: [], hasMore: false }) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(page));
  const client = createClient({ host: 'example.backlog.com', fetch });
  const helper = createDescriptionHelper();
  return {
    fetch,
    client,
    helper,
    tool: getPullRequestDiffTool(client, helper),
  };
}

describe('get_pull_request_diff', () => {
  it('is registered in the git toolset', () => {
    const { client, helper } = setup();
    const git = allTools(client, helper).toolsets.find(
      (group) => group.name === 'git'
    );
    expect(
      git?.tools.some((tool) => tool.name === 'get_pull_request_diff')
    ).toBe(true);
  });

  it('gets one page with encoded path segments and preserves patches and metadata', async () => {
    const page = { files: [file, binary], hasMore: true };
    const { tool, fetch } = setup(page);
    await expect(
      tool.handler({
        ...input,
        repoName: 'app #1',
        offset: 0,
        count: 20,
        ignoreWhitespace: false,
      })
    ).resolves.toEqual(page);
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      'https://example.backlog.com/api/v2/projects/TEST/git/repositories/app%20%231/pullRequests/42/diff?offset=0&count=20&ignoreWhitespace=false',
      expect.objectContaining({ method: 'GET' })
    );
  });

  it('accepts numeric IDs and leaves paging defaults to Backlog', async () => {
    const { tool, fetch } = setup();
    await expect(
      tool.handler({ projectId: 12, repoId: 34, number: 56 })
    ).resolves.toEqual({ files: [], hasMore: false });
    expect(fetch.mock.calls[0][0]).toBe(
      'https://example.backlog.com/api/v2/projects/12/git/repositories/34/pullRequests/56/diff'
    );
  });

  it.each([
    { projectKey: undefined },
    { repoName: undefined },
    { projectKey: '..' },
    { repoName: '.' },
  ])(
    'rejects invalid identifiers %o before calling Backlog',
    async (invalid) => {
      const { tool, fetch } = setup();
      await expect(tool.handler({ ...input, ...invalid })).rejects.toThrow();
      expect(fetch).not.toHaveBeenCalled();
    }
  );

  it.each([
    { offset: -1 },
    { offset: 1001 },
    { count: 0 },
    { count: 21 },
    { count: 1.5 },
    { number: 0 },
    { ignoreWhitespace: 'false' },
  ])('rejects invalid parameters %o', (invalid) => {
    expect(
      setup().tool.schema.safeParse({ ...input, ...invalid }).success
    ).toBe(false);
  });

  it('keeps whole files and signals another page when the token budget is reached', async () => {
    const { tool } = setup({ files: [binary, file], hasMore: false });
    await expect(tool.handler(input, { maxTokens: 55 })).resolves.toEqual({
      files: [binary],
      hasMore: true,
    });
  });

  it('preserves API pagination and forwards whitespace filtering', async () => {
    const page = { files: [file], hasMore: true };
    const { tool, fetch } = setup(page);
    await expect(
      tool.handler(
        { ...input, offset: 10, ignoreWhitespace: true },
        { maxTokens: 500 }
      )
    ).resolves.toEqual(page);
    expect(fetch.mock.calls[0][0]).toContain(
      '?offset=10&ignoreWhitespace=true'
    );
  });

  it('propagates request failures instead of returning an empty diff', async () => {
    const { tool, fetch } = setup();
    fetch.mockRejectedValueOnce(new Error('Unavailable'));
    await expect(tool.handler(input)).rejects.toThrow('Unavailable');
  });

  it('marks an oversized patch without inventing a next page', async () => {
    const { tool } = setup({
      files: [{ ...file, patch: '+line\n'.repeat(500) }],
      hasMore: false,
    });
    await expect(tool.handler(input, { maxTokens: 100 })).resolves.toEqual({
      files: [
        {
          path: file.path,
          diffType: file.diffType,
          changeType: file.changeType,
          patchOmitted: true,
        },
      ],
      hasMore: false,
    });
  });
});
