# Pinal workshop engagement (pilot)
- Public door: https://workshops.boostpathways.org/. Optional sharing; all areas retain private access. Identified tracking is Pinal-only.
- Staff dashboard: https://pinal.boostpathways.org/workshop-engagement.html, reachable through Coach View.
- The existing Pinal BOOST staff session authorizes reports (active, unexpired, unrevoked, can_pinal). Direct anon/authenticated table access and RPC execution are revoked; row-level security is enabled, intentionally with no public policies. Staff reports are scoped to Pinal and use POST, no-store responses.
- Separate tables: boost_workshop_visitors, boost_workshop_sessions, boost_workshop_visits. No relationship to WIOA participant or TalentSync tables. Emails are self-reported, not verified.
- Registration requires explicit consent, exact workshop-site origin, Cloudflare Turnstile, a separate quota, and a short-lived signed proof bound to the registration. The Edge Function verifies that proof with the workshop Worker before committing. Only opaque hashed visitor session credentials are stored server-side; browser sessionStorage holds the short-lived opaque token, never contact details. Tokens expire after six hours, and private continuation revokes a current sharing session.
- Active time is an estimate: visible, focused, recently interacted-with page, server-capped heartbeat. It may undercount passive viewing and is not verified attendance. No workshop answers, transcripts, IP addresses or automatic outreach are stored in engagement records.
- Retention: 180 days after last registered visit/activity; daily pg_cron job pinal-boost-workshop-retention-v1 deletes expired visitor rows and cascades only to their workshop sessions/visits. Supabase backup retention is managed separately.
- Applied migration: 20261224162046_pinal_boost_workshop_engagement_v1. Edge function boost-workshop-engagement uses its own authorization logic and server-only Supabase credentials.
- Health check: optional sharing can fail open to private access; no visitor contact details are required to use the workshops. 

- Résumé 101 (`resume`) is included in the catalog and engagement reports via migration `20261227021815_pinal_boost_workshop_resume_101`; its separate same-origin workshop page uses the same opt-in session. Rosie is an optional explicitly approved AI service; no résumé exercise content is written to engagement records.

- Interviews 101 (`interviews`) uses the existing separate consent-based engagement scope and the same 180-day retention, via migration `20261227221706_pinal_boost_workshop_interviews_101`. No recordings, transcripts or evaluations are stored by engagement.
