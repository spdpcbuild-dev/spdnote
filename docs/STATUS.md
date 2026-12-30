# SPDnote — STATUS

**Aktualizacja:** 28.12.2026 • **Etap:** 0.9.5-beta (zweryfikowany kandydat na gałęzi dev; odbiór właściciela oczekuje) • **Gałąź:** `dev` • **Właściciel:** opiekun projektu  
**Dokumenty główne:** [PLAN.md](PLAN.md) (wymagania, architektura, decyzje i mapa rozwoju) + ten STATUS.md (stan wdrożenia, testy, handover). Czytać oba przed pracą. [HANDOVER-B1.md](HANDOVER-B1.md) to archiwum.

## 1. Aktualny checkpoint i źródło prawdy

- Właściciel zatwierdził 28.12.2026 wdrożenie pełnego zakresu web/server 0.9.5-beta i rozszerzeń z PLAN 6.1, w tym współdzielenie notesów z domownikami. Kod rozwijany na dev; bez wydania GitHub Release, GHCR, main ani automatycznego wdrożenia na HomeLab.
- Wersja 0.9.5-beta w package/lock, UI i API/health, przykładowym Compose. SQLite schema 4 z zachowaniem identyfikatorów i migracją starej bazy; nowe tabele współpracy i wiedzy, Node.js 24.
- Aktualny kandydat: lokalne testy automatyczne i realny Chromium PASS; pełny CI dokładnego SHA `archiwalny commit` archiwalny zapis (repozytorium prywatne) — wszystkie cztery zadania success. Nie uznawać poprzedniego zielonego workflow za dowód nowego kodu. Blok wdrożeniowy przekazany w `bloki.md` 28.12.2026, 22:19 CET.
- **Bez zmian SPDpage** (adapter widgetu po odbiorze). Zachowane aktualne dane, nazwa i hostname `spdnote`, domyślnie origin instalacji wykryty z istniejącego stanu. Aktualizacja z czystego checkout dokładnego SHA; preflight sprawdza istniejący Compose, porty, env, /data i origin, wariant nazwy `spdnote-dev`; przed migracją tworzy kopię zatrzymanego /data. Przy błędzie migracji zatrzymuje nowy kontener, nie uruchamia starego obrazu na zmienionej bazie; zachowany stary obraz i kopia, osobny skrypt restore z jawnym potwierdzeniem.

### Poprzedni checkpoint 9 — historia

- Checkpoint 9: dwie role systemowe Administrator/Użytkownik, wybór roli w zaproszeniach, zmiana roli, blokada/odblokowanie i usunięcie innych kont w menu awatara. Zabezpieczony własny/ostatni aktywny administrator; konto usuwane z list, e-mail zwalniany, sesje/klucze odwołane, notesy własne zachowane jako niedostępne archiwum. Szczegóły polityki danych w PLAN. Kod checkpointu: archiwalny zapis (repozytorium prywatne); przed kontynuacją sprawdzić origin/dev. Poprzedni checkpoint 8 archiwalny zapis (repozytorium prywatne) — CI wszystkie cztery zadania PASS.
- Repo prywatne, bez release produkcyjnego i bez publikacji dev w GHCR. Nie zmieniano SPDpage ani main. Do testów właściciel lokalnie buduje wskazany commit; kontener `spdnote`, nie `spdnote-dev`. Nie zmieniać mapowania istniejącego katalogu danych przy aktualizacji. Nie zapisywać prywatnych ścieżek/poświadczeń hosta w repo.
- Aktualizacja na hoście (zgłoszenie właściciela): poprzedni blok zakładał istnienie kontenera `spdnote`, a starsze wdrożenie mogło pozostać pod nazwą `spdnote-dev`. Kolejne bloki muszą wykrywać obie nazwy, sprawdzić istniejące mapowanie `/data`, wykonać kopię danych przy zatrzymanym kontenerze, usunąć tylko zweryfikowany stary kontener i utworzyć `spdnote`. Gdy nie ma żadnego kontenera, nie tworzyć pustej bazy w innym katalogu; sprawdzić istniejące dane. Nie zmieniać mapowania ani konfiguracji origin bez zgody. Oczekuje na potwierdzenie od właściciela po uruchomieniu poprawionego bloku.
- Konfiguracja wdrożenia DEV instancji testowej: właściciel zgłosił `bad_origin` przy logowaniu po przejściu na lokalną domenę. Przyczyna: wcześniejszy blok ustawiał BASE_URL na origin IP/HTTP. Ustalona trwała konfiguracja następnych bloków to `BASE_URL` zgodne z istniejącym adresem HTTPS instalacji, z lokalnym DNS i reverse proxy HTTPS, bez wyłączania ochrony Origin/CSRF. Kontener i hostname nadal `spdnote`; nie zmieniać mapowania danych. Przekazano polecenie odtworzenia kontenera bez ponownego budowania obrazu; potwierdzenie poprawnego logowania od właściciela nadal oczekuje. Zasada obowiązuje ChatGPT/Codex i Claude Code (PLAN); domena należy do prywatnej dokumentacji handover, nie do kodu lub uniwersalnego Compose.
- Model danych: SQLite WAL, schema 3; migracja dodaje rolę w zaproszeniach i znacznik usuniętego konta, bez zmiany istniejących ID; stare zaproszenia pozostają z rolą Użytkownik. Node.js 24, natywny serwer HTTP, JavaScript/DOM + CSS Atlantic, qrcode@1.5.4 dla lokalnych QR. Jeden kontener, /data trwałe, statyczne zasoby lokalne.
- Użytkownik potwierdził przyszły natywny klient Android; to pozycja PLAN, jeszcze nie zaimplementowana.

