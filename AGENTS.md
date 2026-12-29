# Instrukcja dla modeli rozwijających SPDnote

Pracuj wyłącznie na `dev`, chyba że właściciel wyraźnie zmieni tę decyzję. Przed każdą pracą pobierz najnowszy stan z origin/dev, sprawdź lokalne zmiany i przeczytaj w całości dwa dokumenty:
- [docs/PLAN.md](docs/PLAN.md) — aktualne wymagania, architektura, decyzje i harmonogram.
- [docs/STATUS.md](docs/STATUS.md) — rzeczywisty stan kodu, SHA, testy, następne zadania i blokery.

Nie nadpisuj pracy innego modelu, nie stosuj force-push. Pracuj na istniejącej strukturze i nie modyfikuj SPDpage. Nie wdrażaj na HomeLab ani na produkcję bez zgody właściciela; nie zapisuj prywatnych ścieżek/adresów/sekretów w repo.

Przed zakończeniem każdego bloku lub przerwą zapisz kod, testy i faktograficzny STATUS na `dev` (wykonane, automatycznie przetestowane, przetestowane przez właściciela, planowane, ograniczenia). Aktualizuj PLAN tylko przy zmianie zakresu lub decyzji. Sprawdź aktualny wynik CI i nie myl udanego buildu z odbiorem. Jeśli CI trwa, odnotuj to. Podaj właścicielowi gotowy blok aktualizacji DEV po każdej zmianie kodu, rzeczywisty SHA i checklistę odbioru. Zmiany tylko dokumentacji nie wymagają rebuild.

## Bloki wdrożeniowe
Każdy przekazany blok zapisz także w głównym pliku `bloki.md`: data i godzina przekazania (Europe/Warsaw), zakres, wersja, dokładny SHA kodu, link do CI i rzeczywisty wynik. Blok ma być samodzielny, obejmować wszystkie kompatybilne wcześniejsze poprawki i odtwarzać kontener z zachowaniem danych. Zaznacz wyraźnie, jeśli aktualizacja wymaga wcześniejszej migracji lub nie obejmuje starego środowiska. Nie modyfikuj bieżącego HEAD w trakcie publikacji obrazu; dokumentację wyniku zapisuj po zakończeniu CI. Checklista odbiorowa w czacie, nie jako dodatkowy obowiązkowy dokument na GitHubie.

Na koniec etapu każdej wersji (DEV, beta, RC) aktualizuj główny `lista_odbiorowa.md` z wersją, dokładnym SHA, potwierdzonym CI, scenariuszami i oczekiwanymi rezultatami oraz stanem odbioru właściciela; przekaż również w czacie. Usuń nieudane polecenia z `bloki.md` (przyczynę odnotuj w STATUS), nie pozostawiaj instrukcji do przypadkowego uruchomienia.

Wspólna stopka aplikacji: wzorzec SPDpage AppVersion, ikona kawy + Buy me a coffee, Designed by + oryginalna miniatura SPDPC 16×16, ikona GitHub + nazwa i rzeczywista wersja danej aplikacji oraz jej repo. Nie zmieniać zatwierdzonej wizualizacji bez zgody.

## Documentation and website language standard / Standard językowy dokumentacji i stron

Follow the mandatory [Documentation and website language standard](DOCUMENTATION_STANDARD.md).

Stosuj obowiązkowo [Standard językowy dokumentacji i stron](DOCUMENTATION_STANDARD.md).
