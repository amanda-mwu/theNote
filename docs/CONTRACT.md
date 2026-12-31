# Shared contract (server ⇄ app)

The single agreement between `supabase/` and `src/`. Change it here first.
Constants live in `src/domain/`; a parity test compares them with the database.

## Rules that shape everything
- The app never writes tables. All writes go through `public` functions (`SECURITY DEFINER`, fixed `search_path`).
  Reads use `SECURITY INVOKER` functions over tables protected by row-level security. Everything else is denied.
- Every function resolves the caller with one helper that fails closed unless: there is a user id, the token's
  `session_id` still exists in `auth.sessions`, and (except where noted) the profile is `active`.
  One function has no caller: `mailbox_look`, for visitors, by a key (see "The key of the iPhone's mailbox").
- Errors: `raise exception '<code>'`, sqlstate `P0001`. Codes: `src/domain/errors.ts`. Messages never contain content.
- A sender can never learn whether a letter was opened, saved, drafted, archived, deleted or reported,
  nor that a request was declined, or that they were blocked (it looks the same as a removed connection).
  One exception: a letter that a moderator removes also leaves the writer's mailbox, so they can guess that it was reported.
- Text is trimmed at the ends, NFC normalised and counted in Unicode code points on both sides.
- **Words only.** The app takes control characters and place holders of embedded objects out (`cleanText`); the server refuses them. Both refuse common data URLs
  (`data:image/png;base64,…`; image, audio, video, font, model, application, text), not every way to write a file as text: the app says `text_only`, the server `invalid_input`. Tab, line breaks, every script and emoji stay, and so does text that only mentions
  `data:`. Limits in bytes follow from those in characters (at most four each): 6,000 for a note; a patch has 8,192. Before trimming and joining, a text may have 6,000 characters, enough for the longest one taken apart.
- A call the database undid because of a deadlock answers HTTP 500 with `code: "40P01"`. Nothing of it happened. The app makes the same call again, at most twice, after a
  random pause of 50–250 ms.
- Timestamps are ISO 8601 UTC. Ids of letters are UUIDs made by the client; they are the idempotency keys.

## Ages
Input is birth month `YYYY-MM`; the exact birthday is never asked for or stored. A person counts as having a birthday
on the first day of the month after their birth month. Only `age_band` and `band_changes_on` are stored.

| Band | Ages | Connect by Note ID | Connect by invitation | Extra |
|---|---|---|---|---|
| (none) | under 12 | – | – | `age_ineligible`, no account |
| `child` | 12 | no Note ID, cannot look up | guardian approves every connection | guardian enrolment and current consent required |
| `teen` | 13–17 | no Note ID, cannot look up | yes; sees `other_is_adult` before accepting | |
| `adult` | 18+ | yes, can turn lookup off | yes | |

`child` becomes `teen` and `teen` becomes `adult` automatically when `band_changes_on` passes (checked in `sync_account`).

## Functions callable by a signed-in user

Account
- `my_status() → {state, min_app_version}`; works without a profile. An app older than `min_app_version` (`1.2.3`) asks for an update. `state`: `needs_profile | child_enrolled | active | consent_required | suspended`.
  `child_enrolled` means a guardian enrolled this verified email; also returns `display_name` suggestion.
- `create_profile(p_display_name, p_avatar, p_birth_month, p_terms_version) → account`
- `discard_signup()`: deletes the auth user only when it has no profile.
- `update_profile(p_display_name, p_avatar)`; `rotate_note_id() → {note_id}`; `set_note_id_lookup(p_enabled)`
- `set_preferences(p_patch jsonb)`: keys `theme, stationery, envelope, seal, animations, haptics, celebrations`. Any other key, also `stamp`, is `invalid_input`.
- `list_sessions() → [{id, created_at, last_used_at, user_agent, current}]`; `revoke_session(p_session_id)`; `revoke_other_sessions()`
- `export_my_data() → jsonb`; `delete_my_account()`: both need a sign-in code verified within 10 minutes (token `amr`), else `reauth_required`.

Sync
- `sync_account() → account`: full snapshot, small:
  `{profile:{id, display_name, avatar, age_band, status, note_id, note_id_lookup, created_at}, preferences:{…},
    connections:[Connection], requests_in:[RequestIn], requests_out:[RequestOut], invitations:[Invitation],
    blocked:[{user_id, display_name, avatar, blocked_at}],
    guardian:null|{display_name, sharing_enabled},
    children:[Child], reports:[{id, created_at, status}]}`
