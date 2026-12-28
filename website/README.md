# SPDnote project website

Dependency-free generator, like the SPDpage project site's GitHub Pages convention. English is at the project root and Polish under `pl/`.

Run `node website/build.mjs && node website/check.mjs` from the repository root, then serve `website/dist` locally. Only the explicit public-content copy, package version/license, curated synthetic demonstration screenshot and public branding assets are included. Never add private operational documentation, task history, logs, or personal infrastructure to the public content or screenshot. Release highlights must be intentionally reviewed when the version changes; the generator omits stale highlights. The current source version is not presented as a verified release or public image.

Workflow `Project page` builds/checks on dev. Publication refuses a private repository; the owner must make the repository public and choose Settings → Pages → Source: GitHub Actions. Publication is on dev when public, by push or explicit workflow dispatch. No source branch or actual app deployment is changed by the website workflow.
