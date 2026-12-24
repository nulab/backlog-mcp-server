import { z } from 'zod';
import { Option, patchIssue } from 'backlog-js';
import type { Client } from 'backlog-js';
import type { Entity } from 'backlog-js';
import { buildToolSchema, ToolDefinition } from '../types/tool.js';
import { outputFields } from '../types/outputFields.js';
import { DescriptionHelper } from '../createDescriptionHelper.js';
import { resolveIdOrKey } from '../utils/resolveIdOrKey.js';
import { customFieldsToPayload } from '../backlog/customFields.js';

const updateIssueSchema = buildToolSchema((t) => ({
  issueId: z
    .number()
    .optional()
    .describe(
      t(
        'TOOL_UPDATE_ISSUE_ISSUE_ID',
        'The numeric ID of the issue (e.g., 12345)'
      )
    ),
  issueKey: z
    .string()
    .optional()
    .describe(
      t(
        'TOOL_UPDATE_ISSUE_ISSUE_KEY',
        "The key of the issue (e.g., 'PROJ-123')"
      )
    ),
  summary: z
    .string()
    .optional()
    .describe(t('TOOL_UPDATE_ISSUE_SUMMARY', 'Summary of the issue')),
  issueTypeId: z
    .number()
    .optional()
    .describe(t('TOOL_UPDATE_ISSUE_ISSUE_TYPE_ID', 'Issue type ID')),
  priorityId: z
    .number()
    .optional()
    .describe(t('TOOL_UPDATE_ISSUE_PRIORITY_ID', 'Priority ID')),
  description: z
    .string()
    .optional()
    .describe(
      t('TOOL_UPDATE_ISSUE_DESCRIPTION', 'Detailed description of the issue')
    ),
  startDate: z
    .string()
    .optional()
    .describe(
      t('TOOL_UPDATE_ISSUE_START_DATE', 'Scheduled start date (yyyy-MM-dd)')
    ),
  dueDate: z
    .string()
    .optional()
    .describe(
      t('TOOL_UPDATE_ISSUE_DUE_DATE', 'Scheduled due date (yyyy-MM-dd)')
    ),
  estimatedHours: z
    .number()
    .optional()
    .describe(t('TOOL_UPDATE_ISSUE_ESTIMATED_HOURS', 'Estimated work hours')),
  actualHours: z
    .number()
    .optional()
    .describe(t('TOOL_UPDATE_ISSUE_ACTUAL_HOURS', 'Actual work hours')),
  categoryId: z
    .array(z.number())
    .optional()
    .describe(
      t(
        'TOOL_UPDATE_ISSUE_CATEGORY_ID',
        'Category IDs. Pass an empty array to clear all categories. Omit this field to leave the current categories unchanged.'
      )
    ),
  versionId: z
    .array(z.number())
    .optional()
    .describe(
      t(
        'TOOL_UPDATE_ISSUE_VERSION_ID',
        'Version IDs. Pass an empty array to clear all versions. Omit this field to leave the current versions unchanged.'
      )
    ),
  milestoneId: z
    .array(z.number())
    .optional()
    .describe(
      t(
        'TOOL_UPDATE_ISSUE_MILESTONE_ID',
        'Milestone IDs. Pass an empty array to clear all milestones. Omit this field to leave the current milestones unchanged.'
      )
    ),
  statusId: z
    .number()
    .optional()
    .describe(t('TOOL_UPDATE_ISSUE_STATUS_ID', 'Status ID')),
  resolutionId: z
    .number()
    .optional()
    .describe(t('TOOL_UPDATE_ISSUE_RESOLUTION_ID', 'Resolution ID')),
  assigneeId: z
    .number()
    .optional()
    .describe(t('TOOL_UPDATE_ISSUE_ASSIGNEE_ID', 'User ID of the assignee')),
  notifiedUserId: z
    .array(z.number())
    .optional()
    .describe(t('TOOL_UPDATE_ISSUE_NOTIFIED_USER_ID', 'User IDs to notify')),
  attachmentId: z
    .array(z.number())
    .optional()
    .describe(t('TOOL_UPDATE_ISSUE_ATTACHMENT_ID', 'Attachment IDs')),
  parentIssueId: z
    .number()
    .nullable()
    .optional()
    .describe(
      t(
        'TOOL_UPDATE_ISSUE_PARENT_ISSUE_ID',
        'Parent issue ID. Pass null to remove the current parent issue. Omit to leave it unchanged.'
      )
    ),
  comment: z
    .string()
    .optional()
    .describe(
      t('TOOL_UPDATE_ISSUE_COMMENT', 'Comment to add when updating the issue')
    ),
  customFields: z
    .array(
      z.object({
        id: z
          .number()
          .describe(
            t(
              'TOOL_UPDATE_ISSUE_CUSTOM_FIELD_ID',
              'The ID of the custom field (e.g., 12345)'
            )
          ),
        value: z
          .union([
            z.string(),
            z.number(),
            z.array(z.string()),
            z.array(z.number()),
          ])
          .optional()
          .describe(
            t(
              'TOOL_UPDATE_ISSUE_CUSTOM_FIELD_VALUE',
              'Value of the custom field. For text/date fields, provide a string. For numeric fields, provide a number. For list fields, provide an array of strings or numbers.'
            )
          ),
        otherValue: z
          .string()
          .optional()
          .describe(
            t(
              'TOOL_UPDATE_ISSUE_CUSTOM_FIELD_OTHER_VALUE',
              'Other value for list type fields'
            )
          ),
      })
    )
    .optional()
    .describe(
      t(
        'TOOL_UPDATE_ISSUE_CUSTOM_FIELDS',
        'List of custom fields to set on the issue'
      )
    ),
}));

