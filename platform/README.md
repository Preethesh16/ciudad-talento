# Ciudad Talento

**A Bengaluru job search can start on a map and end with a relevant introduction to a founder.** Explore a company, check what it is hiring for, see which part of your résumé connects to the work, and turn that evidence into an email you can edit.

![Ciudad Talento’s Bengaluru pixel atlas, with the Hiring now filter enabled, employer pins and a list of open roles](docs/bengaluru-atlas.webp)

## Try the assessment workflow

| Step | What to try |
| --- | --- |
| **Find an opening** | On the map, turn on **Hiring now**. Open a company pin or use Listings to search by sector or role. The employer’s application link opens from its profile. The **Ask** panel can also answer a question such as “Which companies are hiring for Python?” using the current catalogue. |
| **Find a founder** | Sign in with Google. In **Profile**, enter a target role and interests, or upload a text-based PDF or TXT résumé. Open **Founder matches** to see ranked founders with the terms behind each match. |
| **Check the evidence** | Open a company profile. Read the founder’s background and source links, check the contact’s published purpose, then expand **Your résumé match** to inspect the relevant excerpt. |
| **Tailor the résumé** | Choose a role in the editor. Review suggestions, accept individual highlights, and save a version for that role. Download a PDF or editable LaTeX in a classic, technical or compact layout. |
| **Try the outreach** | Use a résumé excerpt in the founder introduction. Edit the draft, then use **Open test email to myself** to open your mail client. After sending and checking your own inbox, record **Test sent**. Saved drafts and follow-ups appear in your outreach tracker. |
| **Track an application** | After submitting on the employer’s site, click **Mark as applied**. Open **Profile → Applications** for the latest listing check and matching company headlines. Record an interview, offer, rejection or withdrawal when you receive an update. |

Opening an employer form alone leaves the tracker unchanged. A missing listing can mean that the employer removed it or the feed changed. It does not establish the outcome of your application.

## What the numbers mean

The **7 December 2026** catalogue check found **326 distinct Bengaluru application URLs** across **11 employers**. Nine employer boards supplied 317 of them. Twelve sampled application links across those nine boards returned HTTP 200. Job availability changes, so each company profile links back to the employer.

