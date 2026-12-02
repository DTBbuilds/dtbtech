# DTB-REVENUE-001 — notification release runbook

Status: **implementation candidate; delivery disabled until verified**. Issue #56.

## Design
Both existing intake endpoints already persist into public.enquiry_intake. The proposed SQL queues an owner alert for each new consented enquiry and a transactional receipt only when the customer has selected email and supplied an address. It never backfills old records. An INSERT and its outbox entries share one transaction; an idempotent intake replay does not create additional jobs. The dashboard remains the source of truth.

The server-only worker claims up to two eligible jobs with SKIP LOCKED and a two-minute lease. A unique outbox ID is used as the provider idempotency key. Retries are bounded to six attempts and stop within 20 hours of the first attempt (Resend documents a 24-hour deduplication window). A stale worker cannot mark a newer lease complete. The dashboard reports queue counts, provider acceptance and failures, not inbox delivery. Investigate failed/ambiguous jobs manually; never blindly reset/replay them or change the recipient/sender while retries are outstanding.

## Configuration (names only)
Existing server-only DTB_INTAKE_SUPABASE_URL, DTB_INTAKE_SERVICE_KEY, DTB_LEAD_NOTIFY_TO. Confirm the correct project and approved recipient without printing values.
New variables, scoped to a controlled preview first:
- DTB_NOTIFY_ENABLED=false until all gates pass.
- DTB_NOTIFY_FROM: single verified branded sender address.
- DTB_RESEND_API_KEY: sending-only key for the verified sender domain.
- DTB_NOTIFY_WORKER_SECRET: independent random secret, at least 32 characters.
No provider signup, DNS, secrets, live flags or live data changes are included in this PR.

## Release sequence
1. Confirm provider/account and sender domain; verify SPF/DKIM per provider and inspect DMARC without disrupting existing email. Configure keys in Vercel, never in Git or chat. Do not use a real customer's address for tests.
2. Reconcile existing migration history. The prospective SQL in this directory is deliberately not in the automatic migration path. Create a migration with the repository's migration tooling after review; test against an isolated copy of the required schema. Do not replay old CRM migrations. Validate insert, duplicate, two concurrent claim transactions, expired lease, retry exhaustion, owner/staff RLS and anonymous denial; inspect security advisors. Then apply only that reviewed migration to the approved target, with delivery disabled.
3. Preview: enable worker only for synthetic test data in a separate test database with approved test inboxes. Verify POST through contact, tradies and SmartQuote (including Turnstile, consent, idempotency and durable reference). Verify phone-only submissions queue owner alerts without email receipts. Run npm run test:notifications and full build.
4. Invoke GET or POST /api/enquiry-notifications with Authorization: Bearer <DTB_NOTIFY_WORKER_SECRET> from an approved server-side scheduler. Configure a one-minute or similarly prompt schedule only after confirming plan support; use a scheduler that supports secret Authorization headers. The endpoint does not run automatically by itself. Do not expose the secret in browser code, URLs, logs or client-side timers. Verify scheduler frequency, timeout, rate limits, response counts and failure monitoring. No historical sends.
5. Verify real receipt in the approved test mailbox and provider event log. Confirm both emails carry the same enquiry reference; simulate transient errors and duplicate attempts. Confirm unauthorized requests do not trigger sends.
6. After owner review of test evidence, deploy the reviewed build, apply approved production variables and scheduler, and perform an owner-controlled synthetic canary. Confirm normal intake and actual inbox delivery. Keep manual inbox triage until monitoring is proven.
7. Rollback: disable DTB_NOTIFY_ENABLED and scheduler, preserving queued records; do not drop tables or delete enquiries. Investigate any ambiguous acceptance before resuming.

## Not yet verified
SQL integration/concurrency, full hosted preview, provider credentials/domain, scheduler and production delivery. No existing records were changed. A provider-accepted message is not proof of delivery. The current implementation has no provider webhook for bounces/delivery events.
