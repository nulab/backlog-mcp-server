import { registerTools } from './registerTools';
import { McpServer } from '@modelcontextprotocol/server';
import type { BacklogClientRegistry } from './utils/backlogClientRegistry.js';
import type { Client } from 'backlog-js';
import { DescriptionHelper } from './createDescriptionHelper';
import { describe, it, expect, vi, type Mock } from 'vite-plus/test';
import { organizationTools } from './tools/organizations.js';
import { allTools } from './tools/tools';
import { buildToolsetGroup } from './utils/toolsetUtils.js';
import { wrapServerWithToolRegistry } from './utils/wrapServerWithToolRegistry.js';
import type { Toolset } from './types/toolsets.js';
import { composeNativeContentToolHandler } from './handlers/builders/composeNativeContentToolHandler.js';

vi.mock('./handlers/builders/composeToolHandler', () => ({
  composeToolHandler: vi.fn((tool) => ({
    schema: tool.schema,
    handler: vi.fn(),
  })),
}));

vi.mock('./handlers/builders/composeNativeContentToolHandler', () => ({
  composeNativeContentToolHandler: vi.fn((tool) => ({
    schema: tool.schema,
    handler: vi.fn(),
  })),
}));

describe('registerTools', () => {
  const mockBacklog = {} as Client;
  const mockRegistry = {} as BacklogClientRegistry;
  const mockHelper = {
    t: vi.fn(),
  } as unknown as DescriptionHelper;
  const toolsetGroup = allTools(mockBacklog, mockHelper);
  const spaceToolSet = toolsetGroup.toolsets.find(
    (a: Toolset) => a.name === 'space'
  );
  if (spaceToolSet == null) {
    throw new Error(`Toolset "space" not found in allTools. Check test setup.`);
  }
  const issueToolSet = toolsetGroup.toolsets.find(
    (a: Toolset) => a.name === 'issue'
  );
  if (issueToolSet == null) {
    throw new Error(`Toolset "issue" not found in allTools. Check test setup.`);
  }

  it('registers tools from enabled toolsets only', () => {
    const mockServer = wrapServerWithToolRegistry({
      registerTool: vi.fn(),
    } as unknown as McpServer);
    const toolsetGroup = buildToolsetGroup(
      mockBacklog,
      mockHelper,
      ['space'],
      mockRegistry
    );

    registerTools(mockServer, toolsetGroup, {
      useFields: false,
      prefix: '',
      maxTokens: 5000,
      useOrganization: false,
    });
    expect(mockServer.registerTool).toHaveBeenCalledTimes(
      spaceToolSet.tools.length
    );
    const calledToolNames = (mockServer.registerTool as Mock).mock.calls.map(
      (call) => call[0]
    );
    expect(calledToolNames).toEqual(
      expect.arrayContaining(spaceToolSet.tools.map((a) => a.name))
    );
  });

  it('applies prefix to tool name', () => {
    const mockServer = wrapServerWithToolRegistry({
      registerTool: vi.fn(),
    } as unknown as McpServer);
    const toolsetGroup = buildToolsetGroup(
      mockBacklog,
      mockHelper,
      ['space'],
      mockRegistry
    );
    registerTools(mockServer, toolsetGroup, {
      useFields: false,
      prefix: 'backlog.',
      maxTokens: 5000,
      useOrganization: false,
    });

    const calledToolNames = (mockServer.registerTool as Mock).mock.calls.map(
      (call) => call[0]
    );
    expect(calledToolNames).toEqual(
      expect.arrayContaining(spaceToolSet.tools.map((a) => `backlog.${a.name}`))
    );
  });

  it('applies prefix to dynamic tool names', () => {
    const mockServer = wrapServerWithToolRegistry({
      registerTool: vi.fn(),
    } as unknown as McpServer);
    const toolsetGroup = buildToolsetGroup(
      mockBacklog,
      mockHelper,
      ['issue'],
      mockRegistry
    );

    registerTools(mockServer, toolsetGroup, {
      useFields: false,
      prefix: 'backlog.',
      maxTokens: 5000,
      useOrganization: false,
    });

    const calledToolNames = (mockServer.registerTool as Mock).mock.calls.map(
      (call) => call[0]
    );
    expect(calledToolNames).toEqual(
      expect.arrayContaining(
        (issueToolSet.nativeContentTools ?? []).map(
          (tool) => `backlog.${tool.name}`
        )
      )
    );
  });

  it('enables all toolsets when "all" is specified', () => {
    const mockServer = wrapServerWithToolRegistry({
      registerTool: vi.fn(),
    } as unknown as McpServer);
    const toolsetGroup = buildToolsetGroup(
      mockBacklog,
      mockHelper,
      ['all'],
      mockRegistry
    );
    registerTools(mockServer, toolsetGroup, {
      useFields: false,
      maxTokens: 1000,
      prefix: '',
      useOrganization: false,
    });

    expect(mockServer.registerTool).toHaveBeenCalledTimes(
      toolsetGroup.toolsets.flatMap((a) => [
        ...a.tools,
        ...(a.nativeContentTools ?? []),
      ]).length
    );
  });

  it('registers dynamic MCP content tools with their enabled toolset', () => {
    const mockServer = wrapServerWithToolRegistry({
      registerTool: vi.fn(),
    } as unknown as McpServer);
    const toolsetGroup = buildToolsetGroup(
      mockBacklog,
      mockHelper,
      ['issue'],
      mockRegistry
    );

    registerTools(mockServer, toolsetGroup, {
      useFields: false,
      maxTokens: 1000,
      prefix: '',
      useOrganization: false,
    });

    const calledToolNames = (mockServer.registerTool as Mock).mock.calls.map(
      (call) => call[0]
    );
    expect(calledToolNames).toEqual(
      expect.arrayContaining(
        (issueToolSet.nativeContentTools ?? []).map((tool) => tool.name)
      )
    );
    expect(composeNativeContentToolHandler).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'get_issue_attachment' }),
      expect.objectContaining({ useOrganization: false })
    );
  });

  it('publishes the display title of every built-in tool independently of the prefix', () => {
    const registerTool = vi.fn();
    const server = wrapServerWithToolRegistry({
      registerTool,
    } as unknown as McpServer);
    const group = buildToolsetGroup(
      mockBacklog,
      mockHelper,
      ['all'],
      mockRegistry
    );
    group.toolsets.push(
      ...organizationTools(mockRegistry, mockHelper).toolsets
    );
    registerTools(server, group, {
      useFields: false,
      maxTokens: 1000,
      prefix: 'backlog.',
      useOrganization: true,
    });

    const titles = new Map(
      registerTool.mock.calls.map(([name, config]) => [name, config.title])
    );
    for (const set of group.toolsets) {
      for (const tool of [...set.tools, ...(set.nativeContentTools ?? [])]) {
        expect(tool.title, tool.name).toMatch(/\S/);
        expect(titles.get(`backlog.${tool.name}`), tool.name).toBe(tool.title);
      }
    }
    expect(titles.get('backlog.get_issue')).toBe('Get Issue');
    expect(titles.get('backlog.get_issue_attachment')).toBe(
      'Get Issue Attachment'
    );
    expect(titles.get('backlog.get_issue_context')).toBe('Get Issue Context');
    expect(titles.get('backlog.list_organizations')).toBe('List Organizations');
  });

  it('registers each tool with the annotations its name implies', () => {
    const mockServer = wrapServerWithToolRegistry({
      registerTool: vi.fn(),
    } as unknown as McpServer);
    const toolsetGroup = buildToolsetGroup(
      mockBacklog,
      mockHelper,
      ['issue'],
      mockRegistry
    );

    registerTools(mockServer, toolsetGroup, {
      useFields: false,
      maxTokens: 1000,
      // A prefix must not reach the hints: they describe the Backlog call, not
      // what the operator chose to call it.
      prefix: 'backlog.',
      useOrganization: false,
    });

    const annotationsByName = new Map(
      (mockServer.registerTool as Mock).mock.calls.map((call) => [
        call[0],
        call[1].annotations,
      ])
    );

    expect(annotationsByName.get('backlog.get_issue')).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
    });
    expect(annotationsByName.get('backlog.delete_issue')).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false,
    });
    // The native-content pipeline registers separately, so it is checked too.
    expect(annotationsByName.get('backlog.get_issue_attachment')).toMatchObject(
      { readOnlyHint: true, destructiveHint: false }
    );
  });

  it.each([
    { toolset: 'wiki', registered: false },
    { toolset: 'issue', registered: true },
    { toolset: 'all', registered: true },
  ])(
    'registers the read-only issue context tool according to the toolset ($toolset)',
    ({ toolset, registered }) => {
      const mockServer = wrapServerWithToolRegistry({
        registerTool: vi.fn(),
      } as unknown as McpServer);
      registerTools(
        mockServer,
        buildToolsetGroup(mockBacklog, mockHelper, [toolset], mockRegistry),
        {
          useFields: true,
          maxTokens: 1000,
          prefix: 'backlog.',
          useOrganization: false,
        }
      );

      const call = (mockServer.registerTool as Mock).mock.calls.find(
        ([name]) => name === 'backlog.get_issue_context'
      );
      if (registered) {
        expect(call?.[1].annotations).toEqual({
          readOnlyHint: true,
          destructiveHint: false,
          openWorldHint: false,
        });
      } else {
        expect(call).toBeUndefined();
      }
    }
  );

  it('advertises organization on dynamic MCP content tools in multi-org mode', () => {
    const mockServer = wrapServerWithToolRegistry({
      registerTool: vi.fn(),
    } as unknown as McpServer);
    const toolsetGroup = buildToolsetGroup(
      mockBacklog,
      mockHelper,
      ['issue'],
      mockRegistry
    );

    registerTools(mockServer, toolsetGroup, {
      useFields: false,
      maxTokens: 1000,
      prefix: '',
      useOrganization: true,
    });

    expect(composeNativeContentToolHandler).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'get_issue_attachment' }),
      expect.objectContaining({ useOrganization: true })
    );
  });
});