## 2. Wdrożone w kodzie

| Obszar | Stan kandydata |
|---|---|
| Konta i logowanie | Zachowane logowanie i zaproszenia e-mail/QR, role admin/użytkownik. Jednorazowy 15-minutowy link resetu hasła po autoryzacji administratora; kończy sesje i odwołuje klucze. Nie omija ACL ani PIN. |
| Współdzielenie | Właściciel notesu wybiera aktywnego użytkownika i przyznaje odczyt/edycję, zmienia lub odwołuje; bieżąca aktualizacja w obu przeglądarkach, kontrola serwerowa wszystkich zasobów. |
| Edycja, hierarchia | Zachowano Atlantic i paletę, notesy, sekcje/grupy, strony/podstrony, GUI zarządzania, rename/reorder/move/copy, kosz/restore, szablony, checklisty, ulubione i historię. Chroniony restore wymaga PIN. |
| Współpraca i szkice | Trójstronne scalanie rewizji, odrębne edycje i zadania łączone, nakładające się zmiany zwracają jawny konflikt, bez cichego nadpisania. Presence i kontrola dostępu przez polling ok. 3 s. Szyfrowane szkice IndexedDB, ponawianie i odtworzenie po autoryzacji. PWA cache tylko statycznych zasobów. |
| Edytor i wiedza | Załączniki z prezentacją inline (obraz, PDF, plik), skalowanie i podpis, podstawowe pole freeform w przepływie dokumentu, rysowanie zapisane jako PNG, kod z lokalną kolorystyką i kopiowaniem. Tagi, rozszerzone wyszukiwanie, linki/backlinks, szybkie notatki, zadania z priorytetami/terminami/przypisaniem i powtórzeniami. Lokalny OCR po uruchomieniu, ograniczony rozmiar i liczba stron, bez usługi chmurowej. |
| Portability | Eksport Markdown/HTML, druk z przeglądarki do PDF, ZIP notesu z załącznikami; pełny backup SQLite+pliki, opcjonalne AES-GCM, walidowany import/restore w dwóch krokach z kopią poprzedniego stanu. Import SPDpage JSON/ZIP, w tym kompatybilny zapis PIN, tekst/Markdown/HTML. |
| API/GUI | Wersjonowane read-only widget API, scope i wybrane notesy, rotacja/odwołanie kluczy, PIN zawsze wykluczony; OpenAPI zgodne z testami. PL/EN, oba motywy, desktop/mobile, trzy linki marki (BMC, Designed by spdpc.pl, GitHub). |
| Docker/CI | Jeden kontener, non-root, /data, lokalne OCR PL/EN, gotowe workflow testów i realnych startów AMD64/ARM64. Brak lokalnego Dockera; CI kandydata oczekuje. |

