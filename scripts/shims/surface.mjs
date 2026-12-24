/**
 * Patches for the command line library that both skills vendor. They take out `mcp --http`: it runs on Bun's own
 * server, and Claude Code starts a local MCP server over stdio.
 */
export const surfacePatches = [
  ['vendor/surface/cli.ts', 'import { serveHttp } from "./http.ts";\n', ''],
  [
    'vendor/surface/cli.ts',
    `      http: { type: "boolean" },
      host: { type: "string" },
      port: { type: "string" },
      path: { type: "string" },
      "token-env": { type: "string" },
`,
    '',
  ],
  [
    'vendor/surface/cli.ts',
    `  if (values.http !== true) {
    // The protocol stream: each line is a reply the handler has already redacted.
    await serveStdio(handler, { input: io.stdin(), write: io.out });
    return 0;
  }
  const tokenName = values["token-env"];
  if (tokenName === undefined)
    throw new SurfaceError(
      "usage",
      "mcp --http needs --token-env NAME",
      "name an environment variable that holds the bearer token clients must send",
    );
  const token = io.env[tokenName] ?? "";
  if (token === "") throw new SurfaceError("usage", \`$\${tokenName} is empty\`);
  const server = serveHttp(handler, {
    ...(values.host === undefined ? {} : { hostname: values.host }),
    ...(values.port === undefined ? {} : { port: Number(values.port) }),
    ...(values.path === undefined ? {} : { path: values.path }),
    token,
  });
  await say.err(
    \`\${surface.name} MCP server: \${server.url} (\${handler.tools.length} tools)\`,
  );
  await io.stopped();
  await server.stop();
  return 0;
`,
    `  await serveStdio(handler, { input: io.stdin(), write: io.out });
  return 0;
`,
  ],
  [
    'vendor/surface/help.ts',
    `mcp [--http --token-env NAME] [--host 127.0.0.1] [--port 0] [--path /mcp]\`,
    "                  [--read-only] [--only pattern,...] [--exclude pattern,...]",
    "",
    "stdio by default (one JSON-RPC message per line). --http serves Streamable HTTP and prints",
    "its URL on stderr. It is plain HTTP, so it serves loopback only and every request must carry",
    "\`Authorization: Bearer <the value of $NAME>\` (--token-env NAME is required with --http).",
`,
    `mcp [--read-only] [--only pattern,...] [--exclude pattern,...]\`,
    "",
    "Serves stdio (one JSON-RPC message per line).",
`,
  ],
]