- `sync_letters(p_cursor text, p_limit int=200) → {letters:[Letter], removed:[uuid], cursor, has_more}`; a cursor the server doesn't know gives `invalid_input`, and the app starts again from the beginning:
  incremental, gap-free under concurrent commits; `null` cursor means from the beginning. Opaque cursor.

Types
- Connection `{id, user_id, display_name, avatar, active, created_at, nickname, label, label_custom, color, favorite, muted, stationery}`.
  Ended connections stay (`active:false`) while the caller still has letters with that person.
- RequestIn `{id, display_name, avatar, created_at, other_is_adult}` (`other_is_adult` is non-null only for minors).
- RequestOut `{id, hint, created_at, expires_at}`: `hint` is the text the caller typed or "Invitation". Declined, blocked,
  unknown and ineligible targets all look like a pending request until it expires (30 days).
- Invitation `{id, created_at, expires_at}` (the code itself is only returned once, on creation; only a hash is stored).
- Letter `{id, kind:'note'|'question', mine, other_id, body, stationery, envelope, stamp, seal, sent_at,
   answer:null|{body, stationery, answered_at}, opened_at, favorite, archived, later}`. State fields are the caller's own.
- Child `{enrollment_id, child_id|null, display_name, status:'invited'|'active'|'consent_revoked', sharing_enabled,
   connections:[{id, display_name, avatar}], pending:[{id, display_name, avatar, created_at, other_is_adult}]}`

Letters
- `send_letter(p_id, p_kind, p_connection_id, p_body, p_stationery, p_envelope, p_stamp, p_seal) → {letter}`.
  Same id and same caller again returns the stored letter with its first text and stamp; a different caller gets `invalid_input`.
  Requires an active connection now, no block. The app picks `p_stamp` from its own designs; the server takes any it knows, from everybody, else
  `invalid_input`, and never changes it afterwards. Nothing is counted or earned.
- `send_answer(p_letter_id, p_body, p_stationery) → {letter}`. Only the recipient of a question, only while connected, exactly one
  answer. Same body again returns it; a different body returns `already_answered`.
- `set_letter_state(p_letter_id, p_patch jsonb)`: `opened, favorite, archived, later, deleted`. `opened` and `deleted` only go to true.
  When both people have deleted their copy the letter is purged.

People
- `request_by_note_id(p_note_id) → {ok:true}`: adults only; the same reply whatever the target.
- `create_invitation() → {id, code, expires_at}`: 10 characters from the Note ID alphabet, one use, 7 days. `revoke_invitation(p_id)`
- `redeem_invitation(p_code) → {ok:true}`: creates a request the inviter must accept. Bad, used and expired codes all give `invalid_code`.
- `accept_request(p_id) → {ok, needs_guardian}`, `decline_request(p_id)`, `cancel_request(p_id)`. When either side is a `child`, acceptance only takes
  effect after that child's guardian approves.
- `remove_connection(p_id)`, `set_connection_prefs(p_id, p_patch jsonb)` keys `nickname, label, label_custom, color, favorite, muted, stationery`.
- `block_user(p_user_id)`, `unblock_user(p_user_id)` (does not reconnect).
- `report(p_user_id, p_letter_id|null, p_reason, p_details) → {id}`: snapshots only the reported letter.
- `submit_appeal(p_text)`: allowed while suspended.

Family (caller must be an adult; the child must be theirs)
- `consent_start() → {consent_id, mode:'test'|'live'|'unavailable', url|null}`; `consent_test_approve(p_consent_id)` works only when
  the database environment is `development`.
- `consent_status(p_consent_id) → {status:'pending'|'granted'|'declined'|'revoked'}`
- `child_enroll(p_consent_id, p_email, p_display_name) → {enrollment_id, pairing_code}` (no code when permission is renewed for a child who had joined): only a hash of the email is kept.
- `child_set_sharing(p_child_id, p_enabled)`, `child_decide_request(p_request_id, p_approve)`,
  `child_remove_connection(p_child_id, p_connection_id)`, `child_create_invitation(p_child_id) → invitation with code`
- `child_revoke_consent(p_child_id)` (child immediately loses access and connections), `child_export(p_child_id)`, `child_delete(p_child_id)`

