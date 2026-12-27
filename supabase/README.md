# Supabase

This directory holds the local configuration for your Supabase project, along with the migrations, functions, and seed data you add over time. Commit it to version control, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.

## Pro: coach explanations and the free trial

- `explain-more` writes a short explanation of one move with Claude (`claude-opus-5-5`, low effort, server-side
  refusal fallbacks on). It needs `ANTHROPIC_API_KEY` set as a function secret:
  `npx supabase secrets set ANTHROPIC_API_KEY=...` (from a file or your shell, never a committed file), then
  `npx supabase db push` (adds `use_meter`) and `npx supabase functions deploy explain-more`.
  Without the key the function answers "Explanations aren't switched on yet." Metering: 3 a week free, 30 a day on
  Pro (`supabase/functions/_shared/explain.ts`). A refused or failed request gives its use back (`refund_meter`).
- `delete-account` deletes the signed-in user (body `{ "confirm": "DELETE" }`): it cancels any live Stripe
  subscription first, then deletes the auth user; every user table cascades. Deploy with
  `npx supabase functions deploy delete-account`. It refuses (503) rather than half-delete if a paying customer exists
  but `STRIPE_SECRET_KEY` is missing.
- `create-checkout` gives a 7-day trial to anyone who has never had a subscription. Set the Stripe prices to
  $6/month and $48/year (`STRIPE_PRICE_MONTH`, `STRIPE_PRICE_YEAR`) to match the pricing page.
