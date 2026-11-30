import { updateDocument, updateDocumentContent } from 'backlog-js';
import type { Client, Entity } from 'backlog-js';
import { z } from 'zod';
import type { DescriptionHelper } from '../createDescriptionHelper.js';
import { outputFields } from '../types/outputFields.js';
import { buildToolSchema, ToolDefinition } from '../types/tool.js';

type DocumentSummary = Omit<Entity.Document.UpdatedDocument, 'json' | 'plain'>;
type ContentUpdateSummary = Omit<
  Entity.Document.UpdateDocumentContentResponse,
  'json' | 'plain'
>;

const documentFields = outputFields<DocumentSummary>()([
  'id',
  'projectId',
  'title',
  'statusId',
  'emoji',
  'createdUserId',
  'created',
  'updatedUserId',
  'updated',
]);

const metadataSchema = buildToolSchema((t) => ({
  documentId: z
    .string()
    .min(1)
    .describe(t('TOOL_UPDATE_DOCUMENT_ID', 'Document ID')),
  title: z
    .string()
    .optional()
    .describe(
      t(
        'TOOL_UPDATE_DOCUMENT_TITLE',
        'New title. Pass an empty string to clear it.'
      )
    ),
  emoji: z
    .string()
    .optional()
    .describe(
      t(
        'TOOL_UPDATE_DOCUMENT_EMOJI',
        'New emoji. Pass an empty string to remove it.'
      )
    ),
}));

const contentSchema = buildToolSchema((t) => ({
  documentId: z
    .string()
    .min(1)
    .describe(t('TOOL_UPDATE_DOCUMENT_ID', 'Document ID')),
  content: z
    .string()
    .describe(
      t(
        'TOOL_UPDATE_DOCUMENT_CONTENT_BODY',
        'The entire new body in Pandoc Markdown. An empty string clears the body.'
      )
    ),
}));

export const updateDocumentTool = (
  backlog: Client,
  { t }: DescriptionHelper
): ToolDefinition<ReturnType<typeof metadataSchema>, DocumentSummary> => ({
  name: 'update_document',
  description: t(
    'TOOL_UPDATE_DOCUMENT_DESCRIPTION',
    'Updates a document title or emoji. Supply at least one field. Omitted fields keep their current values. Use update_document_content to replace the body.'
  ),
  schema: z.object(metadataSchema(t)),
  returnsList: false,
  outputFields: documentFields,
  importantFields: ['id', 'title', 'emoji'],
  handler: async ({ documentId, title, emoji }) => {
    if (title === undefined && emoji === undefined) {
      throw new Error('Specify title or emoji.');
    }
    return withoutBody(
      await updateDocument(backlog, documentId, { title, emoji })
    );
  },
});

export const updateDocumentContentTool = (
  backlog: Client,
  { t }: DescriptionHelper
): ToolDefinition<ReturnType<typeof contentSchema>, ContentUpdateSummary> => ({
  name: 'update_document_content',
  description: t(
    'TOOL_UPDATE_DOCUMENT_CONTENT_DESCRIPTION',
    'Replaces the entire document body with Pandoc Markdown. Read the whole current body with get_document before making a partial edit, then send the full edited body. On HTTP 409, read the latest body and reapply the edit before retrying. When present, code explains why the body was left unchanged. NO_CHANGE means the body was already current. If markdownIsFallback is true, stop editing and ask the user to check the document in Backlog.'
  ),
  schema: z.object(contentSchema(t)),
  returnsList: false,
  outputFields: outputFields<ContentUpdateSummary>()([
    ...documentFields,
    'code',
    'markdownIsFallback',
  ]),
  importantFields: ['id', 'title', 'code', 'markdownIsFallback'],
  handler: async ({ documentId, content }) =>
    withoutBody(await updateDocumentContent(backlog, documentId, content)),
});

function withoutBody<T extends Entity.Document.UpdatedDocument>(document: T) {
  // eslint-disable-next-line no-unused-vars
  const { json, plain, ...summary } = document;
  return summary;
}
