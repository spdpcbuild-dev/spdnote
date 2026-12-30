# SPDnote project website

Dependency-free generator, like the SPDpage project site's GitHub Pages convention. English is at the project root and Polish under `pl/`.

Run `node website/build.mjs && node website/check.mjs` from the repository root, then serve `website/dist` locally. Only the explicit public-content copy, package version/license, curated synthetic demonstration screenshot and public branding assets are included. Never add private operational documentation, task history, logs, or personal infrastructure to the public content or screenshot. Release highlights must be intentionally reviewed when the version changes; the generator omits stale highlights. The current source version is not presented as a verified release or public image.

Workflow `Project page` builds/checks on dev. Publication refuses a private repository; the owner must make the repository public and choose Settings → Pages → Source: GitHub Actions. Publication is on dev when public, by push or explicit workflow dispatch. No source branch or actual app deployment is changed by the website workflow.

## Statistics

The website uses Google Analytics 4 (public stream number `analytics` in `build.mjs`). `page.js` loads nothing from Google before the visitor accepts; the answer can be changed under “Privacy settings” in the footer, and withdrawing it stops the measuring and removes the `_ga` and `_ga_<stream>` cookies. Leave `analytics` empty and relax the matching assertions in `check.mjs` to remove it. This concerns the project website only; the application has no telemetry.

## Refresh the demonstration screenshots

The English and Polish website screenshots are captured from the actual application, using equivalent localized synthetic notebooks, an isolated disposable database, and no production data. To regenerate them, install dependencies with `npm ci`, then install `playwright@1.57.0` without modifying the lockfile (`npm install --no-save --package-lock=false playwright@1.57.0`) and Chromium (`npx playwright install chromium`), then run `node website/capture-demo.mjs`. An already installed compatible Chromium can be selected using `SPDNOTE_CHROMIUM_PATH`. The website generator and checks remain dependency-free.
