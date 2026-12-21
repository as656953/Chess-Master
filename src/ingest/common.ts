export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export class UserNotFoundError extends Error {
  readonly username: string;
  readonly site: string;
  constructor(username: string, site: string) {
    super(`No ${site} player called “${username}”.`);
    this.name = 'UserNotFoundError';
    this.username = username;
    this.site = site;
  }
}

export class SiteError extends Error {
  readonly site: string;
  readonly status: number;
  constructor(site: string, status: number) {
    super(`${site} didn't answer (${status}). Try again in a minute.`);
    this.name = 'SiteError';
    this.site = site;
    this.status = status;
  }
}

const USERNAME = /^[A-Za-z0-9_-]{2,30}$/;

/** Validate at the boundary: usernames go into URLs. */
export function checkUsername(name: string): string {
  const n = name.trim();
  if (!USERNAME.test(n)) throw new Error('That doesn’t look like a username: use 2–30 letters, numbers, _ or -.');
  return n;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET with a couple of polite retries on 429 / 5xx. */
export async function getWithRetry(fetcher: Fetcher, url: string, init?: RequestInit, tries = 3): Promise<Response> {
  let res: Response | null = null;
  for (let i = 0; i < tries; i++) {
    res = await fetcher(url, init);
    if (res.status !== 429 && res.status < 500) return res;
    await sleep(1000 * 2 ** i);
  }
  return res as Response;
}
