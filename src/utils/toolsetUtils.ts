import type { Client } from 'backlog-js';
import { ToolsetGroup } from '../types/toolsets.js';
import { allTools } from '../tools/tools.js';
import { DescriptionHelper } from '../createDescriptionHelper.js';
import { getIssueContextTool } from '../tools/getIssueContext.js';

export type IssueContextOptions = { resolveDomain: () => string };

export const buildToolsetGroup = (
  backlog: Client,
  helper: DescriptionHelper,
  enabledToolsets: string[],
  issueContext?: IssueContextOptions
): ToolsetGroup => {
  const toolsetGroup = allTools(backlog, helper);
  const knownNames = toolsetGroup.toolsets.map((ts) => ts.name);
  const unknown = enabledToolsets.filter(
    (name) => name !== 'all' && !knownNames.includes(name)
  );

  if (unknown.length > 0) {
    console.warn(`⚠️ Unknown toolsets: ${unknown.join(', ')}`);
  }

  const allEnabled = enabledToolsets.includes('all');

  return {
    toolsets: toolsetGroup.toolsets.map((ts) => ({
      ...ts,
      tools:
        ts.name === 'issue' && issueContext
          ? [
              ...ts.tools,
              getIssueContextTool(backlog, helper, issueContext.resolveDomain),
            ]
          : ts.tools,
      enabled: allEnabled || enabledToolsets.includes(ts.name),
    })),
  };
};