The same check found 1,095 source organization records on Bangalore Startup Map, including venture firms. After combining sources, there were 1,102 Bengaluru organization records, 533 with a named founder, and four with a sourced work email. One founder published their address specifically for referrals. Company inboxes carry their published purpose. Office pins distinguish approximate areas and city-level references. [Regional directory source](https://www.bangalorestartupmap.com/) · [Map credits](public/maps/attribution.txt)

**Founder ranking** gives extra weight to title matches and terms that are uncommon across the candidate roles. Each recommendation can draw on three separately labelled inputs: words in the résumé, facts the user entered in their profile, and their target role or interests. A declared interest can improve the order without becoming a claim of experience. [Ranking implementation](src/resume.js)

**Role keyword coverage** in the editor is a different measure. For example, a draft matching eight of twenty distinct indexed role terms shows 40%. The denominator comes from the available job title and description terms. This percentage measures text overlap. It has no calibration against interviews, hiring decisions or employers’ applicant tracking systems.

## How it works

| Component | Implementation |
| --- | --- |
| **Bengaluru atlas** | Leaflet clusters company pins inside the combined Bengaluru Urban, North and South boundary. A pixel illustration covers the city-centre overview. Zooming in redraws mapped streets and buildings from vector tiles. Optional location gives straight-line distance for sufficiently precise pins. |
| **Daily discovery** | GitHub Actions schedules the public-data worker at **06:47 India time**. It reads organization facts from the public directory, checks connected employer boards for explicitly located openings and inspects approved company pages for published work contacts. It writes a compressed snapshot to Vercel Blob. A bundled snapshot supports cold starts. [Discovery source](src/discovery-refresh.js) · [Workflow runs](https://github.com/Preethesh16/ciudad-talento/actions/workflows/bengaluru-discovery.yml) |
| **Private workspace** | Express handles Google sign-in through Supabase. PostgreSQL row-level security and a private storage bucket isolate profiles, uploads, versions and outreach by account. PDF.js extracts selectable text. Uploads support text PDFs of up to 15 pages and UTF-8 TXT, up to 4 MB. [Database migrations](supabase/migrations) |
| **On-device suggestions** | After opt-in, a browser worker loads quantized MiniLM and compares the selected role to existing résumé passages. The user reviews the proposed highlights before saving. The browser runs inference locally. The uploaded résumé and saved versions live in the user’s private workspace. [Worker](public/resume-worker.js) · [Model credits](public/inference/NOTICE.txt) |

## Pixel map performance

The overview uses an illustration. At street level the browser draws buildings and roads from vector geometry at the selected zoom. During rapid zooms, it cancels unfinished tiles at old levels and prioritizes the visible area. A bounded cache keeps recently drawn tiles available when you zoom back.

In a desktop browser test with three rapid zoom-ins and 16 visible tiles, the first sharp tile appeared in **0.32 seconds**, and all 16 were sharp in **3.27 seconds**. The same sequence previously took 9.6 and 18.4 seconds, respectively. Device speed and tile-server latency affect those timings. [Tile renderer](public/map-style.js)

## Run locally

From the repository root on the `bengaluru-atlas` branch, use Node.js 20.19 or newer.

```sh
cd platform
npm ci
npm start
```

Open [the local atlas](http://localhost:4190/). Public browsing works with the bundled regional snapshot. Network access loads live feeds and map tiles. To enable private accounts and refreshes in your own installation:

1. Apply the two [Supabase migrations](supabase/migrations) in sequence. Enable Google as the sign-in provider. Register the Supabase callback in Google Cloud and allow the local app’s `/auth/callback` URL in Supabase. [Google provider setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
2. Copy [.env.example](.env.example) to `.env`. Set the app origin, Supabase URL and publishable key. The OAuth client secret belongs in the provider settings.
3. To use your shared company registry, review the SQL generated by `node scripts/atlas-import.js`, apply it and set `ATLAS_CATALOGUE=supabase`. Configure the server and Actions repository secret `BLOB_READ_WRITE_TOKEN` for durable daily discovery. `CRON_SECRET` authorizes a manual server refresh. The separate SQL job-ingestion worker uses its own server-side credentials and runs with `npm run refresh`.

Run `npm test` for matching, contact extraction, source handling and export tests. With Docker available, `bash test/database.sh` checks account isolation, version ownership and daily ingestion claims. [Research and trade-offs](RESEARCH.md)

## Proposed founder workspace

A founder could publish a role, invite candidates to opt in and shortlist applicants using the same evidence candidates see. Each applicant would choose which résumé version to share. This is a proposed extension. The current product keeps private résumés within candidate accounts.

## Build and walkthrough credits

Preethesh Carvalho directed the product, specified the assessment workflow and iterated on the prototype. Codex assisted with research, implementation, testing and walkthrough production. The assessment video uses AI-generated narration.

### Browser LaTeX studio

Run `npm run setup:tex` from the platform directory before serving Tools. This installs the checksum-pinned [BusyTeX browser runtime](https://github.com/busytex/busytex) and TeX Live basic, LaTeX base and recommended package data into the local static asset directory. Include those assets when packaging the site. The runtime and its TeX distributions retain their upstream licenses. The browser requests them when the user compiles. Tools can generate editable LaTeX from a role-specific résumé, preview the compiled PDF, and download it.

The résumé design assistant uses a separate generative model to translate free-text layout requests into a constrained LaTeX style. For local use run `npm run start:designer` (llama.cpp required, about 1.12 GB model download), and `npm run start:local` in another terminal. It receives the prompt, section headings and prior style settings. The generated layout is applied to the editable source and compiled in the browser. A shared deployment requires a hosted OpenAI-compatible model endpoint supporting JSON schema outputs, configured server-side through `LATEX_MODEL_URL`, `LATEX_MODEL_NAME` and optionally `LATEX_MODEL_KEY`.

### Gmail outreach drafts

Enable the Gmail API for your Google Cloud project and register the exact callback `http://localhost:4191/auth/gmail/callback` for local development, or `APP_ORIGIN/auth/gmail/callback` for hosting. Configure `GMAIL_CLIENT_ID` and `GMAIL_CLIENT_SECRET` on the server. For an OAuth app in testing, add each tester in Google Auth Platform. Public use may require Google verification for the Gmail compose scope.

Connect Gmail in Outreach to create a draft with the selected private résumé attached. Google consent is separate from signing in to Ciudad Talento. The connection lasts up to one hour. Review the recipient and click Send in Gmail. Without the Gmail connection, the compose link fills in the email text and you can attach your résumé in Gmail. [Google Gmail drafts guide](https://developers.google.com/workspace/gmail/api/guides/drafts)

### Rebuild the production release

The employer refresh workflow checks out the `bengaluru-atlas` branch. To reproduce the hosted application, check out that branch and run the following commands in `platform/` with Node 22 and the Vercel CLI installed.

```sh
npm ci
npm run build:pixel
npm run setup:tex
npm test
vercel link
vercel deploy --prod
```

Select the existing Ciudad Talento project when linking. Vercel uses that project's production environment variables. The compiler setup verifies upstream asset checksums before deployment. Public map illustrations, the embedding model and browser inference runtime are included in the repository.
