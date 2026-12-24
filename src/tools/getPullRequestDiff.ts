import type { Client } from 'backlog-js';
import { z } from 'zod';
import type { DescriptionHelper } from '../createDescriptionHelper.js';
import { outputFields } from '../types/outputFields.js';
import { buildToolSchema, type ToolDefinition } from '../types/tool.js';
import { resolveIdOrKey, resolveIdOrName } from '../utils/resolveIdOrKey.js';
import { countTokens } from '../utils/tokenCounter.js';
import { getPullRequestSchema } from './getPullRequest.js';

type DiffPage = {
  files: {
    path: string;
    changeType: string;
    diffType: string;
    patch?: string;
    patchOmitted?: true;
  }[];
  hasMore: boolean;
};

const schema = buildToolSchema((t) => ({
  ...getPullRequestSchema(t),
  number: z
    .int32()
    .positive()
    .describe(t('TOOL_GET_PULL_REQUEST_NUMBER', 'Pull request number')),
  offset: z
    .int()
    .min(0)
    .max(1000)
    .optional()
    .describe(
      t(
        'TOOL_GET_PULL_REQUEST_DIFF_OFFSET',
        'Number of changed files to skip (default 0)'
      )
    ),
  count: z
    .int()
    .min(1)
    .max(20)
    .optional()
    .describe(
      t(
        'TOOL_GET_PULL_REQUEST_DIFF_COUNT',
        'Maximum number of files to return (default 10)'
      )
    ),
  ignoreWhitespace: z
    .boolean()
    .optional()
    .describe(
      t(
        'TOOL_GET_PULL_REQUEST_DIFF_IGNORE_WHITESPACE',
        'Ignore whitespace changes (default false)'
      )
    ),
}));

function segment(value: string | number): string {
  if (!value || value === '.' || value === '..') {
    throw new Error('Invalid project or repository identifier');
  }
  return encodeURIComponent(value);
}

// Keep file boundaries intact when a multi-file page exceeds the MCP token budget.
function fitPage(page: DiffPage, maxTokens: number): DiffPage {
  let tokens = countTokens(JSON.stringify({ files: [], hasMore: true }));
  for (const [index, file] of page.files.entries()) {
    tokens += countTokens(JSON.stringify(file)) + (index ? 1 : 0);
    if (tokens > maxTokens) {
      if (index > 0) {
        return { files: page.files.slice(0, index), hasMore: true };
      }
      const hasMore = page.hasMore || page.files.length > 1;
      if (!file.patch) return { files: [file], hasMore };
      const { path, changeType, diffType } = file;
      return {
        files: [{ path, changeType, diffType, patchOmitted: true }],
        hasMore,
      };
    }
  }
  return page;
}

export const getPullRequestDiffTool = (
  backlog: Client,
  { t }: DescriptionHelper
): ToolDefinition<ReturnType<typeof schema>, DiffPage> => ({
  name: 'get_pull_request_diff',
  title: 'Get Pull Request Diff',
  description: t(
    'TOOL_GET_PULL_REQUEST_DIFF_DESCRIPTION',
    'Returns changed files and unified text patches for a pull request. Check diffType for unavailable patches. patchOmitted means a single file exceeded the response budget. If hasMore is true, advance offset by the number of files returned.'
  ),
  schema: z.object(schema(t)),
  returnsList: false,
  outputFields: outputFields<DiffPage>()(['files', 'hasMore']),
  handler: async (
    {
      projectId,
      projectKey,
      repoId,
      repoName,
      number,
      offset,
      count,
      ignoreWhitespace,
    },
    context
  ) => {
    const project = resolveIdOrKey(
      'project',
      { id: projectId, key: projectKey },
      t
    );
    if (!project.ok) throw project.error;
    const repo = resolveIdOrName(
      'repository',
      { id: repoId, name: repoName },
      t
    );
    if (!repo.ok) throw repo.error;
    const page = await backlog.get<DiffPage>(
      `projects/${segment(project.value)}/git/repositories/${segment(repo.value)}/pullRequests/${number}/diff`,
      { offset, count, ignoreWhitespace }
    );
    return context ? fitPage(page, context.maxTokens) : page;
  },
});
