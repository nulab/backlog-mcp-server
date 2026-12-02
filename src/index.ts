#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { default as env } from 'env-var';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { getBacklogOAuthConfig } from './auth/backlogOAuthConfig.js';
import { createTokenStore } from './auth/tokenStore.js';
import { createDescriptionHelper } from './createDescriptionHelper.js';
import { loadDescriptionOverrides } from './loadDescriptionOverrides.js';
import { createBacklogMcpServer } from './createBacklogMcpServer.js';
import { runHttpMcpServer } from './httpMcpServer.js';
import { reportUnknownOverrideKeys } from './reportUnknownOverrideKeys.js';
import {
  createBacklogClientRegistry,
  createOAuthBacklogClientRegistry,
  createTokenPassthroughBacklogClientRegistry,
} from './utils/backlogClientRegistry.js';
import { logger } from './utils/logger.js';
import { buildToolsetGroup } from './utils/toolsetUtils.js';
import packageJson from '../package.json' with { type: 'json' };

const { version } = packageJson;

// Swallow SIGPIPE and stdout/stderr EPIPE so the process doesn't crash when a
// client disconnects mid-stream. Node.js emits EPIPE as both a Unix signal and
// as an error event on stdout/stderr streams — both must be handled.
process.on('SIGPIPE', () => {});
process.stdout.on('error', (err) => {
  if (!('code' in err) || err.code !== 'EPIPE') throw err;
});
process.stderr.on('error', (err) => {
  if (!('code' in err) || err.code !== 'EPIPE') throw err;
});

process.on('uncaughtException', (error) => {
  logger.error({ err: error }, 'Uncaught exception');
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled rejection');
  process.exit(1);
});

try {
  process.loadEnvFile();
} catch {
  // .env file is optional
}

const oauthConfig = getBacklogOAuthConfig();

const argv = yargs(hideBin(process.argv))
  .option('transport', {
    type: 'string',
    choices: ['stdio', 'http'] as const,
    describe: 'MCP transport: stdio (default) or Streamable HTTP',
    default:
      env.get('MCP_TRANSPORT').default('stdio').asString().toLowerCase() ===
      'http'
        ? 'http'
        : 'stdio',
  })
  .option('http-host', {
    type: 'string',
    describe: 'Host to bind for HTTP transport',
    default: env.get('MCP_HTTP_HOST').default('127.0.0.1').asString(),
  })
  .option('http-port', {
    type: 'number',
    describe: 'Port for HTTP transport',
    default: env.get('MCP_HTTP_PORT').default(3333).asPortNumber(),
  })
  .option('http-path', {
    type: 'string',
    describe: 'URL path for MCP endpoint (must start with /)',
    default: env.get('MCP_HTTP_PATH').default('/mcp').asString(),
  })
  .option('http-json-response', {
    type: 'boolean',
    describe:
      'Prefer JSON responses over SSE streams when supported (Streamable HTTP)',
    default: env.get('MCP_HTTP_JSON_RESPONSE').default('false').asBool(),
  })
  .option('http-allowed-hosts', {
    type: 'string',
    describe:
      'Comma-separated allowed Host header values when binding to all interfaces (recommended with 0.0.0.0)',
    default: env.get('MCP_HTTP_ALLOWED_HOSTS').default('').asString(),
  })
  .option('http-allowed-origins', {
    type: 'string',
    describe:
      'Comma-separated allowed Origin header hostnames for browser-based clients. Defaults to the localhost set on a loopback bind, and to no Origin check otherwise',
    default: env.get('MCP_HTTP_ALLOWED_ORIGINS').default('').asString(),
  })
  .option('backlog-token-passthrough', {
    type: 'boolean',
    describe:
      "HTTP only. Use the Backlog access token from each request (Authorization: Bearer) and the space from X-Backlog-Host, falling back to BACKLOG_DOMAIN. For running behind a gateway that holds each user's Backlog OAuth grant",
    default: env.get('BACKLOG_TOKEN_PASSTHROUGH').default('false').asBool(),
  })
  .option('max-tokens', {
    type: 'number',
    describe: 'Maximum number of tokens allowed in the response',
    default: env.get('MAX_TOKENS').default('50000').asIntPositive(),
  })
  .option('optimize-response', {
    type: 'boolean',
    describe:
      'Enable GraphQL-style response optimization to include only requested fields',
    default: env.get('OPTIMIZE_RESPONSE').default('false').asBool(),
  })
  .option('prefix', {
    type: 'string',
    describe: 'Optional string prefix to prepend to all generated outputs',
    default: env.get('PREFIX').default('').asString(),
  })
  .option('export-descriptions', {
    type: 'boolean',
    // Deprecated alias. yargs ignores unknown flags, so dropping it would not fail loudly:
    // the process would start a server and the caller would see a hang.
    alias: 'export-translations',
    describe: 'Export tool and parameter descriptions and exit',
    default: false,
  })
  .option('enable-toolsets', {
    type: 'array',
    describe: `Specify which toolsets to enable. Defaults to 'all'.
Available toolsets:
  - space:       Tools for managing Backlog space settings and general information
  - project:     Tools for managing projects, categories, custom fields, and issue types
  - issue:       Tools for managing issues and their comments
  - wiki:        Tools for managing wiki pages
  - git:         Tools for managing Git repositories and pull requests
  - notifications: Tools for managing user notifications`,
    default: env.get('ENABLE_TOOLSETS').default('all').asArray(','),
  })
  .parseSync();