`Wdrożone w kodzie` nie oznacza potwierdzonego odtworzenia kontenera właściciela ani produkcji.

## 3. Testy — jawny podział

### Automatyczne
- Kandydat 0.9.5-beta: lokalnie `npm run lint`, `npm test` **16/16** (integracja realnego HTTP/SQLite, migracja, hierarchia i ACL, PIN/revoke, attachment IDOR i zakresy, współbieżność i restart, OCR PDF, backup/import/restore, widget), guard wdrożenia na fixture PASS, składnia Bash PASS. Prawdziwy Chromium: trzy scenariusze PASS: browser-smoke (GUI, PL/EN, konto, kolory, plik inline, wspólny notes read→write bez reload, zapis i revoke, mobile), collaboration-browser (szyfrowany szkic offline, reconnect, PWA bez API cache, PIN i zamknięcie chronionego widoku), knowledge-browser (tagi, zadania, capture/linki/OCR, mobile). OCR lokalnie rzeczywisty angielski PDF; pakiet polski przewidziany; potwierdzi go smoke kontenera. Brak Docker Engine do testu lokalnego. CI kandydata po poprawce wyścigu przy przejściu od filtra do edycji zadania: 16/16 testów, trzy rzeczywiste próby Chromium, checks oraz start AMD64 i ARM64 z OCR PL/EN — success.
- CI ostatniego zweryfikowanego checkpointu 7, archiwalny zapis (repozytorium prywatne): wszystkie cztery zadania **PASS** (checks, browser-smoke, container linux/amd64, container linux/arm64). Browser obejmuje rzeczywiste tworzenie admina, logowanie, formularze i layout, zmianę kolorów, utworzenie notesu/listy zakupów, zaproszenie z QR i rejestrację członka na telefonie, menu awatara/uprawnienia oraz pojedyncze wejście do ustawień.
- Checkpoint 8 lokalnie: npm ci, npm run lint i npm test — PASS (5/5 scenariuszy integracyjnych). Zakres: health, setup/race, CRUD i widget summary, 409 przy starej rewizji, paleta/HEX i 10 szablonów, zaproszenia e-mail/QR, jednorazowość, cofnięcie dostępu, blokada konta/sesji/API keys i migracja starej bazy.
- Checkpoint 8: archiwalny zapis (repozytorium prywatne), wszystkie cztery zadania PASS; Chromium dodatkowo sprawdza nawigację logo, zapis zmiany przed powrotem do home, odświeżenie i odczyt zapisanej treści oraz link GitHub.
- Checkpoint 9 lokalnie: npm ci (bez skryptów instalacyjnych), npm run lint i npm test — PASS (6/6). Nowy scenariusz obejmuje odmowę operacji adminowych dla zwykłego użytkownika, brak eskalacji przy rejestracji, wybór admina w zaproszeniu, promocję i democję z wygaszeniem sesji, cofnięcie zaproszeń, ochronę własnego admina, wymagane potwierdzenie usunięcia, ukrycie archiwum i kluczy oraz ponowną rejestrację e-maila; admin nie omija ACL. Rozszerzony browser-smoke sprawdza zmianę roli i usunięcie konta w GUI. CI kodu checkpointu 9: archiwalny zapis (repozytorium prywatne), wszystkie cztery zadania PASS: checks, browser-smoke, container linux/amd64 i linux/arm64. Lokalny systemowy Chromium nie uruchomił się (brak binariów), ale rzeczywisty Chromium w GitHub Actions przeszedł. Odbiór na HomeLab nadal oczekuje.
- Polecenia lokalne: `npm ci`, `npm run lint`, `npm test`; osobny test browser-smoke: `node tests/browser-smoke.mjs` po instalacji Playwright i Chromium (CI runner Ubuntu 24.04).

### Przetestowane przez właściciela
- Zatwierdzone Atlantic, logo i pierwotny układ makiety.
- Właściciel uruchomił testowy DEV i logował się, tworzył notesy, zgłosił i pokazał problemy pustego widoku, zbyt ubogiego logowania, zbyt małej palety, zarządzania użytkownikami/szablonami, umiejscowienia menu konta i duplikacji ustawień. Zmiany wprowadzono w kodzie; **nie ma potwierdzenia pełnego odbioru B1** ani potwierdzenia aktualnej wersji na hoście. Nie domniemywać instalacji na produkcji.

