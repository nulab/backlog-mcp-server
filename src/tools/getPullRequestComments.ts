import { z } from 'zod';
import type { Entity } from 'backlog-js';
import { getPullRequestComments } from 'backlog-js';
import type { Client } from 'backlog-js';
import { buildToolSchema, ToolDefinition } from '../types/tool.js';
import { outputFields } from '../types/outputFields.js';
import { DescriptionHelper } from '../createDescriptionHelper.js';
import { resolveIdOrKey, resolveIdOrName } from '../utils/resolveIdOrKey.js';

const getPullRequestCommentsSchema = buildToolSchema((t) => ({
  projectId: z
    .number()
    .optional()
    .describe(
      t(
        'TOOL_GET_PROJECT_PROJECT_ID',
        'The numeric ID of the project (e.g., 12345)'
      )
    ),
  projectKey: z
    .string()
    .optional()
    .describe(
      t(
        'TOOL_GET_PROJECT_PROJECT_KEY',
        "The key of the project (e.g., 'PROJECT')"
      )
    ),
  repoId: z
    .number()
    .optional()
    .describe(
      t('TOOL_GET_PULL_REQUEST_COMMENTS_REPO_ID_OR_NAME', 'Repository ID')
    ),
  repoName: z
    .string()
    .optional()
    .describe(
      t('TOOL_GET_PULL_REQUEST_COMMENTS_REPO_ID_OR_NAME', 'Repository name')
    ),
  number: z
    .number()
    .describe(
      t('TOOL_GET_PULL_REQUEST_COMMENTS_NUMBER', 'Pull request number')
    ),
  minId: z
    .number()
    .optional()
    .describe(t('TOOL_GET_PULL_REQUEST_COMMENTS_MIN_ID', 'Minimum comment ID')),
  maxId: z
    .number()
    .optional()
    .describe(t('TOOL_GET_PULL_REQUEST_COMMENTS_MAX_ID', 'Maximum comment ID')),
  count: z
    .number()
    .optional()
    .describe(
      t(
        'TOOL_GET_PULL_REQUEST_COMMENTS_COUNT',
        'Number of comments to retrieve'
      )
    ),
  order: z
    .enum(['asc', 'desc'])
    .optional()
    .describe(t('TOOL_GET_PULL_REQUEST_COMMENTS_ORDER', 'Sort order')),
}));

export const getPullRequestCommentsTool = (
  backlog: Client,
  { t }: DescriptionHelper
): ToolDefinition<
  ReturnType<typeof getPullRequestCommentsSchema>,
  Entity.PullRequest.Comment
> => {
  return {
    name: 'get_pull_request_comments',
    title: 'Get Pull Request Comments',
    description: t(
      'TOOL_GET_PULL_REQUEST_COMMENTS_DESCRIPTION',
      'Returns list of comments for a pull request'
    ),
    schema: z.object(getPullRequestCommentsSchema(t)),
    returnsList: true,
    outputFields: outputFields<Entity.PullRequest.Comment>()([
      'id',
      'content',
      'changeLog',
      'createdUser',
      'created',
      'updated',
      'stars',
      'notifications',
    ]),
    handler: async ({
      projectId,
      projectKey,
      repoId,
      repoName,
      number,
      ...params
    }) => {
      const result = resolveIdOrKey(
        'project',
        { id: projectId, key: projectKey },
        t
      );
      if (!result.ok) {
        throw result.error;
      }
      const repoResult = resolveIdOrName(
        'repository',
        { id: repoId, name: repoName },
        t
      );
      if (!repoResult.ok) {
        throw repoResult.error;
      }
      return getPullRequestComments(
        backlog,
        result.value,
        String(repoResult.value),
        number,
        params
      );
    },
  };
};