A `child` profile whose consent is not currently granted is `consent_required` and can call nothing except `my_status`, `report`
and `discard_signup`. In `production` only consent recorded by a live provider counts. The environment defaults to `production`.

## Service-only functions (`service_role`)
- `consent_record(p_consent_id, p_provider, p_provider_ref, p_granted)`: called by the consent webhook. Refuses provider `test`.
- `mod_list_reports(p_status)`, `mod_view_report(p_id, p_moderator)`, `mod_act(p_report_id, p_moderator, p_action, p_note)` with actions
  `dismiss, warn, remove_letter, suspend, escalate`; `mod_list_appeals()`, `mod_decide_appeal(p_id, p_moderator, p_uphold)`. Every view and action is audited.
- `purge_expired()`: retention job.

## Limits per user
Letters 60/hour and 200/day, answers 60/hour, Note ID requests 10/day, code redemptions 10/hour, invitations 10/day,
reports 20/day, exports 5/day. Exceeding one gives `rate_limited`. Failed attempts count too (a raised error must not undo the count for
redemptions; return the failure in a way that keeps the counter).

## Deletion
Deleting an account removes the profile, sessions, connections, preferences, and every letter and answer that person wrote, from
both mailboxes (the other person receives them in `removed`). Answers others wrote to that person's questions go with the question.
Report snapshots and audit rows survive without a link to the profile for the documented retention period.

## Additions after the policy review (2026-12-23)
- **Age before email.** The app asks birth month first and keeps an under-age or age-12 answer on the device. Sign-up passes user metadata
  `age_band` (`child|teen|adult`). An auth hook `app.before_user_created(event jsonb)` rejects creating a user when it is missing or invalid,
  or is `child` and the email is not enrolled by a guardian. The refusal text is the same in every case. `create_profile` still decides the real band.
- `apply_age_signal(p_max_age int)`: the store's upper age bound. It can only lower a band, never raise it; repeated calls are harmless. Adult → teen
  removes the Note ID and lookup. Anyone lowered below 13 without an active guardian enrolment becomes `consent_required`. An unknown signal is never sent.
- `accept_terms(p_terms_version)`; `sync_account().profile` includes `terms_version`.
- `consent_start(p_notice_version text)`: the version of the direct notice the guardian was shown is stored with the consent.
- `child_export` contains the child's own profile, connections and writing, never other people's letters.
- A guardian deleting their account or being suspended counts as consent withdrawn for their children.
- `mod_decide_appeal(p_uphold)`: true means the suspension stands, false lifts it.
- `mod_set_legal_hold(p_report_id, p_moderator, p_hold)`: held reports, their snapshots and audit rows are skipped by purge and account deletion (at least one year).
- `mod_list_reports` puts `child_safety` first. A new `child_safety` report is picked up by the `report-alert` edge function (id and reason only).
- `purge_expired()` periods: reports and appeals 180 days after closing; audit 2 years; unused invitations 30 days after expiry; auth user without a
  profile 24 hours; rate counters 7 days; unfinished enrolment 30 days; child data after consent withdrawn 30 days; child account without sign-in
  12 months; consent record 3 years.

## Settled after the database work (2026-12-23)
- `export_my_data` and `delete_my_account` also work while `suspended` (fresh code still required). A person can always take their data and leave.
- `child_export` and `child_delete` need the guardian's fresh code, like the same actions on one's own account.
- `sync_account` also returns `notices:[{id, kind:'warning', created_at}]`: warnings from a moderator not yet acknowledged; `dismiss_notice(p_id)`.
  The moderator's note is never shown.
- An account locked by an age signal alone (never a guardian enrolment) may call `submit_appeal`; purge leaves it alone while an appeal is open.
  An appeal decided in the person's favour restores the band they had before the signal, and later signals no longer lower that account.
- `block_user` and `report` accept the id of an incoming request instead of a user id.
- Letters may have an `other_id` without a connection (the person deleted their account). The app shows "Someone who left".
- The alert webhook is attached to `private.report_alerts` (id and reason only), never to the reports table.

## Security review rules (2026-12-23)
- **No passwords.** A trigger on `auth.users` blanks `encrypted_password` on insert and update, except for users whose `raw_app_meta_data.review`
  is true (settable only by an administrator). For that account a password sign-in within 10 minutes counts as a fresh code.
