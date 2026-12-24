import { getIssue, getIssueComments, getRelatedIssues } from 'backlog-js';
import type { Client, Entity } from 'backlog-js';
import { z } from 'zod';
import { parseBacklogAPIError } from '../backlog/parseBacklogAPIError.js';
import type { DescriptionHelper } from '../createDescriptionHelper.js';
import { buildToolSchema } from '../types/tool.js';
import type { ToolDefinition } from '../types/tool.js';

const COMMENT_LIMIT = 5;
const RELATED_LIMIT = 10;

const input = buildToolSchema((t) => ({
  issueKey: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .describe(
      t(
        'TOOL_GET_ISSUE_CONTEXT_ISSUE_KEY',
        'Backlog issue key (e.g., PROJ-123)'
      )
    ),
}));

type ContextSection<T> =
  | { items: T[]; hasMore: boolean }
  | { unavailable: true };

function limitSection<T, U>(
  result: PromiseSettledResult<T[]>,
  limit: number,
  project: (item: T) => U
): ContextSection<U> {
  if (result.status === 'rejected') {
    if (result.reason != null) {
      const error = parseBacklogAPIError(result.reason);
      if (error.type === 'BacklogAuthError' || error.status === 401) {
        throw result.reason;
      }
    }
    return { unavailable: true };
  }
  return {
    items: result.value.slice(0, limit).map(project),
    hasMore: result.value.length > limit,
  };
}

function summarizeIssue(issue: Entity.Issue.Issue) {
  return {
    issueKey: issue.issueKey,
    summary: issue.summary,
    status: { name: issue.status.name },
    assignee: issue.assignee ? { name: issue.assignee.name } : null,
  };
}

function shorten(value: string | null | undefined) {
  return value && value.length > 300 ? value.slice(0, 300) + '…' : value;
}

function summarizeComment(comment: Entity.Issue.Comment, issueUrl: string) {
  return {
    id: comment.id,
    created: comment.created,
    createdUser: comment.createdUser
      ? { name: comment.createdUser.name }
      : null,
    content: comment.content,
    changeLog: comment.changeLog?.slice(0, 10).map((change) => ({
      field: change.field,
      originalValue: shorten(change.originalValue),
      newValue: shorten(change.newValue),
    })),
    changeLogHasMore: (comment.changeLog?.length ?? 0) > 10 || undefined,
    url: issueUrl + '#comment-' + comment.id,
  };
}

type IssueContext = {
  issue: ReturnType<typeof summarizeIssue> & {
    description: string;
    url: string;
  };
  recentComments: ContextSection<ReturnType<typeof summarizeComment>>;
  relatedIssues: ContextSection<
    ReturnType<typeof summarizeIssue> & {
      type: Entity.Issue.RelatedIssue['type'];
      url: string;
    }
  >;
};

export function getIssueContextTool(
  backlog: Client,
  { t }: DescriptionHelper,
  resolveDomain: () => string
): ToolDefinition<ReturnType<typeof input>, IssueContext> {
  return {
    name: 'get_issue_context',
    title: 'Get Issue Context',
    description: t(
      'TOOL_GET_ISSUE_CONTEXT_DESCRIPTION',
      'Read an issue, its 5 latest comments, and up to 10 related issues together. Useful for status and blockers. Use the individual tools for more history or fields.'
    ),
    schema: z.object(input(t)),
    outputFields: ['issue', 'recentComments', 'relatedIssues'],
    returnsList: false,
    handler: async ({ issueKey }) => {
      const domain = resolveDomain();
      const issue = await getIssue(backlog, issueKey);
      const link = (key: string) =>
        'https://' + domain + '/view/' + encodeURIComponent(key);
      const url = link(issue.issueKey);
      const [comments, related] = await Promise.allSettled([
        getIssueComments(backlog, issue.issueKey, {
          count: COMMENT_LIMIT + 1,
          order: 'desc',
        }),
        getRelatedIssues(backlog, issue.issueKey),
      ]);
      return {
        issue: {
          ...summarizeIssue(issue),
          description: issue.description,
          url,
        },
        recentComments: limitSection(comments, COMMENT_LIMIT, (comment) =>
          summarizeComment(comment, url)
        ),
        relatedIssues: limitSection(related, RELATED_LIMIT, (item) => ({
          ...summarizeIssue(item),
          type: item.type,
          url: link(item.issueKey),
        })),
      };
    },
  };
}
