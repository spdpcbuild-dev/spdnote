# Bloki wdrożeniowe SPDnote

Historyczne bloki prywatnego środowiska pozostają w archiwum. Używaj wyłącznie
zweryfikowanego commitu lub wydania opublikowanego w tym repozytorium.
Przed aktualizacją zrób kopię danych; zachowaj bieżący mount, nazwę kontenera,
ustawienia i rzeczywisty origin przeglądarki. Nie wyłączaj ochrony CSRF.

Przykład aktualizacji po zweryfikowaniu nowego SHA w publicznym CI:

```bash
read -rp 'Dokładny, zweryfikowany SHA: ' SHA
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || exit 1
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
gh repo clone spdpcbuild-dev/spdnote "$tmp/src" -- --no-checkout
git -C "$tmp/src" checkout --detach "$SHA"
bash "$tmp/src/scripts/deploy-local-dev.sh" "$SHA" '' --check
bash "$tmp/src/scripts/deploy-local-dev.sh" "$SHA" ''
```

## 0.9.5-beta.1 — lokalna aktualizacja — 28.12.2026, 23:58 CET

Kod [`6b30acc9f85cd2c509f2ac3ef4d86b4f1d519c0d`](https://github.com/spdpcbuild-dev/spdnote/commit/6b30acc9f85cd2c509f2ac3ef4d86b4f1d519c0d), [CI 52403261781](https://github.com/spdpcbuild-dev/spdnote/actions/runs/52403261781) success: checks, sześć Chromium, AMD64/ARM64. Przekazany blok lokalnie buduje dokładny zweryfikowany kod z publicznego repozytorium i aktualizuje istniejącą instancję z kopią danych oraz preflight. Nowy helper zachowuje kontrolę zgodności zatrzymanego kontenera próbnego. Origin ogólnego bloku jest odczytywany z bieżącej konfiguracji; nie zmieniać mapowania /data. Odbiór właściciela oczekuje.

```bash
(
  set -euo pipefail
  umask 077
  SHA=6b30acc9f85cd2c509f2ac3ef4d86b4f1d519c0d
  tmp=$(mktemp -d)
  trap 'rm -rf -- "$tmp"' EXIT
  (
    umask 022
    git clone --no-checkout https://github.com/spdpcbuild-dev/spdnote.git "$tmp/src"
    git -C "$tmp/src" checkout --detach "$SHA"
  )
  bash "$tmp/src/scripts/deploy-local-dev.sh" "$SHA" '' --check
  bash "$tmp/src/scripts/deploy-local-dev.sh" "$SHA" ''
)
```

Audyt i publikacja obrazu [52403641603](https://github.com/spdpcbuild-dev/spdnote/actions/runs/52403641603): obie architektury **audyt PASS** przed jakimkolwiek push (28 zgodnych plików aplikacji/licencji, 13 warstw, pusty /data, brak wykrytych prywatnych danych w zakresie audytu). Publikacja zatrzymana przez GHCR `403 Forbidden` przy HEAD blob; nowy manifest i prerelease niepowstałe. Oczekuje uprawnienie Actions do zapisu pakietu i ponowna publikacja. Lokalny blok nie wymaga GHCR.


## 29.12.2026 08:38 CET — Audited beta.1 published / Opublikowana beta.1 po audycie

**EN:** The owner granted the new repository Admin access to the package and changed its visibility at 08:30 CET. [Publication CI](https://github.com/spdpcbuild-dev/spdnote/actions/runs/52474223208) succeeded. AMD64 and ARM64 were each audited locally before upload and again after retrieval by immutable manifest: 28 exact application/license files, 13 layers, empty /data and safe config. Registry config SHA-256 and image IDs matched the independently audited artifacts. Prior retries stopped at the registry verification/metadata steps; the successful run validates the Docker-save config bytes and the pulled artifacts. [Prerelease v0.9.5-beta.1](https://github.com/spdpcbuild-dev/spdnote/releases/tag/v0.9.5-beta.1) points to tested source `6b30acc9f85cd2c509f2ac3ef4d86b4f1d519c0d`. Multiarch manifest `sha256:113c22883af66973bfaba718d978af652d00e44e490c0bf1ab1fc87533e948c8`. The owner's existing local beta.1 installation was confirmed at 00:05 CET; no additional local deployment is needed merely for publication. Anonymous pull has not been independently tested. Production/main and latest were not promoted.

**PL:** Właściciel o 08:30 CET nadał nowemu repo Admin do pakietu i zmienił jego widoczność. [CI publikacji](https://github.com/spdpcbuild-dev/spdnote/actions/runs/52474223208) zakończył się sukcesem. Obie architektury AMD64/ARM64 sprawdzono przed wysłaniem i ponownie po pobraniu po niezmiennym manifeście: 28 zgodnych plików aplikacji/licencji, 13 warstw, pusty /data, bezpieczna konfiguracja. SHA-256 konfiguracji i ID obrazów z rejestru zgodne z audytowanymi artefaktami. Wcześniejsze próby zatrzymały się na weryfikacji rejestru/metadanych; udana próba sprawdza rzeczywiste bajty konfiguracji z Docker save i pobrane artefakty. [Prerelease v0.9.5-beta.1](https://github.com/spdpcbuild-dev/spdnote/releases/tag/v0.9.5-beta.1) wskazuje przetestowany kod `6b30acc9f85cd2c509f2ac3ef4d86b4f1d519c0d`. Manifest obu architektur `sha256:113c22883af66973bfaba718d978af652d00e44e490c0bf1ab1fc87533e948c8`. Lokalna beta.1 potwierdzona o 00:05 CET; sama publikacja nie wymaga kolejnej aktualizacji u właściciela. Nie wykonano niezależnej próby pobrania anonimowego. Main i latest nie awansowały.

**Download only / Tylko pobranie (29.12.2026 08:38 CET):** Does not recreate an existing container / Nie odtwarza istniejącego kontenera.

```bash
docker pull ghcr.io/spdpcbuild-dev/spdnote:0.9.5-beta.1
```

**Exact artifact / Dokładny artefakt:**

```bash
docker pull ghcr.io/spdpcbuild-dev/spdnote@sha256:113c22883af66973bfaba718d978af652d00e44e490c0bf1ab1fc87533e948c8
```