## 4. Nieukończone / ryzyka

- Odbiór właściciela na jego realnej kopii danych, dwoma kontami/urządzeniami i z reverse proxy. Nie testować z jedyną kopią ważnych notesów. Testy automatyczne nie oznaczają formalnego audytu bezpieczeństwa.
- Współpraca jest scalaniem trójstronnym z 3-sekundowym pollingiem, nie Yjs/CRDT ani websocketami; konflikty tych samych zmian wymagają jawnego rozstrzygnięcia. Chroniony/współdzielony widok zamyka się po utracie aktualnej autoryzacji (maks. ok. 15 s) i po wygaśnięciu PIN; szyfrowany szkic do odzyskania po świeżym dostępie. Offline nie umożliwia ujawnienia prywatnej treści bez ponownego logowania po zamknięciu/odświeżeniu.
- PIN zabezpiecza dostęp w aplikacji, nie szyfruje całej bazy ani plików. Full-instance backup administratora zawiera dane wszystkich kont; chronić i używać opcji szyfrowania. Nie przekazujemy administratorowi dostępu do archiwum usuniętego konta; transfer wymaga osobnej decyzji.
- PDF poprzez podgląd/druk przeglądarki, nie serwerowe generowanie. Formaty HTML/Markdown do przenoszenia tekstu; import HTML traktowany jako bezpieczny tekst, nie obietnica idealnej reprodukcji układu OneNote. Natywne formaty `.one/.onepkg` nieobsługiwane. Freeform to regulowane bloki w normalnym przepływie, nie dowolne pozycjonowanie na płótnie. Rysunki są PNG, nie dane wektorowe pisma. OCR ograniczony do maks. 10 MB i pierwszych 5 stron PDF; nie gwarantuje bezbłędnego odczytu.
- Natywny Android oraz widget w repo SPDpage poza zakresem web/server bety. Brak wydania produkcyjnego.

## 5. Następny krok — odbiór v0.9.5-beta

- [x] P1–P3: mechanizm zapisu/współpracy i rozbudowa GUI, testy lokalne zakończone; opisane wyżej granice implementacji.
- [x] P4: reset hasła i kontrole, archiwum niedostępne bez osobnej decyzji.
- [x] P5: backup/restore/import/eksport w granicach opisanych formatów, testy na syntetycznych danych.
- [x] P6: API/widget contract i wersja, testy lokalne.
- [x] CI exact SHA — checks, browser, AMD64 i ARM64 success.
- [x] Jeden kompatybilny blok aktualizacji do `bloki.md` z datą/godziną CET, pełnym SHA i linkiem do CI.\n- [ ] Odbiór użytkownika na instancji testowej. Checklista w czacie. Bez publikacji produkcji/main/GHCR bez zgody.

## 6. Handover między modelami

1. Pobierz origin/dev, sprawdź lokalne zmiany i oba dokumenty. Zweryfikuj najnowszy HEAD i bieżący wynik Actions; nie nadpisuj zmian.
2. Pracuj w jednym spójnym bloku, tylko dev. Sprawdź rzeczywiste działanie (API i GUI), nie wstawiaj atrap.
3. Po każdym bloku, także przed przerwą, zapisz kod/testy i zaktualizuj niniejszy STATUS (checkpoint/SHA, fakty, wyniki, status odbioru, ograniczenia i następny krok). PLAN zmieniaj przy zmianach decyzji i zakresu; nie dubluj w nim bieżącego statusu. Archiwalny HANDOVER-B1 nie jest źródłem bieżącego stanu.
4. Po każdym bloku kodowym podaj właścicielowi działający blok aktualizacji na jego hoście, zachowujący dane, poprawną nazwę kontenera i dokładny SHA lub digest. Nie publikuj jego prywatnych ścieżek/poufnych danych w repo. Weryfikuj CI i nie obiecuj ukończenia przed odbiorem.

