import { UciEngine, type Transport } from './uci';

/** Stockfish 19 lite, single-threaded: runs on any static host, no cross-origin isolation needed. */
const ENGINE_URL = `${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`;

export function workerTransport(): Transport {
  const worker = new Worker(ENGINE_URL);
  const listeners: ((l: string) => void)[] = [];
  worker.onmessage = (e: MessageEvent) => {
    if (typeof e.data === 'string') listeners.forEach((f) => f(e.data));
  };
  worker.onerror = (e) => console.error('Engine worker error', e);
  return {
    send: (c) => worker.postMessage(c),
    onLine: (f) => listeners.push(f),
    terminate: () => worker.terminate(),
  };
}

export function createBrowserEngine(): UciEngine {
  return new UciEngine(workerTransport());
}
