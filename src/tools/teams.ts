import { z } from 'zod';
import {
  getProjectTeams,
  getTeam,
  getTeams,
  patchTeam,
  type Client,
  type Entity,
} from 'backlog-js';
import type { DescriptionHelper } from '../createDescriptionHelper.js';
import { outputFields } from '../types/outputFields.js';
import { buildToolSchema, type ToolDefinition } from '../types/tool.js';
import { resolveIdOrKey } from '../utils/resolveIdOrKey.js';

type Team = Entity.Team.Team;
const teamFields = outputFields<Team>()([
  'id',
  'name',
  'members',
  'displayOrder',
  'createdUser',
  'created',
  'updatedUser',
  'updated',
]);
const importantFields: (keyof Team)[] = ['id', 'name', 'members'];

const teamsSchema = buildToolSchema((t) => ({
  order: z
    .enum(['asc', 'desc'])
    .optional()
    .describe(t('TOOL_GET_TEAMS_ORDER', 'Sort order (default: desc)')),
  offset: z
    .int()
    .nonnegative()
    .optional()
    .describe(t('TOOL_GET_TEAMS_OFFSET', 'Number of teams to skip')),
  count: z
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe(
      t(
        'TOOL_GET_TEAMS_COUNT',
        'Number of teams to return (1–100, default: 20)'
      )
    ),
}));

export const getTeamsTool = (
  backlog: Client,
  { t }: DescriptionHelper
): ToolDefinition<ReturnType<typeof teamsSchema>, Team> => ({
  name: 'get_teams',
  title: 'Get Teams',
  description: t(
    'TOOL_GET_TEAMS_DESCRIPTION',
    'Lists teams and their members in the Backlog space'
  ),
  schema: z.object(teamsSchema(t)),
  returnsList: true,
  outputFields: teamFields,
  importantFields,
  handler: async ({ order, offset, count }) =>
    getTeams(backlog, { order, offset, count }),
});

const projectTeamsSchema = buildToolSchema((t) => ({
  projectId: z
    .int()
    .positive()
    .optional()
    .describe(t('TOOL_GET_PROJECT_TEAMS_PROJECT_ID', 'Numeric project ID')),
  projectKey: z
    .string()
    .min(1)
    .optional()
    .describe(t('TOOL_GET_PROJECT_TEAMS_PROJECT_KEY', 'Project key')),
}));

export const getProjectTeamsTool = (
  backlog: Client,
  { t }: DescriptionHelper
): ToolDefinition<ReturnType<typeof projectTeamsSchema>, Team> => ({
  name: 'get_project_teams',
  title: 'Get Project Teams',
  description: t(
    'TOOL_GET_PROJECT_TEAMS_DESCRIPTION',
    'Lists teams and their members for a project specified by ID or key'
  ),
  schema: z.object(projectTeamsSchema(t)),
  returnsList: true,
  outputFields: teamFields,
  importantFields,
  handler: async ({ projectId, projectKey }) => {
    const result = resolveIdOrKey(
      'project',
      { id: projectId, key: projectKey },
      t
    );
    if (!result.ok) throw result.error;
    return getProjectTeams(backlog, result.value);
  },
});

const teamSchema = buildToolSchema((t) => ({
  teamId: z
    .int()
    .positive()
    .describe(t('TOOL_GET_TEAM_TEAM_ID', 'Numeric team ID')),
}));

export const getTeamTool = (
  backlog: Client,
  { t }: DescriptionHelper
): ToolDefinition<ReturnType<typeof teamSchema>, Team> => ({
  name: 'get_team',
  title: 'Get Team',
  description: t(
    'TOOL_GET_TEAM_DESCRIPTION',
    'Returns a team and its members by team ID'
  ),
  schema: z.object(teamSchema(t)),
  returnsList: false,
  outputFields: teamFields,
  importantFields,
  handler: async ({ teamId }) => getTeam(backlog, teamId),
});

const updateTeamSchema = buildToolSchema((t) => ({
  teamId: z
    .int()
    .positive()
    .describe(t('TOOL_UPDATE_TEAM_TEAM_ID', 'Numeric team ID')),
  name: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(t('TOOL_UPDATE_TEAM_NAME', 'New team name')),
  members: z
    .array(z.int().positive())
    .min(1)
    .optional()
    .describe(
      t(
        'TOOL_UPDATE_TEAM_MEMBERS',
        'Provide the complete list of numeric Backlog user IDs to keep on the team. Omit to leave membership unchanged.'
      )
    ),
}));

export const updateTeamTool = (
  backlog: Client,
  { t }: DescriptionHelper
): ToolDefinition<ReturnType<typeof updateTeamSchema>, Team> => ({
  name: 'update_team',
  title: 'Update Team',
  description: t(
    'TOOL_UPDATE_TEAM_DESCRIPTION',
    'Updates a team name, membership, or both'
  ),
  schema: z.object(updateTeamSchema(t)),
  returnsList: false,
  outputFields: teamFields,
  importantFields,
  handler: async ({ teamId, name, members }) => {
    if (name === undefined && members === undefined)
      throw new Error(
        t(
          'TOOL_UPDATE_TEAM_MISSING_PARAMS',
          'Provide a name or members to update the team.'
        )
      );
    return patchTeam(backlog, teamId, { name, members });
  },
});
