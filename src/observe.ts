/**
 * Optional error reports (Sentry) and privacy-friendly page counts (Plausible). Both are off unless the build
 * sets them, and neither sees who you are: usernames and game ids are scrubbed from every URL first.
 *
 *   VITE_SENTRY_DSN       = https://…@o….ingest.sentry.io/…    (error reports)
 *   VITE_PLAUSIBLE_SCRIPT = https://plausible.io/js/pa-….js    (the site-specific script from Plausible)
 */
const DSN = import.meta.env.VITE_SENTRY_DSN as string | undefined;
const PLAUSIBLE = import.meta.env.VITE_PLAUSIBLE_SCRIPT as string | undefined;

/** What this build sends, for the privacy page. */
export const OBSERVE = { errors: !!DSN, analytics: !!PLAUSIBLE };

/** Remove usernames, game ids and query strings from an app or chess-site URL. */
export function scrubUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return raw;
  }
  let path = u.pathname
    .replace(/(\/pub\/player\/)[^/]+/, '$1[user]')
    .replace(/(\/api\/games\/user\/)[^/?]+/, '$1[user]');
  const hash = u.hash
    .replace(/^#p\/.*$/, '#p')
    .replace(/^#games\/[^?]+.*$/, '#games/game')
    .replace(/\?.*$/, '');
  if (u.host === 'lichess.org' || u.host === 'api.chess.com') path = path.replace(/\?.*$/, '');
  return `${u.origin}${path}${hash}`;
}

interface PlausibleWindow {
  plausible?: ((...a: unknown[]) => void) & { q?: unknown[]; o?: unknown; init?: (o?: unknown) => void };
}

function startAnalytics(src: string) {
  const w = window as unknown as PlausibleWindow;
  // Plausible's own queue stub, so calls made before the script loads are kept
  const stub = ((...a: unknown[]) => { (stub.q ??= []).push(a); }) as NonNullable<PlausibleWindow['plausible']>;
  w.plausible = w.plausible ?? stub;
  w.plausible.init = w.plausible.init ?? ((o?: unknown) => { w.plausible!.o = o ?? {}; });
  w.plausible.init({
    hashBasedRouting: true,
    transformRequest: (payload: { u?: string; r?: string | null }) => ({
      ...payload, u: payload.u ? scrubUrl(payload.u) : payload.u, r: payload.r ? scrubUrl(payload.r) : payload.r,
    }),
  });
  const s = document.createElement('script');
  s.async = true;
  s.src = src;
  document.head.append(s);
}

async function startErrors(dsn: string) {
  const Sentry = await import('@sentry/browser');
  Sentry.init({
    dsn,
    // collect nothing about the person: no user fields, cookies, headers, bodies or query strings
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    tracesSampleRate: 0,
    beforeSend(event) {
      if (event.request?.url) event.request.url = scrubUrl(event.request.url);
      if (event.request) delete event.request.headers;
      delete event.user;
      return event;
    },
    beforeBreadcrumb(crumb) {
      const data = crumb.data as Record<string, unknown> | undefined;
      for (const k of ['url', 'from', 'to']) if (typeof data?.[k] === 'string') data[k] = scrubUrl(data[k] as string);
      if (crumb.category === 'console' || crumb.category === 'ui.input') return null;
      return crumb;
    },
  });
}

export function initObservability(): void {
  if (PLAUSIBLE) startAnalytics(PLAUSIBLE);
  if (DSN) void startErrors(DSN).catch((e) => console.warn('Error reporting could not start', e));
}

/** The funnel events we count. A fixed list, and props never carry a username, game id or anything personal. */
export type FunnelEvent = 'report_viewed' | 'today_viewed' | 'train_started' | 'session_completed' | 'pricing_viewed'
  | 'checkout_started' | 'pro_activated' | 'explain_more' | 'explain_limit' | 'scout_opened' | 'upsell_clicked'
  | 'palette_open';

export function track(event: FunnelEvent, props?: Record<string, string | number | boolean>): void {
  if (!PLAUSIBLE) return;
  try {
    (window as unknown as PlausibleWindow).plausible?.(event, props ? { props } : undefined);
  } catch (e) {
    console.warn('Analytics event dropped', e);
  }
}
