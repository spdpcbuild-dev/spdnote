**English** | [Polski](README.pl.md)

<img src="public/logo.svg" width="96" alt="SPDnote">

# SPDnote

A self-hosted collaborative notebook for your homelab, household and personal projects. Your notes. Your server.

[Project page](https://spdpcbuild-dev.github.io/spdnote/) · [Releases](https://github.com/spdpcbuild-dev/spdnote/releases) · [Container packages](https://github.com/spdpcbuild-dev/spdnote/pkgs/container/spdnote)

![SPDnote workspace with fictional example data](website/assets/demo-en.png)

> **0.9.5-beta.1:** test release. Keep a backup of your notes. No production release is implied.

## Features
- Classic notebook layout: colored notebooks, sections, groups and pages; direct rich-text editing.
- Invite users, share individual notebooks with read or write access, revoke access; system roles do not bypass notebook privacy.
- PIN locks, attachments, search, tags, backlinks, templates, tasks and checklists.
- Trash with manual emptying and optional automatic retention (7–90 days); protected or shared content is not automatically purged.
- Local drafts, import/export, backups and restoration; desktop and mobile layouts, Polish and English, light and dark themes.
- Read-only scoped widget API for external dashboards such as SPDpage. A native SPDpage widget is a separate integration.
- About SPDnote with version, licence and manual release checking. No automatic updates or required cloud service.

## Install

Docker and Compose on a 64-bit AMD64 or ARM64 host. Use the [audited beta image](https://github.com/spdpcbuild-dev/spdnote/releases/tag/v0.9.5-beta.1):

```yaml
services:
  spdnote:
    image: ghcr.io/spdpcbuild-dev/spdnote:0.9.5-beta.1
    container_name: spdnote
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"
    environment:
      TZ: Europe/Warsaw
      BASE_URL: http://localhost:8080
      MAX_UPLOAD_MB: "25"
    volumes:
      - spdnote-data:/data
volumes:
  spdnote-data:
```

```bash
docker compose pull
docker compose up -d
```

Open http://localhost:8080 on the host or through an SSH tunnel. The first-run wizard creates the administrator, using an email identifier and unique password (at least 10 characters). Do not expose an uninitialized service: the first visitor can create the administrator. After setup, configure the bind address and BASE_URL to match the real browser origin. For remote access prefer HTTPS over a trusted VPN; do not disable TLS validation.

## Update

Back up the data volume before updating. For an existing installation use the [verified deployment blocks](bloki.md), retaining the actual origin, volume and settings. Do not initialize a new instance if the existing database is missing. Beta acceptance is tracked in [lista_odbiorowa.md](lista_odbiorowa.md).

## Documentation
- [API contract](docs/OPENAPI.yaml) and [widget example](docs/widget-example.yaml)
- [Development plan](docs/PLAN.md) and [status](docs/STATUS.md)
- [Workspace mockup](docs/mockups/workspace.html)

## Build from source
```bash
git clone --branch beta https://github.com/spdpcbuild-dev/spdnote.git
cd spdnote
docker compose up --build -d
```
For development use the dev branch, Node.js 24, `npm ci`, `npm test` and `npm start`.

## Support

[Buy me a coffee](https://buymeacoffee.com/spdpc) · Designed by [<img src="public/spdpc.png" width="16" alt="SPDPC">](https://spdpc.pl)

## Licence

[GPL-3.0-only](LICENSE), following SPDpage and its upstream Homepage. See [NOTICE.md](NOTICE.md).
