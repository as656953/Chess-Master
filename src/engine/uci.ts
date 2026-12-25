/** Minimal UCI client. Works with any transport: a browser Worker or a Node child process. */

export interface Transport {
  send(cmd: string): void;
  onLine(cb: (line: string) => void): void;
  terminate(): void;
}

/** Score from the side to move's point of view. Exactly one of cp / mate is set. */
export interface Eval {
  cp: number | null;
  mate: number | null;
  /** principal variation in UCI notation (e2e4, e7e8q) */
  pv: string[];
  depth: number;
}

export interface Analyzer {
  analyse(fen: string, depth: number): Promise<Eval>;
  /** Top `n` lines, best first (MultiPV). Optional: fakes in tests may leave it out. */
  analyseMulti?(fen: string, depth: number, n: number): Promise<Eval[]>;
}

export class UciEngine implements Analyzer {
  private waiters: { test: (l: string) => boolean; resolve: (l: string) => void; reject: (e: Error) => void }[] = [];
  private dead = false;
  /** a search that hasn't answered in this long is treated as failed (worker crash, lost message) */
  static TIMEOUT_MS = 60_000;
  private lastInfo: Eval | null = null;
  /** collects every line's latest info while a MultiPV search runs */
  private multi: Map<number, Eval> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private ready: Promise<void> | null = null;

  private readonly t: Transport;

  constructor(t: Transport) {
    this.t = t;
    t.onLine((raw) => {
      for (const line of raw.split('\n')) this.onLine(line.trim());
    });
  }

  private onLine(line: string) {
    if (!line) return;
    if (line.startsWith('info') && line.includes(' pv ')) {
      const info = parseInfo(line);
      if (info) this.lastInfo = info;
      if (this.multi) {
        const m = parseMultiInfo(line);
        if (m) this.multi.set(m.k, m.ev);
      }
    }
    const i = this.waiters.findIndex((w) => w.test(line));
    if (i >= 0) this.waiters.splice(i, 1)[0].resolve(line);
  }