### Weryfikacja poprawki centrum zadań — 28.12.2026, 22:19 CET
- Pierwszy CI (52386163796) nie przeszedł tylko próby knowledge-browser: asynchroniczne ładowanie szczegółów pozwoliło zmienić stary filtr zamiast właściwego priorytetu. Reprodukcja z opóźnieniem odpowiedzi 350 ms, poprawka natychmiast wyświetla ekran ładowania i odrzuca spóźnione odpowiedzi. Cztery kolejne próby browser i 3/3 testy backendu wiedzy zaliczone. Następny pełny archiwalny CI sukces. Właściciel nie potwierdził jeszcze aktualizacji na instancji testowej.

## 28.12.2026, 22:23 CET — zgodność aktualizacji standalone
Właściciel uruchomił przekazany blok; zatrzymany bez zmian z komunikatem `Original compose labels unavailable`. Poprawka wyłącznie warstwy aktualizacji, bez zmiany kodu web/API 0.9.5-beta. Obsługa Compose i istniejącego kontenera uruchomionego przez docker run: odtworzenie rzeczywistej konfiguracji inspect, env/port/mounty/sieć/restart, backup danych, zatrzymany poprzedni kontener do odzyskiwania. Odrzuca nieobsługiwane opcje przed migracją. Dwa testy preflight guard przechodzą; ponowny CI oczekuje. Nie uruchomiono zmiany na serwerze. Nie uruchamiać poprzedniego bloku.\n
## 28.12.2026, 22:29 CET — poprawiony blok aktualizacji
Dokładny commit `archiwalny commit` archiwalny zapis (repozytorium prywatne) — wszystkie cztery zadania success (16/16, guard 2/2, trzy Chromium oraz smoke AMD64/ARM64). Kod aplikacji identyczny z poprzednim kandydatem; nowy mechanizm obsługuje uruchomienie docker-run i Compose. Blok najpierw wykonuje preflight, następnie aktualizuje. Poprzedni niedziałający blok usunięto. Nie uruchomiono na hoście właściciela, odbiór oczekuje.

## 28.12.2026, 22:44 CET — poprawka zaakceptowanego układu menu
Właściciel uruchomił betę i pokazał działający widok, zgłosił nieczytelne menu; zaakceptował makietę 22:36. Implementacja zatwierdzonego układu, dokładnego podpisu SPD i zachowania sekcji/grup, klawiatury, menu kontekstowego; poprawka wyboru pierwszej istniejącej strony przy pustej podsekcji. Brak zmian schematu i funkcji serwerowych poza MIME statycznego PNG. Lokalny lint i 3/3 realne próby Chromium PASS (w tym dotychczasowe sharing, attachment, PL/EN, mobile, collaboration, knowledge i nowe menu, grupy, logo). Pełny CI nowego SHA oczekuje. Odbiór właściciela nowej poprawki niepotwierdzony.

## 28.12.2026, 22:48 CET — wygląd zatwierdzony i zweryfikowany
Kod `archiwalny commit` archiwalny zapis (repozytorium prywatne) — wszystkie cztery zadania success (16/16, guard 2/2, trzy Chromium, AMD64 i ARM64). Zrzut właściciela potwierdził uruchomienie wcześniejszej bety i zachowanie menu/notesów; poprawiony widok oczekuje na jego odbiór. Aktualizacja kumulatywna w bloki.md, lista odbiorowa uzupełniona. Nie wykonano na instancji testowej przez asystenta.


## 28.12.2026, 23:04 CET — kosz, O SPDnote i przygotowanie wydania
Lokalna regresja 20/20 oraz dwa nowe testy Chromium PASS. Strona PL/EN sprawdzona na desktop i mobile; GitHub Pages jeszcze nieopublikowane. Dokumentacja bieżącego drzewa zneutralizowana, historia zawiera dawne dane identyfikacyjne i lokalne; nie zmieniono widoczności ani historii. Audyt rzeczywistego obrazu AMD64/ARM64 i CI — oczekują. Brak publikacji finalnej, odbiór właściciela oczekuje.

archiwalny CI: checks / wszystkie 5 przeglądarek success; budowa zatrzymana z powodu wykluczenia katalogu licencji przez .dockerignore. Skorygowano wykluczenie tylko dla docs/third-party; ponowny CI oczekuje.


