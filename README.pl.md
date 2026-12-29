[English](README.md) | **Polski**

<img src="public/logo.svg" width="96" alt="SPDnote">

# SPDnote

Współdzielony notatnik self-hosted dla homelabu, domowników i własnych projektów. Twoje notatki. Twój serwer.

[Strona projektu (po publikacji)](https://spdpcbuild-dev.github.io/spdnote/) · [Wydania](https://github.com/spdpcbuild-dev/spdnote/releases) · [Obrazy kontenerowe](https://github.com/spdpcbuild-dev/spdnote/pkgs/container/spdnote)

![SPDnote z fikcyjnymi danymi demonstracyjnymi](website/assets/demo-en.png)

> **0.9.5-beta:** wydanie testowe. Zachowaj kopię danych; nie jest to wersja produkcyjna.

## Funkcje
- Klasyczny układ: kolorowe notesy, sekcje, grupy i strony, bezpośrednia edycja formatowanego tekstu.
- Zaproszenia użytkowników, współdzielone notesy z prawami odczytu/edycji, cofanie dostępu; administrator nie omija prywatności.
- PIN notesu, załączniki, wyszukiwanie, tagi, linki zwrotne, szablony, zadania i checklisty.
- Kosz: ręczne opróżnianie i opcjonalna automatyczna retencja 7–90 dni, z ochroną notesów zabezpieczonych i współdzielonych.
- Lokalne szkice, import/eksport, kopie zapasowe i przywracanie; widoki desktop/mobile, PL/EN, motyw jasny i ciemny.
- API widgetu z ograniczonymi uprawnieniami odczytu; natywny widget SPDpage to oddzielne zadanie.
- Panel O SPDnote z wersją, licencją i ręcznym sprawdzaniem aktualizacji, bez automatycznych aktualizacji ani wymaganej chmury.

## Instalacja
Docker i Compose na AMD64 lub ARM64. Po udostępnieniu obrazu beta użyj pliku `compose.yaml`:

```yaml
services:
  spdnote:
    image: ghcr.io/spdpcbuild-dev/spdnote:0.9.5-beta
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

Otwórz http://localhost:8080 lokalnie lub przez tunel SSH. Utwórz administratora w kreatorze (e-mail, unikalne hasło min. 10 znaków). Nie udostępniaj niezainicjalizowanej instancji niezaufanej sieci; pierwszy użytkownik może utworzyć konto administratora. Po konfiguracji ustaw adres nasłuchu i BASE_URL zgodny z rzeczywistym origin. Dostęp zdalny przez zaufany VPN i HTTPS, bez wyłączania walidacji TLS.

## Aktualizacja
Przed aktualizacją wykonaj kopię danych. Dla istniejącej instalacji użyj [zweryfikowanego bloku](bloki.md), zachowując konfigurację, origin i wolumen. Jeżeli nie odnaleziono starej bazy, nie inicjalizuj nowej. [Lista odbiorowa](lista_odbiorowa.md).

## Dokumentacja
- [Kontrakt API](docs/OPENAPI.yaml), [przykład widgetu](docs/widget-example.yaml)
- [Plan](docs/PLAN.md), [status](docs/STATUS.md)
- [Makieta](docs/mockups/workspace.html)

## Budowa ze źródeł
```bash
git clone --branch beta https://github.com/spdpcbuild-dev/spdnote.git
cd spdnote
docker compose up --build -d
```
Rozwój: gałąź dev, Node.js 24, `npm ci`, `npm test`, `npm start`.

## Wsparcie
[Buy me a coffee](https://buymeacoffee.com/spdpc) · Designed by [<img src="public/spdpc.png" width="16" alt="SPDPC">](https://spdpc.pl)

## Licencja
[GPL-3.0-only](LICENSE), jak SPDpage i jego projekt bazowy Homepage. [Informacje licencyjne](NOTICE.md).
