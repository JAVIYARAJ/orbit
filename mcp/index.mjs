#!/usr/bin/env node
// Local MCP server for Orbit, speaking JSON-RPC over stdin/stdout.
// stdout carries the protocol only; log with console.error.
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { makeClient } from './client.mjs';
import { createTools } from './tools.mjs';

export async function handle(msg, getTools) {
  const { id, method, params = {} } = msg;
  if (id === undefined) return null; // notification
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  if (method === 'initialize') {
    return ok({ protocolVersion: params.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'orbit', version: '1.0.0' } });
  }
  if (method === 'ping') return ok({});
  if (method === 'tools/list') {
    return ok({ tools: createTools(null).map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
  }
  if (method === 'tools/call') {
    try {
      const tool = getTools().find((t) => t.name === params.name);
      if (!tool) throw new Error(`Unknown tool ${params.name}`);
      const args = params.arguments || {};
      const missing = (tool.inputSchema.required || []).filter((k) => args[k] === undefined || args[k] === '');
      if (missing.length) throw new Error(`Missing: ${missing.join(', ')}`);
      return ok({ content: [{ type: 'text', text: JSON.stringify(await tool.run(args), null, 2) }] });
    } catch (e) {
      return ok({ content: [{ type: 'text', text: e.message }], isError: true });
    }
  }
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  let tools;
  const getTools = () => (tools ??= createTools(makeClient()));
  createInterface({ input: process.stdin }).on('line', async (line) => {
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    const reply = await handle(msg, getTools);
    if (reply) process.stdout.write(JSON.stringify(reply) + '\n');
  });
}
