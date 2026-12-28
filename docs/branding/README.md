# SPDnote Atlantic — zatwierdzona identyfikacja

Status: zatwierdzona przez właściciela 28.12.2026 po korekcie znaku na biały kołonotatnik z mniejszą literą N. Zatwierdzony wcześniej układ makiety pozostaje bez zmian.

## Logotyp

Znak po korekcie właściciela: biały kołonotatnik z trzema pierścieniami grzbietu, mniejszą granatowo-kobaltową literą **N** na środku kartki i małą miętową zakładką. Granatowo-kobaltowy znak nie nawiązuje do logotypu OneNote. Działa na tle jasnym i ciemnym. W pasku aplikacji: 30 × 30 px, obok napis **SPD** w mocniejszej wadze i `note` w kolorze akcentu.

- [logo-mark.svg](logo-mark.svg) — znak, także jako favicon i ikona aplikacji (skalowalny wektor).
- [wordmark-light.svg](wordmark-light.svg) — pełny logotyp na jasnym tle.
- [wordmark-dark.svg](wordmark-dark.svg) — pełny logotyp na ciemnym tle.
- [tokens.css](tokens.css) — tokeny dla interfejsu; bez zewnętrznych usług i fontów. Wordmark używa Manrope/Segoe UI/systemowego zastępstwa, więc wygląd liter może minimalnie zależeć od dostępnych fontów.

## Paleta

| Rola | Jasny | Ciemny |
|---|---|---|
| Tło | #E9EFF6 | #101A28 |
| Panele | #F7F9FC | #152335 |
| Narzędzia | #EDF3F9 | #1B2B40 |
| Kartka | #FFFFFF | #1B293B |
| Tekst | #17283D | #EDF4FC |
| Tekst pomocniczy | #52667D | #B3C4D8 |
| Linie / podziały | #D8E1EC | #2C4056 |
| Akcent / akcje | #1D5FBE | #75B2FF |
| Tekst na akcjach | #FFFFFF | #08182D |
| Zaznaczenie | #E3EDFC | #233B58 |
| Wykonane / OK | #13724F | #69D9AD |
| Błąd / NOK | #B42332 | #FF9B9B |
| Ostrzeżenie | #9B560A | #F3BD70 |

Notesy zachowują indywidualne kolory. Dokument dziedziczy subtelny odcień koloru notesu (6% na kartce); kolor nie zastępuje czytelnych napisów. Mięta w logotypie nie oznacza ogólnego przycisku akcji; zieleń w UI służy pozytywnym statusom i wykonanym zadaniom. Czerwony z etykietą NOK to błąd, nie kolor dekoracyjny.

Kontrola kontrastu: tekst główny na kartce 14,92:1 (jasny), 13,28:1 (ciemny); tekst pomocniczy na panelu 5,60:1 i 8,92:1; tekst przycisku na akcencie 6,12:1 i 8,12:1; wszystkie sprawdzane podstawowe pary również dla akcentu, sukcesu, błędu i ostrzeżenia >= 4,5:1. To obliczenia dla podanych tokenów, nie pełny audyt WCAG.

Zastosowanie projektu: [makieta workspace.html](../mockups/workspace.html); podgląd desktop, telefon, jasny/ciemny. Interakcje lokalne, brak aplikacji i serwera. Składnia plików SVG/HTML/JS sprawdzona, renderowanie w prawdziwej przeglądarce do odbioru (brak binarnej przeglądarki w środowisku roboczym).
