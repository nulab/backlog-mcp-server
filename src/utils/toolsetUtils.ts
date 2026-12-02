import type { Client } from 'backlog-js';
import { ToolsetGroup } from '../types/toolsets.js';
import { allTools } from '../tools/tools.js';
import { DescriptionHelper } from '../createDescriptionHelper.js';
import { getIssueContextTool } from '../tools/getIssueContext.js';

import {
  resolveBacklogDomain,
  type BacklogClientRegistry,
} from './backlogClientRegistry.js';

export const buildToolsetGroup = (
  backlog: Client,
  helper: DescriptionHelper,
  enabledToolsets: string[],
  clientRegistry: BacklogClientRegistry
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
        ts.name === 'issue'
          ? [
              ...ts.tools,
              getIssueContextTool(backlog, helper, () =>
                resolveBacklogDomain(clientRegistry)
              ),
            ]
          : ts.tools,
      enabled: allEnabled || enabledToolsets.includes(ts.name),
    })),
  };
};