  private waitFor(test: (l: string) => boolean, timeoutMs = UciEngine.TIMEOUT_MS): Promise<string> {
    if (this.dead) return Promise.reject(new Error('Engine stopped'));
    return new Promise((resolve, reject) => {
      const entry = {
        test,
        resolve: (l: string) => { clearTimeout(timer); resolve(l); },
        reject: (e: Error) => { clearTimeout(timer); reject(e); },
      };
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== entry);
        reject(new Error('Engine timed out'));
      }, timeoutMs);
      this.waiters.push(entry);
    });
  }

  init(): Promise<void> {
    this.ready ??= (async () => {
      const ok = this.waitFor((l) => l === 'uciok');
      this.t.send('uci');
      await ok;
      this.t.send('setoption name Hash value 32');
      const ready = this.waitFor((l) => l === 'readyok');
      this.t.send('isready');
      await ready;
    })();
    return this.ready;
  }

  /** Depth-limited search. Calls are serialized; the engine handles one position at a time. */
  analyse(fen: string, depth: number): Promise<Eval> {
    const run = async (): Promise<Eval> => {
      await this.init();
      this.lastInfo = null;
      const done = this.waitFor((l) => l.startsWith('bestmove'));
      this.t.send(`position fen ${fen}`);
      this.t.send(`go depth ${depth}`);
      const best = await done;
      const info = this.lastInfo as Eval | null;
      if (info) return info;
      // No info line (e.g. game already over): bestmove (none)
      const mv = best.split(/\s+/)[1];
      return { cp: 0, mate: null, pv: mv && mv !== '(none)' ? [mv] : [], depth: 0 };
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  /** Top-`n` search: one MultiPV run, then MultiPV goes back to 1 so `analyse` is unaffected. */
  analyseMulti(fen: string, depth: number, n: number): Promise<Eval[]> {
    const run = async (): Promise<Eval[]> => {
      await this.init();
      this.t.send(`setoption name MultiPV value ${n}`);
      this.multi = new Map();
      try {
        const done = this.waitFor((l) => l.startsWith('bestmove'));
        this.t.send(`position fen ${fen}`);
        this.t.send(`go depth ${depth}`);
        await done;
        return [...this.multi.entries()].sort((a, b) => a[0] - b[0]).map(([, ev]) => ev);
      } catch (e) {
        // timed out mid-search: stop it and swallow its late bestmove, so it can't answer the next queued search
        if (!this.dead) {
          const late = this.waitFor((l) => l.startsWith('bestmove'), 5000).catch(() => undefined);
          this.t.send('stop');
          await late;
        }
        throw e;
      } finally {
        this.multi = null;
        if (!this.dead) this.t.send('setoption name MultiPV value 1');
      }
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  /** Set a UCI option (e.g. UCI_LimitStrength / UCI_Elo for sparring). Queued like searches. */
  setOption(name: string, value: string | number | boolean): Promise<void> {
    const run = async () => {
      await this.init();
      this.t.send(`setoption name ${name} value ${value}`);
      const ready = this.waitFor((l) => l === 'readyok');
      this.t.send('isready');
      await ready;
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  /** Play mode: the engine's move after thinking `movetimeMs`. */
  bestMove(fen: string, movetimeMs: number): Promise<string | null> {
    const run = async (): Promise<string | null> => {
      await this.init();
      const done = this.waitFor((l) => l.startsWith('bestmove'));
      this.t.send(`position fen ${fen}`);
      this.t.send(`go movetime ${movetimeMs}`);
      const mv = (await done).split(/\s+/)[1];
      return mv && mv !== '(none)' ? mv : null;
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  /**
   * Ask the running search to finish now: it resolves with what it has found so far. Harmless when idle (the
   * engine ignores it), and a search still waiting in the queue isn't affected.
   */
  stop(): void {
    if (!this.dead) this.t.send('stop');
  }

  /** Stop the worker; every pending and future call rejects instead of hanging. */
  terminate() {
    if (this.dead) return;
    this.dead = true;
    try { this.t.send('quit'); } catch { /* engine already gone */ }
    this.t.terminate();
    const pending = this.waiters;
    this.waiters = [];
    pending.forEach((w) => w.reject(new Error('Engine stopped')));
  }

  get stopped(): boolean {
    return this.dead;
  }
}

/** Parse "info depth 12 ... score cp 34 ... pv e2e4 e7e5". Ignores bound-only and non-primary lines. */
export function parseInfo(line: string): Eval | null {
  if (/\bmultipv (\d+)/.exec(line)?.[1] && !/\bmultipv 1\b/.test(line)) return null;
  if (/\b(lowerbound|upperbound)\b/.test(line)) return null;
  const depth = Number(/\bdepth (\d+)/.exec(line)?.[1] ?? 0);
  const cp = /\bscore cp (-?\d+)/.exec(line);
  const mate = /\bscore mate (-?\d+)/.exec(line);
  const pv = line.split(' pv ')[1]?.trim().split(/\s+/) ?? [];
  if (!cp && !mate) return null;
  return { cp: cp ? Number(cp[1]) : null, mate: mate ? Number(mate[1]) : null, pv, depth };
}

/** Like parseInfo, but keeps every MultiPV line, tagged with its index (1 = best). */
export function parseMultiInfo(line: string): { k: number; ev: Eval } | null {
  if (/\b(lowerbound|upperbound)\b/.test(line)) return null;
  const k = Number(/\bmultipv (\d+)/.exec(line)?.[1] ?? 1);
  const depth = Number(/\bdepth (\d+)/.exec(line)?.[1] ?? 0);
  const cp = /\bscore cp (-?\d+)/.exec(line);
  const mate = /\bscore mate (-?\d+)/.exec(line);
  const pv = line.split(' pv ')[1]?.trim().split(/\s+/) ?? [];
  if (!cp && !mate) return null;
  return { k, ev: { cp: cp ? Number(cp[1]) : null, mate: mate ? Number(mate[1]) : null, pv, depth } };
}
