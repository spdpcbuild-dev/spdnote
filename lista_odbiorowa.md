# Lista odbiorowa SPDnote 0.9.5-beta

Kandydat web, 28.12.2026, 22:48 CET, kod `archiwalny commit`, archiwalny zapis (repozytorium prywatne) — 16/16, guard 2/2, 3 Chromium, AMD64/ARM64 i OCR PL/EN success. Odbiór właściciela nowego układu oczekuje. [Bloki](bloki.md).

- [ ] Zaloguj się istniejącym kontem i sprawdź zachowanie dotychczasowych notesów, stron, kolorów i załączników. Zweryfikuj brak problemu origin.
- [ ] Utwórz testowy notes, grupę, sekcję, podstronę; zmień kolor, przenieś, skopiuj, usuń do kosza i przywróć. Dane pozostają dostępne po restarcie.
- [ ] Wklej obraz, dodaj PDF, checklistę, kod i rysunek; sprawdź podpis/rozmiar obrazu i zapis po przeładowaniu.
- [ ] Zaproś domownika linkiem/QR; udostępnij notes w trybie odczytu, zmień na edycję, sprawdź zapis z dwóch urządzeń i cofnięcie dostępu. Inne notesy pozostają prywatne. Zbieżne zmiany scalają się; konflikt jawny, bez utraty treści.
- [ ] Ustaw PIN (4–6 cyfr), sprawdź blokadę/expiry, przerwę łączności i odzyskanie szkicu po świeżej autoryzacji; brak ujawnienia chronionego widoku po utracie dostępu.
- [ ] Tagi, wyszukiwanie, linki/backlinks, szybka notatka, zadania z priorytetem/terminem/przypisaniem, powtórzenie checklisty, OCR polskiego testowego obrazu/PDF (lokalnie).
- [ ] Eksport Markdown/HTML i druk PDF, ZIP notesu; import SPDpage na kopii danych. Pełny backup opcjonalnie zaszyfruj, test restore wyłącznie na oddzielnej instancji, sprawdź ACL i załączniki.
- [ ] PL/EN, oba motywy, telefon i instalowalne PWA; odwołanie klucza API, statystyki, PIN wykluczony z widget API. Natywny widget SPDpage osobny etap.
- [ ] Przetestuj reset hasła testowego konta (jednorazowy link), wylogowanie poprzednich sesji, brak możliwości wglądu administratora do cudzych notesów.

Ograniczenia: scalanie trójstronne/polling, nie pełne CRDT; PDF druk z przeglądarki; HTML import tekst, brak .one/.onepkg; Android później. Odbiór nie oznacza produkcji. Nie kasuj jedynej kopii danych.

## Poprawki wyglądu zatwierdzone 22:36
- [ ] Lewy panel zawiera notesy i jednolite narzędzia; nie dubluje zakładek sekcji. Sekcje/grupy/podsekcje u góry; strony po prawej. Wszystko działa także klawiaturą i mobilnie.
- [ ] Widoczne i jednoznaczne przyciski Widok, Zarządzaj notesem, Zarządzaj sekcją, Zarządzaj stroną, Udostępnij; dotychczasowe operacje nadal działają. Przy pustej podsekcji domyślnie wybierana jest istniejąca strona.
- [ ] Stopka dokładnie jak SPDpage: ikona kawy, Designed by + logo SPDPC, ikona GitHub + SPDnote v0.9.5-beta, każdy odnośnik poprawny; na telefonie bez obcięcia.

## 0.9.5-beta — 28.12.2026, 23:14 CET
Kod `archiwalny commit`, archiwalny zapis (repozytorium prywatne), archiwalny zapis (repozytorium prywatne). Odbiór właściciela:
- [ ] Ręczne opróżnienie kosza z potwierdzeniem (użyj wyłącznie notatek testowych), przywracanie przed opróżnieniem, ochrona PIN i cudzych danych.
- [ ] Ustawienia automatycznego czyszczenia: domyślnie off/30 dni; dozwolone 7–90, niezaplanowane dane nie są kasowane. Test na fikcyjnych danych.
- [ ] O SPDnote w menu konta i ustawieniach, rzeczywista wersja, GPL, linki, kopiowanie informacji; ręczne sprawdzenie aktualizacji, bez automatycznej instalacji. Niedostępne repo obsługiwane czytelnym komunikatem.
- [ ] Potwierdź zachowanie istniejących danych, logowanie, współdzielone notesy, załączniki, mobilny układ i stopkę po aktualizacji.
- [ ] Po świadomej decyzji o historii i widoczności sprawdź README PL/EN oraz stronę produktu, pobranie obrazu i świeżą instalację na odrębnej instancji.

**29.12.2026, 00:05 CET:** [x] Właściciel potwierdził uruchomienie poprawionego 0.9.5-beta.1 po lokalnej aktualizacji. Pozostałe kroki odbioru nie są automatycznie zaznaczone jako zaliczone. Publiczny obraz GHCR jeszcze oczekuje na uprawnienia pakietu.


## 29.12.2026 08:38 CET — Public prerelease / Publiczny prerelease

**EN:**
- [x] [CI](https://github.com/spdpcbuild-dev/spdnote/actions/runs/52474223208): both architectures independently audited before and after upload; exact config and image digest verification.
- [x] [Release](https://github.com/spdpcbuild-dev/spdnote/releases/tag/v0.9.5-beta.1) verified, exact source and immutable multiarch manifest `sha256:113c22883af66973bfaba718d978af652d00e44e490c0bf1ab1fc87533e948c8`.
- [ ] Independent anonymous pull and fresh installation; full functional acceptance remains open. No production promotion.

**PL:**
- [x] [CI](https://github.com/spdpcbuild-dev/spdnote/actions/runs/52474223208): niezależny audyt obu architektur przed i po wysłaniu, kontrola konfiguracji i digestu obrazu.
- [x] [Release](https://github.com/spdpcbuild-dev/spdnote/releases/tag/v0.9.5-beta.1) zweryfikowany, dokładny kod i niezmienny manifest `sha256:113c22883af66973bfaba718d978af652d00e44e490c0bf1ab1fc87533e948c8`.
- [ ] Niezależne anonimowe pobranie i świeża instalacja; pełny odbiór funkcjonalny oczekuje. Brak awansu na produkcję.
