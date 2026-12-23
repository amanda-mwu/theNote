// Receives the result of a parental consent check from the chosen provider.
// The provider adapter must reduce its message to this signed shape:
//   { "consent_id": uuid, "provider_ref": string, "granted": boolean, "timestamp": unix seconds }
// Signature header: x-consent-signature = hex(HMAC-SHA256(secret, raw body)).
// Secrets (set with `supabase secrets set`): CONSENT_PROVIDER, CONSENT_WEBHOOK_SECRET.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { verifySignature } from './verify.ts';

const MAX_AGE_SECONDS = 300;
const reply = (status: number) => new Response(null, { status });

Deno.serve(async (request) => {
  if (request.method !== 'POST') return reply(405);

  const secret = Deno.env.get('CONSENT_WEBHOOK_SECRET');
  const provider = Deno.env.get('CONSENT_PROVIDER');
  if (!secret || !provider) return reply(503);

  const body = await request.text();
  if (body.length > 10_000) return reply(413);
  if (!(await verifySignature(secret, body, request.headers.get('x-consent-signature')))) return reply(401);

  let message: { consent_id?: unknown; provider_ref?: unknown; granted?: unknown; timestamp?: unknown };
  try {
    message = JSON.parse(body);
  } catch {
    return reply(400);
  }
  const { consent_id, provider_ref, granted, timestamp } = message ?? {};
  if (
    typeof consent_id !== 'string' || typeof provider_ref !== 'string' ||
    typeof granted !== 'boolean' || typeof timestamp !== 'number'
  ) return reply(400);
  if (Math.abs(Date.now() / 1000 - timestamp) > MAX_AGE_SECONDS) return reply(401);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const { error } = await admin.rpc('consent_record', {
    p_consent_id: consent_id,
    p_provider: provider,
    p_provider_ref: provider_ref,
    p_granted: granted,
  });
  if (error) {
    console.error('consent_record failed', error.code);
    return reply(error.message === 'not_found' ? 404 : 500);
  }
  return reply(204);
});
