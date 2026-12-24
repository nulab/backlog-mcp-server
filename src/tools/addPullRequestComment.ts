import { z } from 'zod';
import type { Entity } from 'backlog-js';
import { postPullRequestComments } from 'backlog-js';
import type { Client } from 'backlog-js';
import { buildToolSchema, ToolDefinition } from '../types/tool.js';
import { outputFields } from '../types/outputFields.js';
import { DescriptionHelper } from '../createDescriptionHelper.js';
import { resolveIdOrKey, resolveIdOrName } from '../utils/resolveIdOrKey.js';

const addPullRequestCommentSchema = buildToolSchema((t) => ({
  projectId: z
    .number()
    .optional()
    .describe(
      t(
        'TOOL_ADD_PULL_REQUEST_COMMENT_PROJECT_ID',
        'The numeric ID of the project (e.g., 12345)'
      )
    ),
  projectKey: z
    .string()
    .optional()
    .describe(
      t(
        'TOOL_ADD_PULL_REQUEST_COMMENT_PROJECT_KEY',
        "The key of the project (e.g., 'PROJECT')"
      )
    ),
  repoId: z
    .number()
    .optional()
    .describe(t('TOOL_ADD_PULL_REQUEST_REPO_ID', 'Repository ID')),
  repoName: z
    .string()
    .optional()
    .describe(t('TOOL_ADD_PULL_REQUEST_REPO_NAME', 'Repository name')),
  number: z
    .number()
    .describe(t('TOOL_ADD_PULL_REQUEST_COMMENT_NUMBER', 'Pull request number')),
  content: z
    .string()
    .describe(t('TOOL_ADD_PULL_REQUEST_COMMENT_CONTENT', 'Comment content')),
  notifiedUserId: z
    .array(z.number())
    .optional()
    .describe(
      t('TOOL_ADD_PULL_REQUEST_COMMENT_NOTIFIED_USER_ID', 'User IDs to notify')
    ),
}));

export const addPullRequestCommentTool = (
  backlog: Client,
  { t }: DescriptionHelper
): ToolDefinition<
  ReturnType<typeof addPullRequestCommentSchema>,
  Entity.PullRequest.Comment
> => {
  return {
    name: 'add_pull_request_comment',
    title: 'Add Pull Request Comment',
    description: t(
      'TOOL_ADD_PULL_REQUEST_COMMENT_DESCRIPTION',
      'Adds a comment to a pull request'
    ),
    schema: z.object(addPullRequestCommentSchema(t)),
    returnsList: false,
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
    importantFields: ['id', 'content', 'createdUser'],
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
      const repoRes = resolveIdOrName(
        'repository',
        { id: repoId, name: repoName },
        t
      );
      if (!repoRes.ok) {
        throw repoRes.error;
      }
      return postPullRequestComments(
        backlog,
        result.value,
        String(repoRes.value),
        number,
        params
      );
    },
  };
};
