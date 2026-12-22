// Runs tests/backend.integration.test.ts against the local Supabase stack, reading its URL and keys from
// `supabase status` so no key is ever written to a file or passed on a command line.
import { execFileSync, spawnSync } from 'node:child_process';

const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8' }));
const env = {
  ...process.env,
  SUPABASE_URL: status.API_URL,
  SUPABASE_ANON_KEY: status.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
};
const r = spawnSync('npx', ['vitest', 'run', 'tests/backend.integration.test.ts'], { stdio: 'inherit', env });
process.exit(r.status ?? 1);
