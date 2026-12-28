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
