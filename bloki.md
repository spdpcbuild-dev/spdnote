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
