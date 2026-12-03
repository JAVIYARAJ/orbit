// One-time sign-in. Run it yourself in a terminal:
//   node mcp/login.mjs            (email + password)
//   node mcp/login.mjs --google   (browser sign-in)
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { makeClient } from './client.mjs';

const supabase = makeClient();

function ask(question, hidden = false) {
  let muted = false;
  const out = new Writable({ write(chunk, _e, done) { if (!muted) process.stdout.write(chunk); done(); } });
  const rl = createInterface({ input: process.stdin, output: out, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(answer.trim()); });
    muted = hidden;
  });
}

async function google() {
  const redirectTo = 'http://localhost:8765/callback';
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } });
  if (error) throw error;
  const code = await new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const u = new URL(req.url, redirectTo);
      if (u.pathname !== '/callback') { res.writeHead(404).end(); return; }
      const c = u.searchParams.get('code');
      res.end(c ? 'Signed in. You can close this tab.' : 'Sign-in failed. See the terminal.');
      server.close();
      c ? resolve(c) : reject(new Error(u.searchParams.get('error_description') || 'No code returned'));
    }).listen(8765, '127.0.0.1');
    console.log(`\nOpen this link in your browser:\n\n${data.url}\n`);
  });
  const result = await supabase.auth.exchangeCodeForSession(code);
  if (result.error) throw result.error;
  return result.data.user;
}

async function password() {
  const email = await ask('Orbit email: ');
  const pass = await ask('Password (hidden): ', true);
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: pass });
  if (error) throw error;
  return data.user;
}

try {
  const user = process.argv.includes('--google') ? await google() : await password();
  console.log(`Signed in as ${user.email}. The MCP server can now use Orbit.`);
  process.exit(0);
} catch (e) {
  console.error('Sign-in failed:', e.message);
  process.exit(1);
}
