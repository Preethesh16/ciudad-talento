# Ciudad Talento

A pixel-art map of the real streets of Bengaluru and Mangaluru for job seekers exploring founder outreach. Select a building to see who is behind the company, why they match your profile, and where to apply when a sourced careers link is available.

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

[Download the 83-second walkthrough](https://github.com/Preethesh16/ciudad-talento/releases/download/v1.0.0/ciudad-talento-demo.mp4).

## Two-minute walkthrough

1. Select **My profile**. Use the fictional example, upload a text-based PDF or TXT résumé, or enter your details by hand. Review the editable fields and save.
2. Explore the city filters and select a building. The shortlist ranks people using your skills, goal, experience, and interests. The founder panel explains each match and links to its public evidence. A suggested area is an inference. A specific job link is separately labeled.
3. Open **Draft introduction**. Review and edit the subject and body. **Save draft** places it in the outreach tracker.
4. For a self-test, enter **your own inbox** and choose **Open test email**. Your mail client opens a draft addressed to that inbox. Send it manually and, after checking delivery, set the outreach status to **Test sent**. Never send to the listed founders during the assessment.

Real geography comes from OpenStreetMap. A marker identifies a published office pin, a verified neighborhood, or a city reference. The founder panel labels that precision and links to the available location source. See [map source and licensing](MAP-DATA.md). The five profiles and contact classifications in `startups.json` cite public sources. Company and referral inbox labels describe their published purpose. The demo excludes those domains from test email destinations.

## How it works

- Vite serves a browser JavaScript app. Canvas renders local OpenStreetMap geometry in pixel art. Accessible HTML buttons select projected startup markers.
- PDF.js extracts selectable text locally. The parser recognises common section headings and skill terms. Scans and unusual layouts can be entered manually. Files and profile information are processed on the device. Saved profile fields and outreach are stored in the current browser.
- Keyword matching ranks against curated startup tags and shows observable matches. Email drafts use editable templates grounded in recorded profile details.
- The tracker distinguishes opening a mail draft from marking confirmed delivery. No background sending, remote database, or runtime API keys are required.

The project was designed by Preethesh Carvalho with Codex assistance for research, implementation, and demo recording. See the assessment methodology for the data sourcing, trade-offs, and future direction.