## 28.12.2026, 23:14 CET — wydanie beta zweryfikowane
Kod `archiwalny commit` — DEV archiwalny CI success (20/20, 5 prób Chromium, kontenery AMD64/ARM64). Audit i publication 52395911195 success; każda architektura 28 dokładnie zgodnych plików aplikacji/licencji i 13 warstw, pusty /data, konfiguracja bez wykrytych prywatnych danych w zakresie testu. Release v0.9.5-beta prerelease, obraz GHCR 0.9.5-beta `sha256:0eda0d7bd03b7b6bab06aa28b84c815ce41da83c491ff4943245e1d1228a9672`. Beta domyślna, main niezmieniony. Strona PL/EN sprawdzona, publikacja dopiero po zmianie widoczności i włączeniu Pages. Aktualne pliki zneutralizowano; wcześniejsza historia pozostaje niezmieniona, wymaga odrębnej weryfikacji przed upublicznieniem. Wdrożenie i odbiór właściciela nadal oczekują.

## 28.12.2026 — korekta aktualizacji standalone po zgłoszeniu właściciela
Właściciel zgłosił poprawny preflight i build dokładnego kodu `archiwalny commit`, a następnie komunikat `Standalone create settings differ; no migration started`. Nie potwierdzono ponownie stanu instancji na hoście. Prawdopodobna przyczyna wynika bezpośrednio z porównania obu Dockerfile: poprzedni zaakceptowany obraz nie zawierał etykiety OCI `org.opencontainers.image.licenses`, a nowy obraz dziedziczy dokładną wartość `GPL-3.0-only`; stary helper porównywał wszystkie etykiety poza revision/version. Nie dysponujemy rzeczywistą różnicą inspect z hosta. Korekta dopuszcza wyłącznie tę konkretną odziedziczoną etykietę jako oczekiwany dodatek; pozostałe etykiety, env, porty, mounty, sieć, logowanie i ustawienia bezpieczeństwa nadal porównywane. Zatrzymany kontener próbny z dokładnego ID obrazu tworzy się i usuwa przed zatrzymaniem instancji; diagnostyka wymienia tylko nazwy rozbieżnych pól, bez wartości. Testy regresji dodano, CI oczekuje. Usunięto niedziałający blok 23:14. Kod aplikacji i opublikowany digest release niezmienione; helper należy pobrać z osobnego zweryfikowanego commitu. Nie wykonywano zdalnej aktualizacji.

### Weryfikacja poprawki helpera
Kod helpera `archiwalny commit` — lokalne syntetyczne guardy **4/4 PASS**; archiwalny zapis (repozytorium prywatne) **success wszystkich czterech zadań** (checks, pięć prób Chromium, start AMD64/ARM64). Blok przypięty oddzielnie do zatwierdzonego kodu aplikacji i SHA helpera przekazano właścicielowi 28.12.2026, 23:22 CET, po checks, przed zakończeniem niezależnych pozostałych zadań. Pełny wynik uzupełniono po zakończeniu CI. Zapisany w bloki.md. Nie zmieniono tagu prerelease, obrazu ani jego audytowanego digestu; nie odnotowano jeszcze potwierdzenia aktualizacji na hoście.

## 28.12.2026, 23:24 CET — menu: dalsze prace wstrzymane do jutra
Właściciel zauważył brak ikony przy O SPDnote, chce języka i motywu jako niezależnych kontrolek pomiędzy wyszukiwaniem i panelem użytkownika (Szukaj → Język → Motyw → użytkownik), a całą korektę menu odłożył do następnego dnia. Audyt kodu: brak lokalnej definicji ikony `info` mimo deklaracji w HTML. Wymagania odnotowano w PLAN.md; nie rozpoczęto zmian kodu, nie zmieniono wersji ani nie opublikowano nowego obrazu/release. Beta i main pozostały bez zmian. Poprawiony helper i blok 23:22 obowiązują nadal, odbiór właściciela oczekuje.

## Kandydat 0.9.5-beta.1 — drobna korekta nagłówka i About
Zaimplementowano osobne kontrolki Język/Motyw w zatwierdzonej kolejności Search → Language → Theme → User, alfabetyczne opcje PL/EN, trwałość ustawień i widoczną ikonę About. Zachowano pozostałe działania menu bez reorganizacji. Lokalna regresja 20/20, guard aktualizacji 4/4, guard audytu 4/4, składnia i rzeczywisty Chromium 1440/390/320 px PASS (kolejność, brak poziomego przepełnienia, ikony, zapis po odświeżeniu). Pełny CI oraz audyt nowego obrazu AMD64/ARM64 oczekują; nie publikujemy nowego prerelease przed potwierdzeniem. Wcześniejsze wydanie pozostaje niezmienione.