// Only the raw arguments show which spelling was typed. Written to stderr directly: `logger`
// drops anything below `error` in production, and stdout carries the JSON-RPC stream.
if (
  hideBin(process.argv).some(
    (arg) => arg.split('=')[0] === '--export-translations'
  )
) {
  process.stderr.write(
    '--export-translations is deprecated and will be removed in a future release. Use --export-descriptions.\n'
  );
}

const tokenPassthrough = argv.backlogTokenPassthrough;

if (tokenPassthrough && oauthConfig) {
  throw new Error(
    'BACKLOG_TOKEN_PASSTHROUGH cannot be combined with BACKLOG_OAUTH_CLIENT_ID.'
  );
}
if (tokenPassthrough && argv.transport !== 'http' && !argv.exportDescriptions) {
  throw new Error('BACKLOG_TOKEN_PASSTHROUGH requires the HTTP transport.');
}

const clientRegistry = tokenPassthrough
  ? createTokenPassthroughBacklogClientRegistry()
  : oauthConfig
    ? createOAuthBacklogClientRegistry(oauthConfig.backlogDomain)
    : createBacklogClientRegistry();
const backlog = clientRegistry.createScopedClient();

const tokenStore = oauthConfig ? createTokenStore() : undefined;
let cleanupTimer: ReturnType<typeof setInterval> | undefined;
if (tokenStore) {
  cleanupTimer = setInterval(() => tokenStore.cleanup(), 5 * 60 * 1000);
  cleanupTimer.unref();
}

const useFields = argv.optimizeResponse;

const descriptionOverrides = loadDescriptionOverrides();
const descriptionHelper = createDescriptionHelper(descriptionOverrides);

const maxTokens = argv.maxTokens;
const prefix = argv.prefix;
const enabledToolsets = argv.enableToolsets as string[];

const mcpOption = {
  useFields: useFields,
  maxTokens,
  prefix,
  useOrganization: clientRegistry.isMultiOrganization,
};

// Shared by every server the factory produces so the tool tree is not rebuilt per request.
const sharedToolsetGroup = buildToolsetGroup(
  backlog,
  descriptionHelper,
  enabledToolsets,
  clientRegistry
);

reportUnknownOverrideKeys({
  overrides: descriptionOverrides,
  version,
  backlog,
  clientRegistry,
  mcpOption,
});

const createServer = () =>
  createBacklogMcpServer({
    version,
    useFields,
    backlog,
    clientRegistry,
    descriptionHelper,
    enabledToolsets,
    mcpOption,
    toolsetGroup: sharedToolsetGroup,
  });

if (argv.exportDescriptions) {
  // Description keys are recorded only once a tool is created, so build a server with
  // every toolset enabled first or the dump is empty.
  createBacklogMcpServer({
    version,
    useFields,
    backlog,
    clientRegistry,
    descriptionHelper,
    enabledToolsets: ['all'],
    mcpOption,
  });
  const data = descriptionHelper.dump();
  // eslint-disable-next-line no-console
  console.log(JSON.stringify(data, null, 2));
  process.exit(0);
}

function normalizeHttpPath(p: string): string {
  if (!p.startsWith('/')) {
    return `/${p}`;
  }
  return p;
}

async function main() {
  if (oauthConfig && argv.transport === 'stdio') {
    logger.warn(
      'OAuth is configured but transport is stdio. OAuth is only available with HTTP transport.'
    );
  }

  if (argv.transport === 'http') {
    const httpPath = normalizeHttpPath(argv.httpPath);
    const parseHostList = (raw?: string): string[] | undefined =>
      raw && raw.trim().length > 0
        ? raw
            .split(',')
            .map((h) => h.trim())
            .filter(Boolean)
        : undefined;

    const allowedHosts = parseHostList(argv.httpAllowedHosts);
    const allowedOrigins = parseHostList(argv.httpAllowedOrigins);

    const { shutdown } = await runHttpMcpServer({
      host: argv.httpHost,
      port: argv.httpPort,
      path: httpPath,
      version,
      enableJsonResponse: argv.httpJsonResponse,
      allowedHosts,
      allowedOrigins,
      createServer,
      oauthConfig,
      tokenStore,
      tokenPassthrough: tokenPassthrough
        ? { defaultHost: process.env.BACKLOG_DOMAIN }
        : undefined,
    });

    process.once('SIGINT', () => {
      void shutdown()
        .catch((err) => logger.error({ err }, 'Error during shutdown'))
        .finally(() => process.exit(0));
    });
    process.once('SIGTERM', () => {
      void shutdown()
        .catch((err) => logger.error({ err }, 'Error during shutdown'))
        .finally(() => process.exit(0));
    });

    logger.info(
      {
        transport: 'http',
        host: argv.httpHost,
        port: argv.httpPort,
        path: httpPath,
        oauth: !!oauthConfig,
        tokenPassthrough,
      },
      oauthConfig
        ? 'Backlog MCP Server listening (Streamable HTTP + OAuth)'
        : tokenPassthrough
          ? 'Backlog MCP Server listening (Streamable HTTP + token passthrough)'
          : 'Backlog MCP Server listening (Streamable HTTP)'
    );
    return;
  }

  // serveStdio owns the era decision for the connection: it pins one instance
  // from the factory, serving both 2026-07-28 and 2025-era clients.
  serveStdio(createServer, {
    onerror: (err) => logger.error({ err }, 'MCP stdio error'),
  });
  logger.info('Backlog MCP Server running on stdio');
}

main().catch((error) => {
  logger.error({ err: error }, 'Fatal error in main()');
  process.exit(1);
});
