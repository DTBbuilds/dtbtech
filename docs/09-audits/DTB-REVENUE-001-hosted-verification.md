# DTB-REVENUE-001 — hosted queue verification (2026-12-03)

- Approved target: DTB2 / dtb-crm-test. No other project changed.
- GitHub integration run 47027972227: PostgreSQL 17 fixture, transactional queue tests and concurrent claims succeeded.
- Exact proposed SQL blob `0ec9c1c955e29c8e5eb2de9d40d3ddfef8dd9051` from tested commit `9d5bf34a7049d09703844d94c914acd74fa444f8` applied via Supabase migration API. Hosted history version `20261203033131`, name `dtb_revenue_001_notification_outbox`. Do not reapply; reconcile migration history before any bulk db push.
- Pre/post enquiry counts: 2 / 2. Outbox count after migration and smoke test: 0. No historical backfill.
- Confirmed trigger active, unique enquiry/kind constraint, RLS enabled and forced, anonymous select/claim denied, authenticated claim/finish and status write denied, authenticated status read allowed with active-staff policy, sensitive lease column denied, service role claim/finish allowed.
- Hosted synthetic smoke test under service_role: email enquiry enqueues two jobs, idempotent replay does not add jobs, owner claim omits customer email, retry transitions back to queued, customer claim and simulated provider acceptance work. Entire synthetic transaction rolled back; result HOSTED_QUEUE_TRANSACTION_TEST_PASS. No provider request and no real email sent. Explicit fixture reference avoided consuming sequence numbers.
- Security advisors reported no finding on the new outbox or its functions. Other findings: existing private enquiry status history without policies (INFO), mutable search_path on set_updated_at, authenticated SECURITY DEFINER helpers change_lead_status/is_active_staff/is_owner, and leaked-password protection disabled. Review separately; no unrelated changes made.
- Remaining gates: authenticated hosted dashboard/REST verification, scheduler and worker secret, preview configuration, approved mailbox delivery test, production release. Sending remains disabled; no release of PR #57.