### Weryfikacja 0.9.5-beta.1 i publikacja oczekująca
Kod `6b30acc9f85cd2c509f2ac3ef4d86b4f1d519c0d` ma pełny [CI 52403261781](https://github.com/spdpcbuild-dev/spdnote/actions/runs/52403261781) success: 20/20, guard 4/4, testy audytu 4/4, sześć Chromium, AMD64/ARM64. Beta wskazuje ten zweryfikowany kod. Lokalny blok z publicznego repozytorium przekazano 28.12.2026, 23:58 CET i zapisano w bloki.md. [Audyt/publikacja 52403641603](https://github.com/spdpcbuild-dev/spdnote/actions/runs/52403641603): niezależny lokalny audyt **obu** obrazów success (28 zgodnych plików, 13 warstw, pusty /data), przed jakimkolwiek push; GHCR odrzuciło HEAD blob 403 Forbidden mimo poprawnego logowania. Manifest i prerelease pominięte; uprawnienia pakietu do wyjaśnienia. Nie opublikowano jeszcze beta.1 ani nie zmieniono latest/main. Odbiór właściciela niepotwierdzony.


29.12.2026, 00:05 CET: właściciel potwierdził uruchomienie poprawionego SPDnote 0.9.5-beta.1 z lokalnego bloku. Odbiór całości funkcji pozostaje otwarty. Publiczny obraz tamtego wydania nadal oczekuje na uprawnienie GHCR; kod lokalny i CI zaudytowane.

## 29.12.2026 — zrzuty witryny PL/EN
Dev commit `51c7b4608c0aec5d8638c42f6bf96779e9299aee`: zaktualizowano zrzuty z rzeczywistej aplikacji 0.9.5-beta.1 w dwóch językach (1280×770, osobne jednorazowe bazy, równoważne fikcyjne notesy), bez modyfikowania obrazu, wersji lub kodu aplikacji. Sprawdzono rzeczywiste elementy nagłówka i treść obu notatek; lokalny generator/check PASS, [dev Project page 52410052333](https://github.com/spdpcbuild-dev/spdnote/actions/runs/52410052333) check success. Beta zaktualizowana wyłącznie o zmiany witryny. [Beta Project page 52410123163](https://github.com/spdpcbuild-dev/spdnote/actions/runs/52410123163): check i publish success. Publiczne strony https://spdpcbuild-dev.github.io/spdnote/ i https://spdpcbuild-dev.github.io/spdnote/pl/ wskazują odpowiednio demo-en.png / demo-pl.png. Pobrane publicznie pliki mają dokładnie Git blob SHA `8ccf4f56137cef6b9034d888eeac213697b111d1` (EN) i `c41a7fcd207c55b0e975b5144822677335eb8d10` (PL), zgodne z nowym commitem. W EN rzeczywiście widoczny jest jeszcze polski przycisk „Powtórz checklistę”; zapisano korektę do PLAN na kolejny etap menu/i18n. Nie retuszowano zrzutu. GHCR beta.1 nadal oczekuje na uprawnienia pakietu; brak nowych obrazów i zmian main/latest.


## 29.12.2026 08:38 CET — Audited beta.1 published / Opublikowana beta.1 po audycie

**EN:** The owner granted the new repository Admin access to the package and changed its visibility at 08:30 CET. [Publication CI](https://github.com/spdpcbuild-dev/spdnote/actions/runs/52474223208) succeeded. AMD64 and ARM64 were each audited locally before upload and again after retrieval by immutable manifest: 28 exact application/license files, 13 layers, empty /data and safe config. Registry config SHA-256 and image IDs matched the independently audited artifacts. Prior retries stopped at the registry verification/metadata steps; the successful run validates the Docker-save config bytes and the pulled artifacts. [Prerelease v0.9.5-beta.1](https://github.com/spdpcbuild-dev/spdnote/releases/tag/v0.9.5-beta.1) points to tested source `6b30acc9f85cd2c509f2ac3ef4d86b4f1d519c0d`. Multiarch manifest `sha256:113c22883af66973bfaba718d978af652d00e44e490c0bf1ab1fc87533e948c8`. The owner's existing local beta.1 installation was confirmed at 00:05 CET; no additional local deployment is needed merely for publication. Anonymous pull has not been independently tested. Production/main and latest were not promoted.

**PL:** Właściciel o 08:30 CET nadał nowemu repo Admin do pakietu i zmienił jego widoczność. [CI publikacji](https://github.com/spdpcbuild-dev/spdnote/actions/runs/52474223208) zakończył się sukcesem. Obie architektury AMD64/ARM64 sprawdzono przed wysłaniem i ponownie po pobraniu po niezmiennym manifeście: 28 zgodnych plików aplikacji/licencji, 13 warstw, pusty /data, bezpieczna konfiguracja. SHA-256 konfiguracji i ID obrazów z rejestru zgodne z audytowanymi artefaktami. Wcześniejsze próby zatrzymały się na weryfikacji rejestru/metadanych; udana próba sprawdza rzeczywiste bajty konfiguracji z Docker save i pobrane artefakty. [Prerelease v0.9.5-beta.1](https://github.com/spdpcbuild-dev/spdnote/releases/tag/v0.9.5-beta.1) wskazuje przetestowany kod `6b30acc9f85cd2c509f2ac3ef4d86b4f1d519c0d`. Manifest obu architektur `sha256:113c22883af66973bfaba718d978af652d00e44e490c0bf1ab1fc87533e948c8`. Lokalna beta.1 potwierdzona o 00:05 CET; sama publikacja nie wymaga kolejnej aktualizacji u właściciela. Nie wykonano niezależnej próby pobrania anonimowego. Main i latest nie awansowały.

## 30.12.2026, 10:34 CET — GA4 na stronie projektu
Na polecenie właściciela dodano Google Analytics 4 do strony projektu (commit `774ac6bfceed3093e54255994092fec56bc4cd5c`, tylko `website/`; bez zmian kodu aplikacji, wersji i obrazu, przebudowa kontenera niepotrzebna). Osobna usługa GA4 „SPDnote”, publiczny identyfikator strumienia `G-SF6204B0T7` w `website/build.mjs`. Google wczytuje się dopiero po zgodzie; wybór można zmienić w „Ustawienia prywatności” w stopce strony, wycofanie zgody zatrzymuje pomiar i usuwa ciasteczka `_ga` i `_ga_SF6204B0T7`. Zasada „bez telemetrii” dotyczy aplikacji i pozostaje bez zmian. Automatycznie: generator/check PASS; Chrome EN 1280 px oraz PL 390 i 320 px PASS (brak żądań do Google przed zgodą i po odmowie, wczytanie po zgodzie, wycofanie, brak poziomego przepełnienia; odpowiedzi Google zastąpione w teście). Opublikowano z gałęzi `beta` 30.12.2026 za zgodą właściciela; `main` bez zmian do wersji finalnej. Test na żywo: brak żądań do Google przed zgodą, po zgodzie żądanie `g/collect` wysłane. Wykryto, że `cookie_prefix` nie zmienił nazw ciasteczek, więc wycofanie zgody ich nie usuwało; poprawiono na standardowe nazwy w kolejnym commicie.

## 30.12.2026, 12:36 CET — Google Search Console
Na polecenie właściciela dodano do angielskiej strony głównej publiczny tag weryfikacyjny Google Search Console (`verification` w `website/build.mjs`; nie usuwać, bo wygaśnie własność). Zmiana tylko strony projektu, bez przebudowy aplikacji. Generator i check PASS.


## 2026-12-30 — Public website / Strona produktowa

EN: Website-only change: interactive Compose generator on dev, with validation, copy, download and local-only inputs. Application version, image and releases unchanged. Promotion to beta requires a passing website check and browser test.

PL: Zmiana wyłącznie strony: interaktywny generator Compose na dev z walidacją, kopiowaniem, pobieraniem i lokalnym przetwarzaniem danych. Wersja aplikacji, obraz i wydania pozostają bez zmian. Promocja do beta wymaga zaliczonych testów strony i przeglądarki.
