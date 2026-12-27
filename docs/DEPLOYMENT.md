# Deployment

Nothing here has been run yet: it needs the owner's accounts. Use two hosted projects, staging and production, and do staging first.
The free plan allows two active ones, and they share its 500 MB.

## 1. Public pages
Fill in `site/` (`site/README.md` lists every gap) and host the folder on any static host with HTTPS. Its address is `EXPO_PUBLIC_SITE_URL`.
The CAPTCHA key in part 2 needs that host name. Publish the final texts only when the daily clean-up of part 2 runs.

## 2. Database (Supabase)
1. Create the project in a US region. Copy the project ref, URL and publishable key.
2. `supabase login`, `supabase link --project-ref <ref>`, `supabase db push`. **Never** add `--include-seed`: the seed switches on test consent.
   The last migration refuses to install if visitors could call a function. If it does, stop: don't loosen it.
3. Check: `select environment from private.settings` returns `production`.
   Also run the check of the sign-in protections in `RECOVERY.md`.
4. Dashboard › Authentication:
   - Email provider on, confirmations on, code length 8, expiry 600 seconds. Paste `supabase/templates/email-change.html` into
     "Change email address" and `supabase/templates/code.html` into **every other** email template, so that no mail ever contains a sign-in link and
     nobody moves an account without being told.
   - Hooks › Before user created: `app.before_user_created`.
   - Custom SMTP (Supabase's own sender is for testing only). Set the sending domain's SPF, DKIM and DMARC. Raise the hourly email limit to fit.
   - Rate limits: keep the hosted defaults for verification and sign-in; the high values in `config.toml` are for local tests only.
   - Site URL: `thenote://`. No wildcard redirects.
   - Off, because the app has no use for them: multi-factor enrolment, Realtime, Storage. API settings: expose only the schema `public`.
   - Turn on CAPTCHA protection: Supabase Auth's own endpoints otherwise let a script test which addresses have accounts (`SECURITY.md`).
     In Cloudflare (free) add a Turnstile widget in Managed mode for the host name of `EXPO_PUBLIC_SITE_URL`. Its **site key** goes into the
     build as `EXPO_PUBLIC_CAPTCHA_SITE_KEY`, which production builds require. Its **secret key** goes only into Authentication → Attack
     Protection → Turnstile. Switch that on when every installed version has the site key: older ones can no longer sign in.
   - Never run `supabase config push`: `config.toml` holds local test values.
5. Schedule the daily clean-up (SQL in `DATABASE.md`, "Retention") and check `cron.job_run_details` the next day, then once a week: a failed run
   undoes that day's clean-up, and the periods in the privacy policy depend on it.
   Without it the sign-in records also grow without end, fastest from phones with the mailbox on the home screen (`OPERATING_COSTS.md`).
6. Set up the daily backup and restore one before anybody is invited (`RECOVERY.md`, "Hosted project"). Our scripts can't do it for a hosted project yet.
7. Alerts: `supabase functions deploy report-alert --no-verify-jwt`; set `ALERT_TOKEN` (long random) and `ALERT_WEBHOOK_URL`; add a database
   webhook on inserts into `private.report_alerts` with the header `Authorization: Bearer <ALERT_TOKEN>`. File a test report and see it arrive.
8. Moderation: set up the trusted computer as in `MODERATION.md` and run `npm run moderation -- list`. It must show the test report from
   step 7. Close it with `act <report id> dismiss "test"`. Try `hold` on staging only: it cannot be lifted for a year.

## 3. Parental consent (needed only to open age 12)
1. Choose a provider whose method allows disclosure of a child's information. Email plus and text plus do not (`CHILD_SAFETY.md`).
2. Write its adapter in `supabase/functions/consent-webhook`, set `CONSENT_PROVIDER` and `CONSENT_WEBHOOK_SECRET`, deploy with
   `--no-verify-jwt` (the function checks the provider's signature itself), and put the
   provider and its start address in `private.settings`.
3. Until then the app shows guardians that this is not available yet, and the server accepts no 12-year-old.

## 4. App builds
Continue with `RELEASE.md`: Expo account, public variables, builds.

## Changing things later
Database first, app second. Phones update slowly, so a function's old shape must keep working for the app versions still in use.
