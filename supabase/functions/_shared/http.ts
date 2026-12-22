/** Small response helpers shared by the edge functions. Errors say what to do, never how the server failed. */
export const json = (body: unknown, status = 200, headers: HeadersInit = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

export const fail = (status: number, message: string): Response => json({ error: message }, status);

/** Log the detail for us; send a plain message to the caller. */
export function internal(where: string, err: unknown): Response {
  console.error(`[${where}]`, err);
  return fail(500, 'Something went wrong on our side. Please try again in a minute.');
}

export function env(name: string): string | undefined {
  const v = Deno.env.get(name);
  return v && v.trim() ? v : undefined;
}

/** Same-length constant-time comparison for shared secrets. */
export function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
