# Research and trade-offs

## Google sign-in and Gmail

Use Google for identity and create a private account record after the first successful sign-in. Supabase Auth can host the OAuth flow, while PostgreSQL and private storage apply per-account access policies. Gmail authorization can be granted separately when a person connects their mailbox. Request the send-only Gmail scope for sending purposes, and keep inbox-reading access out of that integration. Public Google OAuth verification for sensitive scopes can affect launch timing. For the assessment, an editable draft and a self-test through the user's normal mail app keep account creation independent of mailbox approval.

[Supabase Google account setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Private storage policies](https://supabase.com/docs/guides/storage/security/access-control) · [Gmail permission scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)

## Daily job refresh and founder records

A daily worker should fetch employer-approved public feeds once per configured board, normalize them, and upsert by source and external ID. Successful snapshots close missing jobs. Failed snapshots keep the last known listings and record the failure. The application reads from the database, so signing in or opening search never starts another acquisition job. A daily host scheduler can run the existing Node worker. Supabase Cron is an option if that code is deployed behind an authenticated function.

Use an employer team page or public professional source to establish a founder’s role. Record public work-contact evidence, publication purpose, and check date separately. DNS mail records establish domain-level mail routing. Treat catch-all and guessed mailboxes as unverified. Add a contact verification provider only after evaluating documented coverage and the cost for confirmed results.

[Ashby public feeds](https://developers.ashbyhq.com/docs/public-job-posting-api) · [Greenhouse Job Board API](https://docs.greenhouse.io/job-board.html) · [Supabase cron scheduling](https://supabase.com/docs/guides/cron)

## Résumé matching and tailoring

ConFit studies résumé and role matching using information from different document sections. ConFit v3 evaluates a language-model reranker on a retrieved shortlist and discusses explainability and training-data noise. For the first live dataset, start with auditable term evidence and evaluate it on reviewed candidate-role pairs before adding embeddings or a reranker. Keep profile interests separate from claimed experience. Missing résumé evidence means only that the uploaded text does not support the claim.

Practitioner discussion around JobForge provides a concrete precedent for keeping a user’s LaTeX layout while tailoring content. The author’s report describes a product workflow. It does not measure ranking accuracy or establish which ATS systems parse its output. Use editable structured facts, a separate version per target role, and review each proposed rewrite. Structured input also allows the exporter to escape LaTeX special characters.

[ConFit paper](https://arxiv.org/abs/2401.16349) · [ConFit v3 on AlphaXiv](https://www.alphaxiv.org/abs/2605.09760v1) · [JobForge author discussion on Reddit](https://www.reddit.com/r/opensourcealternative/comments/1x0pp04/jobforge_opensource_job_application_tracker_ai/)
