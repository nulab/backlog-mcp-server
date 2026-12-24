import { z } from 'zod';
import { resetWatchingListItemAsRead } from 'backlog-js';
import type { Client } from 'backlog-js';
import { buildToolSchema, ToolDefinition } from '../types/tool.js';
import { outputFields } from '../types/outputFields.js';

/** This tool reports its own outcome; the Backlog call returns nothing. */
type MarkWatchingAsReadResult = { success: boolean; message: string };
import { DescriptionHelper } from '../createDescriptionHelper.js';

const markWatchingAsReadSchema = buildToolSchema((t) => ({
  watchId: z
    .number()
    .describe(
      t('TOOL_MARK_WATCHING_AS_READ_WATCH_ID', 'Watch ID to mark as read')
    ),
}));

export const MarkWatchingAsReadResultSchema = z.object({
  success: z.boolean(),
  message: z.string(),
});

export const markWatchingAsReadTool = (
  backlog: Client,
  { t }: DescriptionHelper
): ToolDefinition<
  ReturnType<typeof markWatchingAsReadSchema>,
  MarkWatchingAsReadResult
> => {
  return {
    name: 'mark_watching_as_read',
    title: 'Mark Watch as Read',
    description: t(
      'TOOL_MARK_WATCHING_AS_READ_DESCRIPTION',
      'Mark a watch as read'
    ),
    schema: z.object(markWatchingAsReadSchema(t)),
    returnsList: false,
    outputFields: outputFields<MarkWatchingAsReadResult>()([
      'success',
      'message',
    ]),
    handler: async ({ watchId }) => {
      await resetWatchingListItemAsRead(backlog, watchId);
      return {
        success: true,
        message: `Watch ${watchId} marked as read`,
      };
    },
  };
};
