// Runs e2e/accounts.spec.ts against the local Supabase stack. URL and keys come from `supabase status`
// into the environment only (never a file or a command line); the build reads the VITE_ ones.
import { execFileSync, spawnSync } from 'node:child_process';

const s = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8' }));
const env = {
  ...process.env,
  VITE_SUPABASE_URL: s.API_URL,
  VITE_SUPABASE_ANON_KEY: s.ANON_KEY,
  SUPABASE_URL: s.API_URL,
  SUPABASE_SERVICE_ROLE_KEY: s.SERVICE_ROLE_KEY,
  MAILPIT_URL: s.MAILPIT_URL,
};
const r = spawnSync('npx', ['playwright', 'test', '--config', 'playwright.accounts.config.ts'], { stdio: 'inherit', env });
process.exit(r.status ?? 1);
