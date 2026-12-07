# Ciudad Talento

A pixel-art map of Bengaluru for job seekers. Find a real opening, see which project on your résumé fits it, then apply through the employer or draft a personal introduction to a founder.

![Bengaluru startup atlas with hiring filters, clustered company pins and open roles](https://raw.githubusercontent.com/Preethesh16/ciudad-talento/bengaluru-atlas/platform/docs/bengaluru-atlas.webp)

## Try one application from start to finish

1. **Find a role.** Turn on **Hiring now** and search for a skill or job title. Open a company to see its listings, founder information and sources.
2. **Check your fit.** Sign in with Google and upload a text-based résumé. Choose a role to see which terms appear in your draft. Review suggested passages from your own experience, then export the edited résumé as PDF or LaTeX.
3. **Choose your next step.** Follow the employer’s application link, or use a relevant project to draft an introduction. The self-test opens an editable message addressed to your own inbox.
4. **Follow up.** After you submit to an employer, click **Mark as applied**. In **Profile → Applications**, check the listing and related company headlines. Update your interview or offer stage when you hear back.

The December 7 catalogue check found **326 distinct Bengaluru application links across 11 employers**. Of 1,102 organizations in the combined directory, 533 had a named founder and four had a sourced work email. Each profile links to the evidence available for that company. [Data coverage and matching method](https://github.com/Preethesh16/ciudad-talento/blob/bengaluru-atlas/platform/README.md#what-the-numbers-mean)

## Run the current atlas

Use Node.js 20.19 or newer. The current app lives in the **platform** directory on the **bengaluru-atlas** branch.

```sh
git clone --branch bengaluru-atlas https://github.com/Preethesh16/ciudad-talento.git
cd ciudad-talento/platform
npm ci
npm start
```

Open [the local atlas](http://localhost:4190/). Public browsing works before you configure sign-in. The platform guide covers Google OAuth, private résumé storage, the daily job refresh and tests. [Platform setup](https://github.com/Preethesh16/ciudad-talento/blob/bengaluru-atlas/platform/README.md#run-locally) · [Original playable prototype](PROTOTYPE.md)

Designed and directed by Preethesh Carvalho. Codex assisted with research, implementation, tests and walkthrough production.
