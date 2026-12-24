import { z } from 'zod';
import type { Entity } from 'backlog-js';
import { getIssuesCount } from 'backlog-js';
import type { Client } from 'backlog-js';
import { buildToolSchema, ToolDefinition } from '../types/tool.js';
import { outputFields } from '../types/outputFields.js';
import { DescriptionHelper } from '../createDescriptionHelper.js';
import { customFieldFiltersToPayload } from '../backlog/customFields.js';
import { buildCustomFieldFilterSchema } from './shared/customFieldFiltersSchema.js';

const countIssuesSchema = buildToolSchema((t) => ({
  projectId: z
    .array(z.number())
    .optional()
    .describe(t('TOOL_COUNT_ISSUES_PROJECT_ID', 'Project IDs')),
  issueTypeId: z
    .array(z.number())
    .optional()
    .describe(t('TOOL_COUNT_ISSUES_ISSUE_TYPE_ID', 'Issue type IDs')),
  categoryId: z
    .array(z.number())
    .optional()
    .describe(t('TOOL_COUNT_ISSUES_CATEGORY_ID', 'Category IDs')),
  versionId: z
    .array(z.number())
    .optional()
    .describe(t('TOOL_COUNT_ISSUES_VERSION_ID', 'Version IDs')),
  milestoneId: z
    .array(z.number())
    .optional()
    .describe(t('TOOL_COUNT_ISSUES_MILESTONE_ID', 'Milestone IDs')),
  statusId: z
    .array(z.number())
    .optional()
    .describe(t('TOOL_COUNT_ISSUES_STATUS_ID', 'Status IDs')),
  priorityId: z
    .array(z.number())
    .optional()
    .describe(t('TOOL_COUNT_ISSUES_PRIORITY_ID', 'Priority IDs')),
  assigneeId: z
    .array(z.number())
    .optional()
    .describe(t('TOOL_COUNT_ISSUES_ASSIGNEE_ID', 'Assignee user IDs')),
  createdUserId: z
    .array(z.number())
    .optional()
    .describe(t('TOOL_COUNT_ISSUES_CREATED_USER_ID', 'Created user IDs')),
  resolutionId: z
    .array(z.number())
    .optional()
    .describe(t('TOOL_COUNT_ISSUES_RESOLUTION_ID', 'Resolution IDs')),
  parentIssueId: z
    .array(z.number())
    .optional()
    .describe(t('TOOL_COUNT_ISSUES_PARENT_ISSUE_ID', 'Parent issue IDs')),
  keyword: z
    .string()
    .optional()
    .describe(
      t('TOOL_COUNT_ISSUES_KEYWORD', 'Keyword to search for in issues')
    ),
  startDateSince: z
    .string()
    .optional()
    .describe(
      t('TOOL_COUNT_ISSUES_START_DATE_SINCE', 'Start date since (yyyy-MM-dd)')
    ),
  startDateUntil: z
    .string()
    .optional()
    .describe(
      t('TOOL_COUNT_ISSUES_START_DATE_UNTIL', 'Start date until (yyyy-MM-dd)')
    ),
  dueDateSince: z
    .string()
    .optional()
    .describe(
      t('TOOL_COUNT_ISSUES_DUE_DATE_SINCE', 'Due date since (yyyy-MM-dd)')
    ),
  dueDateUntil: z
    .string()
    .optional()
    .describe(
      t('TOOL_COUNT_ISSUES_DUE_DATE_UNTIL', 'Due date until (yyyy-MM-dd)')
    ),
  createdSince: z
    .string()
    .optional()
    .describe(
      t('TOOL_COUNT_ISSUES_CREATED_SINCE', 'Created since (yyyy-MM-dd)')
    ),
  createdUntil: z
    .string()
    .optional()
    .describe(
      t('TOOL_COUNT_ISSUES_CREATED_UNTIL', 'Created until (yyyy-MM-dd)')
    ),
  updatedSince: z
    .string()
    .optional()
    .describe(
      t('TOOL_COUNT_ISSUES_UPDATED_SINCE', 'Updated since (yyyy-MM-dd)')
    ),
  updatedUntil: z
    .string()
    .optional()
    .describe(
      t('TOOL_COUNT_ISSUES_UPDATED_UNTIL', 'Updated until (yyyy-MM-dd)')
    ),
  customFields: z
    .array(buildCustomFieldFilterSchema(t))
    .optional()
    .describe(
      t(
        'TOOL_COUNT_ISSUES_CUSTOM_FIELDS',
        'Custom field filters (text, numeric, date, or list)'
      )
    ),
}));

export const countIssuesTool = (
  backlog: Client,
  { t }: DescriptionHelper
): ToolDefinition<
  ReturnType<typeof countIssuesSchema>,
  Entity.Issue.IssueCount
> => {
  return {
    name: 'count_issues',
    title: 'Count Issues',
    description: t('TOOL_COUNT_ISSUES_DESCRIPTION', 'Returns count of issues'),
    schema: z.object(countIssuesSchema(t)),
    returnsList: false,
    outputFields: outputFields<Entity.Issue.IssueCount>()(['count']),
    handler: async ({ customFields, ...rest }) => {
      return getIssuesCount(backlog, {
        ...rest,
        ...customFieldFiltersToPayload(customFields),
      });
    },
  };
};