// Backlog clears an array field only on `field[]=`, but qs emits nothing for `[]`,
// so `[]` becomes `['']`. notifiedUserId/attachmentId are one-off actions, so excluded.
const CLEARABLE_ARRAY_FIELDS = [
  'categoryId',
  'versionId',
  'milestoneId',
] as const;

type ClearableArrayField = (typeof CLEARABLE_ARRAY_FIELDS)[number];

type WithClearedArrayFields<T> = Omit<T, ClearableArrayField> & {
  [K in ClearableArrayField]?: T[K & keyof T] | [''];
};

const clearEmptyArrayFields = <T extends Record<string, unknown>>(
  params: T
): WithClearedArrayFields<T> => {
  const next: Record<string, unknown> = { ...params };
  for (const field of CLEARABLE_ARRAY_FIELDS) {
    const value = next[field];
    if (Array.isArray(value) && value.length === 0) {
      next[field] = [''];
    }
  }
  return next as WithClearedArrayFields<T>;
};

export const updateIssueTool = (
  backlog: Client,
  { t }: DescriptionHelper
): ToolDefinition<ReturnType<typeof updateIssueSchema>, Entity.Issue.Issue> => {
  return {
    name: 'update_issue',
    title: 'Update Issue',
    description: t(
      'TOOL_UPDATE_ISSUE_DESCRIPTION',
      'Updates an existing issue'
    ),
    schema: z.object(updateIssueSchema(t)),
    returnsList: false,
    outputFields: outputFields<Entity.Issue.Issue>()([
      'id',
      'projectId',
      'issueKey',
      'keyId',
      'issueType',
      'summary',
      'description',
      'resolution',
      'priority',
      'status',
      'assignee',
      'category',
      'versions',
      'milestone',
      'startDate',
      'dueDate',
      'estimatedHours',
      'actualHours',
      'parentIssueId',
      'createdUser',
      'created',
      'updatedUser',
      'updated',
      'customFields',
      'attachments',
      'sharedFiles',
      'stars',
      'childIssueSummary',
    ]),
    handler: async ({ issueId, issueKey, customFields, ...params }) => {
      const result = resolveIdOrKey('issue', { id: issueId, key: issueKey }, t);
      if (!result.ok) {
        throw result.error;
      }
      const customFieldPayload = customFieldsToPayload(customFields);

      const finalPayload = {
        ...clearEmptyArrayFields(params),
        ...(params.parentIssueId === null ? { parentIssueId: '' } : {}),
        ...customFieldPayload,
      };
      // An explicit null parentIssueId becomes an empty value, which Backlog treats as "clear".
      // The `['']` sentinel does not fit backlog-js's `number[]` types, hence the cast.
      return patchIssue(
        backlog,
        result.value,
        finalPayload as Option.Issue.PatchIssueParams
      );
    },
  };
};
