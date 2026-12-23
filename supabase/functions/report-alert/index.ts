// Tells a person that a report about a child at risk, a threat or self-harm is waiting. Called by a database webhook on
// inserts into private.report_alerts, never the reports table (set up in docs/DEPLOYMENT.md). Sends no letter text and no names.
// Secrets: ALERT_TOKEN (shared with the webhook), ALERT_WEBHOOK_URL (chat or paging tool of the owner).
Deno.serve(async (request) => {
  const token = Deno.env.get('ALERT_TOKEN');
  const target = Deno.env.get('ALERT_WEBHOOK_URL');
  if (!token || !target) return new Response(null, { status: 503 });
  if (request.headers.get('authorization') !== `Bearer ${token}`) return new Response(null, { status: 401 });

  const record = (await request.json().catch(() => null))?.record;
  if (!record?.id) return new Response(null, { status: 400 });
  const kind = { child_safety: 'child safety', threat: 'threat', self_harm: 'self-harm' }[record.reason as string];
  if (!kind) return new Response(null, { status: 204 });

  const response = await fetch(target, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: `The Note: urgent ${kind} report ${record.id} needs review now.` }),
  });
  // A failed alert must be retried and noticed, so pass the failure on.
  return new Response(null, { status: response.ok ? 204 : 502 });
});
