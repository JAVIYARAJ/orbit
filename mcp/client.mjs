// Supabase client for the local MCP server. It signs in as you (never the
// service role key), so the database's access rules apply as in the web app.
import { createClient } from '@supabase/supabase-js';
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const DIR = join(homedir(), '.orbit-mcp');
const SESSION = join(DIR, 'session.json');
const ENV_FILE = new URL('../.env', import.meta.url);

const read = () => { try { return JSON.parse(readFileSync(SESSION, 'utf8')); } catch { return {}; } };
const write = (data) => {
  mkdirSync(DIR, { recursive: true, mode: 0o700 });
  writeFileSync(SESSION, JSON.stringify(data), { mode: 0o600 });
  chmodSync(SESSION, 0o600);
};
const storage = {
  getItem: (k) => read()[k] ?? null,
  setItem: (k, v) => write({ ...read(), [k]: v }),
  removeItem: (k) => { const d = read(); delete d[k]; write(d); },
};

export function makeClient() {
  const file = existsSync(ENV_FILE) ? parseEnv(readFileSync(ENV_FILE, 'utf8')) : {};
  const url = process.env.VITE_SUPABASE_URL || file.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY || file.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in the project .env file.');
  return createClient(url, key, {
    auth: { storage, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, flowType: 'pkce' },
  });
}
