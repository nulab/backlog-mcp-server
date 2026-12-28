import { compactResponse } from '../handlers/transformers/wrapWithCompactResponse.js';
import type { Client } from 'backlog-js';
import { describe, it, expect, vi, beforeEach } from 'vite-plus/test';
import { createDescriptionHelper } from '../createDescriptionHelper.js';
import {
  getTeamTool,
  getTeamsTool,
  getProjectTeamsTool,
  updateTeamTool,
} from './teams.js';

describe('team tools', () => {
  const get = vi.fn(),
    patch = vi.fn();
  const client = { get, patch } as unknown as Client;
  const helper = createDescriptionHelper();
  const team = {
    id: 5,
    name: 'Support',
    members: [
      {
        id: 3,
        userId: 'support',
        name: 'Alex',
        roleType: 2,
        mailAddress: 'member@example.com',
      },
    ],
  };
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it('returns membership for a team', async () => {
    get.mockResolvedValueOnce(team);
    const result = await getTeamTool(client, helper).handler({ teamId: 5 });
    expect(compactResponse(result)).toEqual({
      ...team,
      members: [{ id: 3, userId: 'support', name: 'Alex' }],
    });
    expect(get).toHaveBeenCalledWith('teams/5');
  });
  it('passes paging options and excludes MCP fields', async () => {
    const tool = getTeamsTool(client, helper);
    const params = { order: 'asc', offset: 10, count: 100 } as const;
    get.mockResolvedValueOnce([team]);
    expect(await tool.handler({ ...params, fields: ['members'] })).toEqual([
      team,
    ]);
    expect(get).toHaveBeenCalledWith('teams', params);
    expect(tool.schema.safeParse({ count: 101 }).success).toBe(false);
  });
  it.each([{ projectId: 7 }, { projectKey: 'OPS' }])(
    'lists project teams for %o',
    async (input) => {
      get.mockResolvedValueOnce([team]);
      expect(await getProjectTeamsTool(client, helper).handler(input)).toEqual([
        team,
      ]);
      expect(get).toHaveBeenCalledWith(
        'projects/' +
          ('projectId' in input ? input.projectId : input.projectKey) +
          '/teams'
      );
    }
  );
  it('requires a project', async () => {
    await expect(
      getProjectTeamsTool(client, helper).handler({})
    ).rejects.toThrow('Project ID or key');
    expect(get).not.toHaveBeenCalled();
  });
  it.each([
    { name: 'Support' },
    { members: [3, 4] },
    { name: 'Support', members: [3] },
  ])('updates %o', async (params) => {
    patch.mockResolvedValueOnce(team);
    expect(
      await updateTeamTool(client, helper).handler({ teamId: 5, ...params })
    ).toEqual(team);
    expect(patch).toHaveBeenCalledWith('teams/5', params);
  });
  it('rejects empty updates and invalid membership', async () => {
    const tool = updateTeamTool(client, helper);
    await expect(tool.handler({ teamId: 5 })).rejects.toThrow(
      'name or members'
    );
    for (const members of [[], [0], ['admin']])
      expect(tool.schema.safeParse({ teamId: 5, members }).success).toBe(false);
    expect(patch).not.toHaveBeenCalled();
  });
});