- **Nobody becomes a guardian without the account holder agreeing.** `my_status` returns `enrollments:[{enrollment_id, guardian_name, display_name}]`
  (every open one with valid consent) for `child_enrolled`, and for `consent_required`. Nothing is linked automatically.
  - New child: `create_profile(…, p_enrollment_id uuid default null)`; required for the `child` band.
  - Locked account: `accept_guardian(p_enrollment_id)`, allowed while `consent_required`.
- An address with an open enrolment cannot create a `teen` or `adult` profile (`guardian_required`); support resolves mistakes.
- `redeem_invitation → {ok, request_id, other_is_adult}`; `other_is_adult` is non-null only when the caller is a minor, so the app can explain and offer to cancel.
- Name and picture shown to the other person are frozen when a connection ends or a block is made, on both sides.
- Sending or answering to a suspended person gives `not_connected`.
- Account deletion and `purge_expired` also clear `auth.audit_log_entries` (by person; everything older than 30 days).
- A keyed hash of a suspended person's address is kept for 2 years and sign-up with it is refused with the usual neutral text. Reports with a legal hold keep the address.
- `set_connection_prefs`, `remove_connection` and `block_user` answer the same whether or not the other person still keeps letters.
- `consent_start` is limited to 10 a day. `mod_list_appeals(p_moderator)` is audited. Appeals of deleted accounts are purged.
- Exports include the email address, sessions and appeals.
- NUL characters and lone surrogates are removed from all text on both sides.
- `seed.sql` refuses to run when any account outside `@example.com` exists.

## Second security round (2026-12-23); replaces earlier wording where it differs
- **One guardian at a time.** While a child account still belongs to an earlier guardian (consent withdrawn, not yet purged), `enrollments` lists and
  `accept_guardian` accepts only that guardian's enrolment. `child_release(p_child_id)` lets the earlier guardian free the account for someone else.
- `enrollments[]` also carries `guardian_email_hint`, the guardian's verified address partly hidden (`mi•••@example.com`), because a name can be faked.
- `redeem_invitation(p_code, p_adult_confirmed boolean default false)`: when a minor redeems an adult's code without confirming, nothing is created and the reply is
  `{ok:false, request_id:null, other_is_adult:true}`. The app explains and calls again with `true`. The code stays usable; both calls count as attempts.
- Filing a `child_safety` report stores the reported person's id and address with it, kept as long as the report. `suspend` works on a report whose subject
  has left: it refuses the stored address from then on.
- The refused-address check moves from the sign-up hook to `create_profile` (`not_allowed`), so only the mailbox owner can learn it.
- A connection to a suspended person is shown as ended while the suspension lasts.
- Reconnecting creates a new connection id and empty private settings, always.
- The trigger on `auth.users` also blanks phone numbers. Enrolling the same address again never extends the 30 days.
- `delete_my_account` also works while `consent_required` (fresh code needed), so a locked or released person can always leave.
- `suspend` on a report whose subject left also suspends an account that already came back under the stored address.

## Third security round (2026-12-23); replaces earlier wording where it differs
- **Pairing code.** `child_enroll` also returns `pairing_code`: 6 digits, shown only to the guardian, who tells the child in person. The guardian can read
  it again in `my_status` (`children[]`, only while the enrolment waits) and replace it with `child_new_pairing_code(p_enrollment_id)`.
  `create_profile` (new last parameter `p_pairing_code`) and `accept_guardian(p_enrollment_id, p_pairing_code)` need it for a child. A wrong code gives
  `wrong_code` as a returned value that stays counted; after 5 wrong tries the enrolment needs a new code. The code is never in what the child's side
  receives and is stored only as long as the enrolment waits. `guardian_email_hint` stays as extra help.
- **Leaving does not lift an age lock.** When an account that is in the child band or locked by an age signal is deleted by its holder or purged, a keyed hash of
  its address is kept for 12 months. Signing up with it as teen or adult gives `guardian_required` in `create_profile`. Enrolment by a guardian still
  works. A guardian's own deletion of the child's account keeps no hash. An accepted age appeal removes it. The same holds for an address such an account
  gives up by changing it, for 12 months from then.
- `report` locks both people and answers `not_found` if the other one is being deleted. The address kept with a `child_safety` report follows a later change of address.
- `accept_request` repeated on an accepted request answers the same for a suspended and a removed contact.
- A guardian who is not an adult any more can still call `child_release` and `child_delete`; a suspended one can call `child_release`.
- **CAPTCHA.** With `EXPO_PUBLIC_CAPTCHA_SITE_KEY` set (Cloudflare Turnstile), the app gets a token before every code request and password sign-in and passes it as
  `captchaToken`. A refused token is shown as an error, never as "code sent".
