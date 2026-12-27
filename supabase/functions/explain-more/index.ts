/**
 * "Explain more": a short coach's explanation of one move, written by Claude from our own engine line and board
 * facts. Signed-in users only. Metered: 3 a week free, 30 a day on Pro.
 */
import { withSupabase } from 'npm:@supabase/server@1';
import Anthropic from 'npm:@anthropic-ai/sdk@^1.25';
import { env, fail, internal, json } from '../_shared/http.ts';
import { buildPrompt, meterFor, parseExplainInput, SYSTEM_PROMPT } from '../_shared/explain.ts';

const MODEL = 'claude-opus-5-5';

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return fail(405, 'Use POST.');
    const user = ctx.userClaims!;
    if (!env('ANTHROPIC_API_KEY')) return fail(503, 'Explanations aren’t switched on yet.');

    let input;
    try {
      input = parseExplainInput(await req.json());
    } catch {
      input = null;
    }
    if (!input) return fail(400, 'That position can’t be explained. Reload the game and try again.');

    const pro = await ctx.supabaseAdmin.rpc('is_pro', { uid: user.id });
    if (pro.error) return internal('explain:pro', pro.error);
    const meter = meterFor(!!pro.data);
    const left = await ctx.supabaseAdmin.rpc('use_meter', { p_user: user.id, p_bucket: meter.bucket, p_max: meter.max, p_window: meter.window });
    if (left.error) return internal('explain:meter', left.error);
    if (left.data < 0) {
      return json({ error: pro.data ? 'That’s today’s explanations used. More tomorrow.' : 'That’s this week’s free explanations used.', limit: true, pro: !!pro.data }, 429);
    }

    // only a delivered explanation counts: give the use back on a refusal or a failure
    const refund = async () => {
      const r = await ctx.supabaseAdmin.rpc('refund_meter', { p_user: user.id, p_bucket: meter.bucket });
      if (r.error) console.error('[explain:refund]', r.error);
    };

    try {
      const client = new Anthropic(); // reads ANTHROPIC_API_KEY
      const res = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 4000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low' },
        cache_control: { type: 'ephemeral' },
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: buildPrompt(input) }],
      });
      if (res.stop_reason === 'refusal') {
        await refund();
        return fail(422, 'No explanation for this one. Try another moment.');
      }
      const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim();
      if (!text) {
        await refund();
        return internal('explain:empty', res.stop_reason);
      }
      return json({ text, left: left.data, max: meter.max, pro: !!pro.data });
    } catch (e) {
      await refund();
      if (e instanceof Anthropic.RateLimitError) return fail(503, 'Explanations are busy right now. Try again in a minute.');
      return internal('explain:claude', e);
    }
  }),
};
