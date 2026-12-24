import { updateDocument, updateDocumentContent } from 'backlog-js';
import type { Client, Entity } from 'backlog-js';
import { z } from 'zod';
import type { DescriptionHelper } from '../createDescriptionHelper.js';
import { outputFields } from '../types/outputFields.js';
import { buildToolSchema, ToolDefinition } from '../types/tool.js';

type DocumentSummary = Pick<
  Entity.Document.UpdatedDocument,
  'id' | 'projectId' | 'title' | 'emoji' | 'updated'
>;
type ContentUpdateSummary = DocumentSummary & {
  code?: string;
  markdownIsFallback?: boolean;
};

const documentFields = outputFields<DocumentSummary>()([
  'id',
  'projectId',
  'title',
  'emoji',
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
  title: 'Update Document',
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
    return summarizeDocument(
      await updateDocument(backlog, documentId, { title, emoji })
    );
  },
});

export const updateDocumentContentTool = (
  backlog: Client,
  { t }: DescriptionHelper
): ToolDefinition<ReturnType<typeof contentSchema>, ContentUpdateSummary> => ({
  name: 'update_document_content',
  title: 'Replace Document Content',
  description: t(
    'TOOL_UPDATE_DOCUMENT_CONTENT_DESCRIPTION',
    'Replaces the entire document body with Pandoc Markdown. Read the whole current body with get_document before making a partial edit, then send the full edited body. The result is a summary. Read the document again before editing further because Backlog normalizes Markdown. On HTTP 409, read the latest body and reapply the edit before retrying. When present, code explains why the body was left unchanged. NO_CHANGE means the body was already current. If markdownIsFallback is true, the stored Markdown may be stale. Stop editing and ask the user to check the document in Backlog.'
  ),
  schema: z.object(contentSchema(t)),
  returnsList: false,
  outputFields: outputFields<ContentUpdateSummary>()([
    ...documentFields,
    'code',
    'markdownIsFallback',
  ]),
  importantFields: ['id', 'title', 'code', 'markdownIsFallback'],
  handler: async ({ documentId, content }) => {
    const document = await updateDocumentContent(backlog, documentId, content);
    const { code, markdownIsFallback } = document;
    return {
      ...summarizeDocument(document),
      ...(code != null && { code }),
      ...(markdownIsFallback !== undefined && { markdownIsFallback }),
    };
  },
});

// Backlog can return the entire body as both Markdown and editor JSON, even for a title change.
function summarizeDocument({
  id,
  projectId,
  title,
  emoji,
  updated,
}: DocumentSummary): DocumentSummary {
  return { id, projectId, title, emoji, updated };
}