- **Requests look alike to the sender.** Whatever the reason a request can't reach someone, `requests_out` changes at the same moments and in the same way as for a request
  that was delivered and ignored, also when the sender blocks that person, reconnects with them or deletes the request.
- `mod_act` also takes `suspend_and_remove`. Reports with the reason `threat` or `self_harm` alert like `child_safety` and are listed right after it.
- **Unsent letters.** Letters to one person go out in the order they were written. A letter refused because the connection ended can be sent again once the two are
  connected again. After an attempt with an unknown outcome, taking it back says that it may already have arrived.
- **Answers.** Words someone wrote are always reachable, also when the question is gone or was answered on another device. Every
  exchange stands once, under one of "For you", "Asked" and "Answered". An unseen answer is a sealed envelope under "Answered", also when the question was put away: who
  answered and what was asked, nothing of the answer. These come first, by the date of the answer; those of people who are quiet or blocked stay among the others by date.
- **Dots.** Notes has one while a received note is unopened, "For you" while a received question is, "Answered" while an answer is, Questions while either is. Read from
  the letters on the phone (`opened_at`), all of them, whatever a list shows; no call of its own, no new column. Only opening the letter ends it. Not counted: people who are quiet or
  blocked, and unopened notes and questions that were put away. Never a number, never a notice, and the sender learns nothing.

## Private registration (2026-12-23)
Two switches in `private.settings`, both off by default and set by the owner in SQL: `registration` (`open` | `invited`) and `adults_only`.
- Refused at sign-up by the hook, with the usual status 403 and the text `This account cannot be created.`, whatever the reason. Checked again in
  `create_profile` after the emailed code: `not_allowed`, the same as for a refused address. The app's own words should fit every reason.
- `private.invite_address(email) → 'invited' | 'already_invited' | 'has_account'`, `private.withdraw_address(email) → boolean`,
  `private.invited_count() → int` (unused ones). For the database owner only, never through the API. Only a keyed hash is kept.
- **One invitation makes one account**; `create_profile` uses it up. An account may move to an address nobody invited: refusing that would tell its holder who is
  invited, and would stop nobody from handing over the mailbox instead. The old address opens no second account. Whoever changes the address before the profile
  exists needs an invitation for the new one. Whoever leaves needs a new invitation to come back.
- Existing accounts notice neither switch, also a locked child account that accepts a new guardian.
- Limit: somebody who types an address into the sign-up can see whether it gets a code. So an unused invitation can be told from an uninvited
  address, as an existing account can already (SECURITY.md, finding 7). Not refusing before the mail would mean mailing codes to strangers.

## Recovery code (2026-12-23)
For somebody whose mailbox is gone. Whoever has **the code and any mailbox** gets the account, so the app says: keep it on paper, like a key.
- **A new code works only 7 days after it was made.** Until then the one before it, if any, goes on working; when the new one starts, the earlier one ends. Using a code
  ends both. So a stolen phone and one mailed code are not enough to take an account for good: its owner sees the waiting code on every phone and can remove it.
- `create_recovery_code() → {code, id, made_on, works_from}`: 24 characters of the Note ID alphabet (117 random bits), returned only here, stored as a keyed hash. At most
  one code waits: making another replaces the waiting one and starts the 7 days again, never the working one. Needs a code verified within 10 minutes
  (`reauth_required`), 10 a day. `not_allowed` for a child and for the review account.
- `recovery_code_status() → {working: {made_on}|null, waiting: {id, made_on, works_from}|null}`. `made_on` is `'YYYY-MM-DD'`, `works_from` a full timestamp. `id` is random,
  new for each code and says nothing about it; "It was me" hides that id only. The server decides what waits, never the phone's clock.
- `sync_account` has the newest code as `recovery_waiting: {id, made_on, works_from}|null`, for this person alone: not the guardian, no contact, no export. It **stays after the
  code began to work** (`works_from` is then in the past), until the code is used, removed or replaced: whoever opens the app only then still hears of a code somebody else made.
  Absent on an older server or in an older stored copy: treat that as null. Older apps ignore the field.
