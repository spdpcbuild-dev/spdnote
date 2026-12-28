// Ready-to-use templates are immutable and copied into the user's selected section.
const text=(v)=>({t:'text',v});
const paragraph=(v)=>({t:'p',c:[text(v)]});
const heading=(v)=>({t:'h2',c:[text(v)]});
const task=(label,extra={})=>({label,done:false,...extra});
export const BUILTIN_TEMPLATES=Object.freeze({
 'builtin-shopping':{name:'Lista zakupów',kind:'shopping',doc:[heading('Zakupy'),paragraph('Dopisz produkty i ilości, a w sklepie odhaczaj kolejne pozycje.')],tasks:[
  task('Pieczywo',{category:'Pieczywo'}),task('Mleko',{quantity:'1',unit:'l',category:'Nabiał'}),task('Owoce i warzywa',{category:'Owoce i warzywa'}),task('Pozostałe produkty',{category:'Inne'})]},
 'builtin-test':{name:'Test sprzętu / aplikacji',kind:'test',doc:[heading('Środowisko testowe'),paragraph('Urządzenie / wersja / data:'),heading('Cel i uwagi'),paragraph('Zapisz zakres testu oraz uwagi.')],tasks:[
  task('Sprawdź uruchomienie',{result:'pending'}),task('Sprawdź podstawowe funkcje',{result:'pending'}),task('Sprawdź zachowanie po restarcie',{result:'pending'}),task('Sprawdź zapis i odczyt danych',{result:'pending'}),task('Podsumuj wynik',{result:'pending'})]},
 'builtin-meeting':{name:'Notatka ze spotkania',kind:'note',doc:[heading('Data i uczestnicy'),paragraph(''),heading('Tematy'),paragraph(''),heading('Ustalenia'),paragraph(''),heading('Następne kroki'),paragraph('')],tasks:[]},
 'builtin-project':{name:'Plan projektu',kind:'check',doc:[heading('Cel'),paragraph(''),heading('Zakres'),paragraph(''),heading('Termin i odpowiedzialność'),paragraph('')],tasks:[task('Ustal wymagania'),task('Zaplanuj zadania'),task('Zrealizuj zakres'),task('Zweryfikuj wyniki')]},
 'builtin-todo':{name:'Lista zadań',kind:'check',doc:[heading('Priorytety'),paragraph('')],tasks:[task('Najważniejsze zadanie'),task('Kolejne zadanie')]},
 'builtin-week':{name:'Plan tygodnia',kind:'note',doc:[heading('Najważniejsze cele'),paragraph(''),...['Poniedziałek','Wtorek','Środa','Czwartek','Piątek','Sobota','Niedziela'].flatMap(day=>[heading(day),paragraph('')]),heading('Podsumowanie tygodnia'),paragraph('')],tasks:[]},
 'builtin-deployment':{name:'Checklista wdrożenia IT',kind:'test',doc:[heading('System / wersja'),paragraph(''),heading('Plan wdrożenia i wycofania'),paragraph(''),heading('Uwagi po wdrożeniu'),paragraph('')],tasks:[
  task('Wykonaj kopię danych i konfiguracji',{result:'pending'}),task('Sprawdź wymagania i zależności',{result:'pending'}),task('Zweryfikuj uruchomienie usług',{result:'pending'}),task('Sprawdź logowanie i uprawnienia',{result:'pending'}),task('Sprawdź działanie po restarcie',{result:'pending'}),task('Zapisz wynik testu i decyzję o odbiorze',{result:'pending'})]},
 'builtin-documentation':{name:'Dokumentacja techniczna',kind:'note',doc:[heading('Nazwa systemu i przeznaczenie'),paragraph(''),heading('Środowisko i zależności'),paragraph(''),heading('Instalacja i konfiguracja'),paragraph(''),heading('Obsługa i rozwiązywanie problemów'),paragraph(''),heading('Backup i odtwarzanie'),paragraph('')],tasks:[]},
 'builtin-trip':{name:'Lista przed wyjazdem',kind:'check',doc:[heading('Cel i termin wyjazdu'),paragraph('')],tasks:[task('Dokumenty'),task('Bilety lub rezerwacje'),task('Ubrania i rzeczy osobiste'),task('Ładowarki i elektronika'),task('Sprawdź prognozę pogody'),task('Zabezpiecz dom')]},
 'builtin-household':{name:'Checklista domowa',kind:'check',doc:[heading('Zadania domowe'),paragraph('')],tasks:[task('Uporządkuj kuchnię'),task('Opróżnij kosze'),task('Zaplanuj zakupy'),task('Sprawdź bieżące sprawy domowe')]}
});
