#!/usr/bin/env node
// Minimal moderator tool. Process and responsibilities: docs/MODERATION.md.
// Needs SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and MODERATOR_ID in the environment
// of a trusted computer. Every view and action is written to the audit history.
import { createClient } from '@supabase/supabase-js';

const usage = `Usage:
  npm run moderation -- list [open|escalated|closed]
  npm run moderation -- view <report id>
  npm run moderation -- hold <report id>       keep it: nothing of it is deleted until the hold is lifted.
      Child abuse material: hold FIRST. every action but "escalate" closes a report, and closed reports are deleted after 180 days.
  npm run moderation -- lift-hold <report id>  refused in the first year
  npm run moderation -- act <report id> <dismiss|warn|remove_letter|suspend|suspend_and_remove|escalate> "<note>"
  npm run moderation -- appeals
  npm run moderation -- decide <appeal id> <uphold|overturn>
      uphold keeps the restriction in place, overturn lifts it. "kind" in the list says
      whether it is a suspension or an age lock.`;

const [command, id, action, note = ''] = process.argv.slice(2);
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MODERATOR_ID } = process.env;

const calls = {
  list: () => ['mod_list_reports', { p_status: id ?? 'open' }],
  view: () => id && ['mod_view_report', { p_id: id, p_moderator: MODERATOR_ID }],
  hold: () => id && ['mod_set_legal_hold', { p_report_id: id, p_moderator: MODERATOR_ID, p_hold: true }],
  'lift-hold': () => id && ['mod_set_legal_hold', { p_report_id: id, p_moderator: MODERATOR_ID, p_hold: false }],
  act: () => id && action &&
    ['mod_act', { p_report_id: id, p_moderator: MODERATOR_ID, p_action: action, p_note: note }],
  appeals: () => ['mod_list_appeals', { p_moderator: MODERATOR_ID }],
  decide: () => id && ['uphold', 'overturn'].includes(action) &&
    ['mod_decide_appeal', { p_id: id, p_moderator: MODERATOR_ID, p_uphold: action === 'uphold' }],
};

const call = calls[command]?.();
if (!call) {
  console.error(usage);
  process.exit(2);
}
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !MODERATOR_ID) {
  console.error('Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and MODERATOR_ID first.');
  process.exit(2);
}
const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { data, error } = await client.rpc(...call);
if (error) {
  console.error(`Failed: ${error.message}`);
  process.exit(1);
}
console.log(JSON.stringify(data, null, 2));