- `remove_recovery_code() → {ok}`: removes both codes at once. A signed-in session is enough, without a fresh code: it is the safe direction. Also ok when there is none.
- In the app: `api.createRecoveryCode()`, `api.recoveryCodeStatus()`, `api.removeRecoveryCode()`, and `account.recovery_waiting`.
- **Asking.** The app asks the auth service for a sign-up of the new address with the metadata `recovery_code` and without `age_band`. The hook lets it in when the code is
  right, also on a server for invited people; ten new addresses a day for each code. Otherwise it answers as to any refused sign-up and nothing is stored or mailed.
  An address with an account gets its usual sign-in code, whatever the recovery code is.
- `finish_recovery(p_code) → {ok}`, called as that new sign-up within 10 minutes of its mailed code. The account keeps its id, letters and connections and has the new address;
  the code is used up; every session, waiting code and half-done change of address ends; the sign-up is gone. **Nobody is signed in:** the person asks
  for a sign-in code for the new address. For two seconds the auth service refuses to change this account (HTTP 500); the app waits.
- Refusals: `profile_exists` (the new address has an account; the code is not looked at), `invalid_code` (wrong, still waiting, ended, removed, used), `suspended`, `not_allowed` (child or
  review account; address refused, age-locked, or enrolled by a guardian). All but the first and `reauth_required` remove the temporary sign-up. The account and its code stay as they were.
- **After a lost answer the app may not know.** A success and most refusals both remove the temporary sign-up, so `not_signed_in` on the repeat proves neither. In the app
  `finishRecovery` therefore resolves with `{moved: true, codeSent}` or `{moved: 'unknown'}`, and still rejects with every refusal it did receive. With `'unknown'` no code
  has been asked for. The screen claims nothing: it offers `requestSignInCode` for the new address. If the account moved, the mail comes and signs in. If none
  comes, that proves nothing (mail can be late), but starting again is safe: it moves the account, shows the reason for the refusal, or ends in `profile_exists` when it had moved.
- What a step says: asking always ends the same in the app. On the wire, a refused sign-up (403) differs from a mailed one, as for every sign-up. So whoever already holds
  a code can tell whether it is right; it helps nobody to guess one. Guesses are slowed down by the auth service's limits for each network address, not
  counted against the account: strangers could otherwise lock the person out.
- Accepted: with a right code ten strangers a day can get a mail, and for up to 24 hours further ones without the code (DATABASE.md, "The auth service").
- Whoever loses the mailbox within 7 days of making the first code cannot use it before those days are over. The app says so when it shows the code.
- The old address gets no notice. The auth service would write one only for changes it makes itself, and the database cannot send mail.

## The key of the iPhone's mailbox (2026-12-30)
The widget extension looks about every four hours while the app is closed. It never gets the session. It gets a key that can ask one question.
- `create_mailbox_key(p_old text default null) → {key}`: 64 characters `0-9a-f` (256 random bits), returned only here, stored as a keyed hash. For a signed-in
  person; a child gets `not_allowed`. One key for each session: a new one ends the one before. `p_old` is the key the phone still holds: if it is the caller's own, also
  of an earlier session, it ends too. Any other value is ignored without a word. Two calls at once: the last one counts. After a lost reply, call again.
- `mailbox_look(p_key text) → {"mail": …}`, for **visitors only** (`anon`): `POST /rest/v1/rpc/mailbox_look` with the public key as `apikey` and no `Authorization`. The key
  goes in the body, never in the address. It is the only function a visitor may call, and a signed-in person may not.
- `mail` is one of `Mail` in `src/domain/mailbox.ts`, by the rule of the app (`findUnopened`, `hushedPeople`, `mailOf`): received notes and questions that are unopened and not
  put away, and answers not looked at, also when the question was put away; without people who are quiet or blocked. A test compares the two over 600 made-up mailboxes.
  What a phone has not sent yet the server cannot know, so the app does not let the widget ask before it has.
- `{"mail": null}`, always with status 200 and nothing else (a NUL character in the key alone gives 400, before the function): malformed, unknown or replaced key, session ended or past its time, suspended, child. The reason is not told. From the
  day a child turns 13 it is a teen here as everywhere. Every other status or body is no refusal.
- **A look leaves no trace:** it writes nothing, does not renew the session, and does not count as using the account. No number, name, id, time or text leaves.
- The key ends with its session at once: `revoke_session`, `revoke_other_sessions`, signing out, a recovery, account deletion, the steps after a restore. Signing out without a
  connection removes it from the phone; on the server it lives until that session ends.
