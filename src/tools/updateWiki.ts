import { z } from 'zod';
import type { Entity } from 'backlog-js';
import { patchWiki } from 'backlog-js';
import type { Client } from 'backlog-js';
import { buildToolSchema, ToolDefinition } from '../types/tool.js';
import { outputFields } from '../types/outputFields.js';
import { DescriptionHelper } from '../createDescriptionHelper.js';

const updateWikiSchema = buildToolSchema((t) => ({
  wikiId: z
    .union([z.string(), z.number()])
    .describe(t('TOOL_UPDATE_WIKI_ID', 'Wiki ID')),
  name: z
    .string()
    .optional()
    .describe(t('TOOL_UPDATE_WIKI_NAME', 'Name of the wiki page')),
  content: z
    .string()
    .optional()
    .describe(t('TOOL_UPDATE_WIKI_CONTENT', 'Content of the wiki page')),
  mailNotify: z
    .boolean()
    .optional()
    .describe(
      t(
        'TOOL_UPDATE_WIKI_MAIL_NOTIFY',
        'Whether to send notification emails (default: false)'
      )
    ),
}));

export const updateWikiTool = (
  backlog: Client,
  { t }: DescriptionHelper
): ToolDefinition<ReturnType<typeof updateWikiSchema>, Entity.Wiki.Wiki> => {
  return {
    name: 'update_wiki',
    title: 'Update Wiki Page',
    description: t(
      'TOOL_UPDATE_WIKI_DESCRIPTION',
      'Updates an existing wiki page'
    ),
    schema: z.object(updateWikiSchema(t)),
    returnsList: false,
    outputFields: outputFields<Entity.Wiki.Wiki>()([
      'id',
      'projectId',
      'name',
      'content',
      'tags',
      'attachments',
      'sharedFiles',
      'stars',
      'createdUser',
      'created',
      'updatedUser',
      'updated',
    ]),
    importantFields: ['id', 'name', 'content', 'updatedUser'],
    handler: async ({ wikiId, name, content, mailNotify }) => {
      const wikiIdNumber =
        typeof wikiId === 'string' ? parseInt(wikiId, 10) : wikiId;

      return patchWiki(backlog, wikiIdNumber, {
        name,
        content,
        mailNotify,
      });
    },
  };
};
