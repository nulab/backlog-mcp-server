import { z } from 'zod';
import type { Entity } from 'backlog-js';
import { postWatchingListItem } from 'backlog-js';
import type { Client } from 'backlog-js';
import { buildToolSchema, ToolDefinition } from '../types/tool.js';
import { outputFields } from '../types/outputFields.js';
import { DescriptionHelper } from '../createDescriptionHelper.js';

const addWatchingSchema = buildToolSchema((t) => ({
  issueIdOrKey: z
    .union([z.number(), z.string()])
    .describe(
      t(
        'TOOL_ADD_WATCHING_ISSUE_ID_OR_KEY',
        'Issue ID or issue key (e.g., 1234 or "PROJECT-123")'
      )
    ),
  note: z
    .string()
    .describe(t('TOOL_ADD_WATCHING_NOTE', 'Optional note for the watch'))
    .optional()
    .default(''),
}));

export const addWatchingTool = (
  backlog: Client,
  { t }: DescriptionHelper
): ToolDefinition<
  ReturnType<typeof addWatchingSchema>,
  Entity.WatchingList.WatchingListItem
> => {
  return {
    name: 'add_watching',
    title: 'Watch Issue',
    description: t(
      'TOOL_ADD_WATCHING_DESCRIPTION',
      'Adds a new watch to an issue'
    ),
    schema: z.object(addWatchingSchema(t)),
    returnsList: false,
    outputFields: outputFields<Entity.WatchingList.WatchingListItem>()([
      'id',
      'resourceAlreadyRead',
      'note',
      'type',
      'issue',
      'lastContentUpdated',
      'created',
      'updated',
    ]),
    handler: async ({ issueIdOrKey, note }) =>
      postWatchingListItem(backlog, {
        issueIdOrKey,
        note,
      }),
  };
};
