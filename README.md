# Ciudad Talento · Bengaluru atlas

Open the [platform source and setup instructions](platform/README.md) for the Google sign-in, role discovery, founder outreach and résumé editor version. Start it locally with `cd platform`, `npm ci` and `npm start`.

## Earlier playable prototype

# Ciudad Talento

A playable pixel-art town for exploring Bengaluru and Mangaluru startup opportunities. Walk a sprite to a job building to view the opening, see why the startup fits your profile, and draft a personal introduction. A separate real-world inset shows geographic reference points and opt-in distances.

## Run locally

Use Node.js 20.19+ and npm.

```sh
git clone https://github.com/Preethesh16/ciudad-talento.git
cd ciudad-talento
npm ci
npm run dev
```

Open **http://127.0.0.1:4187/**. To check the production build locally, run `npm run build`. This assessment demo is local and has no deployed site.

## Demo recording

[Download the playable town walkthrough](https://github.com/Preethesh16/ciudad-talento/releases/download/v1.1.0/ciudad-talento-demo.mp4).

## Two-minute walkthrough

1. Select **My profile**. Use the fictional example, upload a text-based PDF or TXT résumé, or enter your details by hand. Review the editable fields and save.
2. Explore a city with **WASD**, the arrow keys, the on-screen direction controls, or click a destination. Click a job building to walk there automatically, or press **E** beside its entrance to record the visit in the explorer log. **Listed jobs** is on by default. Turn it off to see the remaining founder records without a confirmed job listing.
3. Select **Use my location** to see straight-line distances in the real-map inset and stop panels. Enable **Nearest** or choose a search radius to narrow the shortlist. City-only locations are omitted from numerical distance calculations. Coordinates stay in memory and can be cleared with the same button.
4. Open **Draft intro**. Review and edit the subject and body. **Save draft** places it in the outreach tracker.
5. For a self-test, enter **your own inbox** and choose **Open test email**. Your mail client opens a draft addressed to that inbox. Send it manually and, after checking delivery, set the outreach status to **Test sent**. Never send to the listed founders during the assessment.

Real geography comes from OpenStreetMap. A marker identifies a published office pin, a verified neighborhood, or a city reference. The founder panel labels that precision and links to the available location source. See [map source and licensing](MAP-DATA.md). The five profiles and contact classifications in `startups.json` cite public sources. Company and referral inbox labels describe their published purpose. The demo excludes those domains from test email destinations.

## How it works

- Vite serves a browser JavaScript app. The game canvas draws original pixel art and uses a walkable grid around buildings. The inset separately renders OpenStreetMap geometry, with source precision for the startup markers. Accessible controls also work without walking.
- PDF.js extracts selectable text locally. The parser recognises common section headings and skill terms. Scans and unusual layouts can be entered manually. Files and profile information are processed on the device. Saved profile fields and outreach are stored in the current browser.
- Keyword matching ranks against curated startup tags and shows observable matches. Email drafts use editable templates grounded in recorded profile details.
- The tracker distinguishes opening a mail draft from marking confirmed delivery. No background sending, remote database, or runtime API keys are required.

The project was designed by the applicant with Codex assistance for research, implementation, and demo recording. See the assessment methodology for the data sourcing, trade-offs, and future direction.
