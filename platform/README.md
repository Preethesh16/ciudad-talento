# Ciudad Talento

Ciudad Talento is a startup atlas and founder outreach workspace for Greater Bengaluru. Map pins and listings share the same search, sector and hiring filters. Each company profile links its founder information to public sources and shows openings from the employer. Signed-in users can compare their private résumé with a role and review an introduction.

## Start locally

Run `npm ci` and `npm start` with Node.js 20.19 or later. Open [the atlas](http://localhost:4190/). Public browsing works without authentication. Use the map-style selector to compare the street map with the illustrated pixel overlay. The pixel map is selected on first use. The selector remembers the visitor’s preferred style. [Pixel preview](http://localhost:4190/?theme=pixel)

## Connect the shared catalogue and accounts

1. Create or select a Supabase project. Apply the two SQL migrations in numerical order to a new project schema.
2. Enable the Google provider and disable all other sign-in providers and methods. Configure the Google Cloud OAuth client with the Supabase callback URI shown in the provider settings. Add the app’s own `/auth/callback` URI to Supabase’s redirect allowlist. The project uses Google’s identity permission to log in. [Google sign-in setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
3. Copy `.env.example` to `.env` and configure the app origin, URL, and publishable key. Use HTTPS on the public origin. Keep the Google client secret in the provider settings. The site uses server-managed HTTP-only cookies.
4. The local file registry in `data/directory.json` contains five researched companies and citations. To bootstrap a project, run `node scripts/atlas-import.js > atlas-import.sql` with the file registry selected, review the generated public catalogue transaction, and run it in the SQL editor. Set `ATLAS_CATALOGUE=supabase` to read published listings from the new project. The regional discovery snapshot is merged with these records. The public listing policy permits reads of published profiles and reserves edits for administrators.
5. As an administrator, enter approved company records and their public Ashby or Greenhouse board keys into `companies` and `job_sources`. Enter source-confirmed founders and published professional contacts into the catalogue tables. Keep referral-only addresses labelled with that purpose. Do not put personal addresses or contact guesses into this catalogue.
6. Give the separate refresh process its Supabase service-role secret. Schedule `npm run refresh` once per day on the worker host. Set `REFRESH_TIME_ZONE` to the local calendar used to deduplicate runs. The script reads enabled sources dynamically. Failed feeds retain their previous state. Successful feeds update existing roles and close roles that disappeared from the feed.

## Explorer data

The map reads the catalogue at runtime. The public discovery worker reads organization facts from the Bangalore Startup Map homepage and employer-owned public boards. December 7 verification found 326 unique regional application links. The app labels missing founder records and published contact types. Application counts can change on the next refresh. The explorer refreshes each employer feed on demand after its 24-hour cache expires. It supports Ashby, Greenhouse and job postings embedded in employer career pages as structured data. Unstructured careers pages remain available as links. Each listing distinguishes a city reference, approximate area or public office pin. The map uses straight-line distance from an optional browser location. Résumé data and coordinates from users never enter the public feed cache.

Startup news comes from an RSS feed with a one-hour cache. Visitors can filter headlines by publisher or topic. Topic labels are derived from headline text. Both map styles clip to the Karnataka GIS outlines for Bengaluru Urban and the adjoining northern and southern districts. At overview zoom the pixel map uses an illustrated city centre. At street zoom it redraws OpenFreeMap road and building vectors at device resolution. [Map credits](public/maps/attribution.txt)

## Account and résumé flow

- First Google sign-in creates the display-name profile. Users can edit their name, education, previous companies, skills, target role, and interests. Education, skills and interests found under explicit résumé headings can be reviewed and copied into the profile.
- Upload a text-based PDF of up to 15 pages or a UTF-8 TXT résumé, up to 4 MB. The source file is private. Extracted text and editable versions are covered by row-level access rules too.
- Ranked roles use the current résumé plus the user’s preferences. A preference is shown separately from evidence in the résumé.
- The editor shows both database roles and dynamically discovered job listings. Saving a version records a snapshot of the selected listing. The owner can restore earlier versions and export one of three escaped LaTeX layouts: classic serif, technical sans, or compact.
- After opt-in, the browser downloads the bundled MiniLM model and a WebAssembly runtime (about 34 MB on first use). It compares existing résumé entries to the selected job and suggests relevant experience for a highlights section. Each suggestion is the user’s own text, and only accepted entries are added. The deployed UI requires no hosted inference key. Credits are in [the inference notice](public/inference/NOTICE.txt).
- The backend stores provenance for founders and professional contact addresses, and exposes it through the company endpoint. A publisher and purpose are mandatory. The discovery agent records publicly listed founders and checks connected company websites for explicitly published professional addresses. The app distinguishes company inboxes from founder-specific contact details.

The standalone backend is runnable locally, but it requires a configured Supabase and Google OAuth project for end-to-end sign-in. GitHub Actions runs regional discovery once daily at 06:47 India time (01:17 UTC) using the workflow on the default branch. Set BLOB_READ_WRITE_TOKEN as a repository Actions secret and on Vercel for the shared catalogue. Set CRON_SECRET to enable the protected manual refresh endpoint. [View refresh runs](https://github.com/Preethesh16/ciudad-talento/actions/workflows/bengaluru-discovery.yml) The separate SQL ingestion worker can be scheduled independently. Company profiles support editable introductions, an explicit test email opened in the user’s mail client, and account-scoped tracking. The workspace lists saved drafts and manually recorded statuses.

## Verification

- `npm test` checks feed snapshots, date handling, ranking, model evidence links, text import, and LaTeX escaping. Define `RESUME_PDF_FIXTURE` to include a local text PDF in the tests.
- `bash test/database.sh` applies the migration to a temporary PostgreSQL container and tests owner isolation, version ownership, ingestion privileges, duplicate daily claims, and job closure. It uses an existing local `postgres:17-alpine` Docker image or pulls it if unavailable. The container has no network and is removed when the checks finish.
- The service-role key belongs only to the worker environment. The test data is generated inside tests and is never inserted into a project catalogue.

See [Research and trade-offs](RESEARCH.md).
