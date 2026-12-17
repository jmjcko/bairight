---
id: 2
title: Počet doporučených produktů (1 až 10) jako samostatný poslední krok wizardu
type: REFACTOR
depth: light
ai_feature: false
size: L
cost_estimate_usd: 11.0
factory_standard_version: 4
approved_at: '2026-12-17T10:51:19+00:00'
---
# #2 Počet doporučených produktů (1 až 10) jako samostatný poslední krok wizardu
## Context
V minulém úkolu přibyla volba počtu doporučených produktů (3, 4 nebo 5). Je ale umístěná dole pod poslední otázkou wizardu, takže působí jako přídavek, ne jako krok.
## Motivation
Volba je dnes na špatném místě. Je lepší ji opravit hned, než si na ni uživatelé zvyknou. Nově bude samostatným posledním krokem wizardu, vzhledově shodným s ostatními kroky, a nabídne rozsah 1 až 10. Hotovo je, když poslední krok existuje, nabízí hodnoty 1 až 10 a původní místo pod poslední otázkou je prázdné. Zbytek wizardu zůstává stejný: pořadí a obsah ostatních kroků včetně kroku zkušenost a to, jak AI doporučení vybírá a řadí. Rozsah 1 až 10 ale mění sdílenou kontrolu hodnoty a tvary slov v promptu pro malé počty. Tyto změny jsou v ticketu výslovně. Přesná podoba ovládacího prvku (výběr čísla, posuvník) je k dohodě. Pro přístupnost ticket stanoví skupinu přepínačů (FR-9). Ponechání volby na stránce se shrnutím před odesláním do tohoto ticketu nepatří. Seznam dotčených souborů a přesné okolní věty promptu určí architekt. Ticket stanoví jen to, co musí platit. Samostatný řádek se shrnutím počtu schválený návrh nezahrnuje. Nový krok proto používá jen název a nápovědu.
## Requirements
- FR-1 [IDEA-1]: Volba počtu doporučených produktů je samostatný nový krok wizardu. Je zařazen za posledním krokem s otázkami agenta. Krok zkušenost zůstává první (index 0) a pořadí ani obsah ostatních kroků se nemění.
- FR-2 [needed]: Nechť N je počet kroků se skupinami otázek agenta. Wizard má celkem N + 2 kroků: zkušenost (index 0), N kroků s otázkami (indexy 1 až N) a nový krok (index N + 1). Počet kroků a ukazatel postupu nový krok zahrnují.
- FR-3 [IDEA-1]: Tlačítko pro dokončení a odeslání se zobrazí až na novém kroku. Na dosavadním posledním kroku s otázkami je tlačítko pro přechod na další krok. Z nového kroku lze projít zpět a hodnotu upravit.
- FR-4 [idea]: Volba počtu zmizí z původního místa pod poslední otázkou. Pod žádným krokem se nezobrazuje řádek shrnutí s počtem. Texty v hlavičce a na stránce s výsledky se nemění.
- FR-5 [needed]: Platný počet je celé číslo 1 až 10, výchozí hodnota je 3. Rozsah se rozšíří ve sdílené kontrole hodnoty a v typu, takže ji klient i obě serverové cesty (chat a vyhodnocení agenta) používají stejně. Každá jiná hodnota (mimo rozsah, neceločíselná, chybějící) se změní na 3. Stávající testy, které předpokládají jen 3, 4 a 5, se upraví.
- FR-6 [needed]: Při prvním zobrazení kroku je předvybraná hodnota 3. Uložená hodnota 1 až 10 se po opuštění a návratu do wizardu obnoví, tedy i dříve mimo rozsah platná 1, 2 a 6 až 10 a dříve uložená 3, 4 a 5. Uložená hodnota mimo rozsah nebo stav bez uloženého počtu dá 3.
- FR-7 [needed]: Dokončený wizard se pozná podle příznaku dokončení, ne podle indexu kroku. Uložený dokončený stav (včetně starého s indexem rovným dosavadnímu počtu skupin otázek) otevře výsledky a nový krok se nevnucuje. Rozpracovaný uložený krok zůstává na stejném kroku a index mimo rozsah 0 až N + 1 se ořízne na nejbližší platný krok.
- FR-8 [needed]: Prompt (na klientu i v chat route) obsahuje přesně zvolený počet ve všech místech, kde se počet uvádí: v misi, ve formátovacím pokynu a ve výčtu menších počtů. Tvary slov se řídí počtem. Čeština: 1 = „nejvhodnější produkt“, 2 = „2 nejvhodnější produkty“, 10 = „10 nejvhodnějších produktů“. Angličtina: 1 = „best product“, 2 = „2 best products“, 10 = „10 best products“. Mění se tedy nahrazování čísla i tvary slov. Výčet menších počtů nesmí být prázdný nebo obrácený: pro 1 se vynechá celý, pro 2 uvádí jen 1, pro 10 uvádí 1 až 9 vzestupně. Výběr a řazení doporučení se nemění.
- FR-9 [needed]: Ovládací prvek je skupina přepínačů s popiskem pro čtečku obrazovky, stejného typu jako u ostatních kroků. Tab vstoupí do skupiny a vystoupí z ní jednou. Šipky mění vybranou hodnotu a mezerník ji potvrdí. Zvolenou hodnotu lze změnit jen klávesnicí. Zvolená a zaostřená položka je zřetelně vidět. Na šířce 320 px se deset voleb zalomí bez vodorovného posunu.
- FR-10 [needed]: Nový krok má vlastní název a nápovědu ve slovníku překladů v češtině i angličtině, v tónu ostatních kroků a s plnou shodou obou jazyků.
- NFR-1 [IDEA-1]: Nový krok používá stejnou komponentu kroku, stejné třídy rozvržení a písma jako ostatní kroky, bez emodži a dekorativních ikon.
- NFR-2 [needed]: Změna prochází kontrolami kvality: nula chyb TypeScriptu a všechny testy projdou.
## Non-goals
- Neměnit pořadí ani obsah ostatních kroků wizardu.
- Neměnit, jak AI doporučení vybírá a řadí; mění se jen počet v rozsahu 1 až 10.
- Not in this ticket: Ponechat jako volbu na stránce se shrnutím před odesláním
## Assumptions
- Size check: Je to dost malá a samostatná změna pro jeden úkol: nový krok na konci wizardu, odstranění volby z předchozího místa, rozsah 1 až 10 a texty v obou jazycích.
- What must not change: Zbytek wizardu, pořadí ostatních otázek včetně kroku "zkušenost" a způsob, jakým se počet promítne do promptu a doporučení, zůstávají stejné. Volba zmizí z původního místa pod poslední otázkou. Texty zůstávají v obou jazycích přes překladový slovník.
## Decisions
- None
## Acceptance criteria
### AC-1 [auto] (FR-1, FR-2)
- **Given** wizard agenta s N kroky otázek
- **When** uživatel projde wizard od začátku
- **Then** kroky jdou v pořadí zkušenost (index 0), N kroků s otázkami, nový krok s indexem N + 1, celkem N + 2
### AC-2 [auto] (FR-3)
- **Given** wizard je na posledním kroku s otázkami
- **When** se vykreslí krok
- **Then** zobrazí se tlačítko dále a tlačítko pro odeslání chybí
### AC-3 [auto] (FR-2, FR-3, FR-9)
- **Given** wizard je na novém kroku
- **When** se krok vykreslí
- **Then** zobrazí se tlačítko pro odeslání, ukazatel postupu ukazuje N + 2 z N + 2 a nabízí se hodnoty 1 až 10
### AC-4 [auto] (FR-3)
- **Given** uživatel na novém kroku zvolil jinou hodnotu než výchozí
- **When** se vrátí o krok zpět a znovu na nový krok
- **Then** je vybraná naposledy zvolená hodnota a lze ji změnit
### AC-5 [auto] (FR-6)
- **Given** uživatel dosud nic nezvolil
- **When** se nový krok poprvé zobrazí
- **Then** je předvybraná hodnota 3
### AC-6 [auto] (FR-4)
- **Given** pod posledními otázkami a pod krokem zkušenost
- **When** se kroky vykreslí
- **Then** nezobrazuje se žádná volba počtu ani řádek shrnutí s počtem a texty v hlavičce a na stránce výsledků jsou beze změny
### AC-7 [auto] (FR-5)
- **Given** sdílená kontrola hodnoty
- **When** dostane 1, 2, 10, 3, 4, 5 a pak 0, 11, 2.5, text a prázdnou hodnotu
- **Then** platné hodnoty 1 až 10 vrátí beze změny a ostatní vrátí 3
### AC-8 [auto] (FR-5, FR-8)
- **Given** serverové cesty chat a vyhodnocení agenta
- **When** se zavolají s počtem 1, 10 a neplatnou hodnotou
- **Then** výsledný prompt obsahuje 1, 10 a u neplatné hodnoty 3, ve stejné kontrole jako na klientu
### AC-9 [auto] (FR-6)
- **Given** uložený stav s počtem 1, 9 nebo 10, dříve 3, 4 nebo 5, a bez počtu
- **When** se wizard znovu otevře
- **Then** hodnoty 1 až 10 se obnoví a stav bez počtu nebo s hodnotou mimo rozsah dá 3
### AC-10 [auto] (FR-7)
- **Given** uložený dokončený wizard včetně starého s indexem rovným dosavadnímu počtu skupin otázek
- **When** se wizard otevře
- **Then** zobrazí se výsledky a nový krok se nevnucuje
### AC-11 [auto] (FR-7)
- **Given** uložený rozpracovaný stav s indexem v rozsahu a s indexem větším než N + 1
- **When** se wizard otevře
- **Then** index v rozsahu zůstane na stejném kroku a index mimo rozsah se ořízne na poslední platný krok
### AC-12 [auto] (FR-8)
- **Given** počet 1, 2 a 10 v češtině i angličtině
- **When** se sestaví prompt
- **Then** obsahuje přesně fráze z FR-8, výčet menších počtů pro 1 chybí, pro 2 uvádí jen 1, pro 10 uvádí 1 až 9 vzestupně a nic není prázdné ani obrácené
### AC-13 [auto] (FR-9)
- **Given** nový krok se zaostřenou skupinou přepínačů
- **When** uživatel použije Tab, šipky a mezerník
- **Then** Tab vstoupí do skupiny a vystoupí z ní jednou, šipky mění hodnotu, mezerník ji potvrdí, skupina má popisek a hodnotu lze změnit jen klávesnicí
### AC-14 [human] (FR-9)
- **Given** okno o šířce 320 px a nový krok
- **When** se zobrazí všech deset voleb
- **Then** se zalomí bez vodorovného posunu a zvolená i zaostřená položka jsou zřetelně vidět
### AC-15 [auto] (FR-10)
- **Given** slovník překladů
- **When** se zkontroluje název a nápověda nového kroku
- **Then** oba texty existují v češtině i angličtině a krok je zobrazuje
### AC-16 [human] (NFR-1, FR-10)
- **Given** nový krok vedle ostatních kroků wizardu
- **When** se porovná vzhled
- **Then** používá stejnou komponentu kroku, stejné třídy rozvržení a písma, bez emodži a dekorativních ikon, a tón textů odpovídá ostatním krokům
### AC-17 [auto] (NFR-2)
- **Given** změna je hotová
- **When** se spustí kontrola typů a testy včetně upravených stávajících
- **Then** TypeScript hlásí nula chyb a všechny testy projdou
## Architecture impact
Změna je v klientovi wizardu a v sdílené logice počtu. V src/components/DynamicAgentWizard.tsx dnes platí totalSteps = stepGroups.length + 1 a isLastStep = currentStepIndex === totalSteps - 1. Volba počtu je blok vázaný na isLastStep (řádky ~1503-1545). Nový krok se přidá až v klientovi: totalSteps = stepGroups.length + 2, nový krok má index N + 1 a Luke otázky ani stepGroups se nemění. Bloky isLastStep a tlačítka Další/Odeslat se přepočítají. Ukazatel postupu a tečky se odvozují z totalSteps, takže se opraví samy. Blok pro počet se přesune do samostatného vykreslení kroku s indexem N + 1. Použije se stejná komponenta kroku a skupina radio s role=radiogroup, popiskem a nativními radio inputy (jeden tabstop, šipky vybírají). Na 320 px se volby zalomí (flex-wrap). Shrnutí (t.recommendationCount.summary) se přestane zobrazovat a klíč se nepoužije. Název a nápověda se přidají nebo upraví v src/lib/i18n/translations.ts (cs i en). Validace: normalizeRecommendationCount, typ a RECOMMENDATION_COUNT_OPTIONS v src/lib/agent/universal-agent-schema.ts se rozšíří na 1 až 10. Používají je klient, chat/route.ts i evaluate-universal-agent/route.ts a page.tsx, takže se server a klient shodnou automaticky. Mezerník u nativních radio nic dalšího nedělá; v testu stačí ověřit strukturu a změnu šipkou. Prompt: nahrazování čísla před 'nejvhodnější/best' a listCountsBelow se přepíše na řízenou šablonu podle FR-8. Čeština má 1 = jednotné číslo, 2-4 = první pád množného čísla, 5-10 = druhý pád. Angličtina má best product / best products. Výčet menších počtů je pro 1 prázdný (celá věta se vynechá), pro 2 je '1' a pro 10 je '1 až 9'. Šablona se nachází na dvou místech, v universal-agent-schema.ts a v chat/route.ts, a obě se musí upravit shodně, nejlépe přes jednu sdílenou pomocnou funkci. Uložený stav: dokončení se pozná podle příznaku isCompleted nebo neprázdného systemPrompt, ne podle indexu. Při dokončení se dnes ukládá stepGroups.length (řádky ~846 a ~861) a to se musí nahradit nebo ignorovat. Načtený index se ořízne na 0 až N + 1, záporný nebo neplatný index dává 0. Při načtení (řádek ~188) a při obnově stavu (~130 a ~158) se normalizuje i počet.
## Affected files
- modify `src/components/DynamicAgentWizard.tsx`
- modify `src/lib/agent/universal-agent-schema.ts`
- modify `src/app/api/agent/chat/route.ts`
- modify `src/app/api/agent/evaluate-universal-agent/route.ts`
- modify `src/app/page.tsx`
- modify `src/lib/i18n/translations.ts`
- modify `src/lib/agent/__tests__/recommendation-count.test.ts`
- modify `src/lib/agent/__tests__/chat-route-locale-and-compiled-prompt.test.ts`
- modify `src/components/__tests__/DynamicAgentWizard.test.tsx`
- modify `src/components/__tests__/RecommendationCountResultViews.test.tsx`
## Risks
- Index posledního kroku je pevně navázaný na stepGroups.length na více místech (init stavu, persistProgress, dokončení na řádcích ~846 a ~861). Chybná změna rozbije obnovení rozpracovaných nebo dokončených wizardů.
- Dokončený stav se dnes pozná nejednotně (isCompleted, neprázdný systemPrompt, index). Starý uložený index stepGroups.length by se po změně mohl zobrazit jako nový krok místo výsledků.
- Skloňování v promptu se duplikuje v klientovi a v chat route. Mise agentů jsou volný text s libovolným podstatným jménem, takže regex zachytí jen frázi před 'nejvhodnější/best'. U mis bez té fráze se tvar nezmění a ticket to neřeší.
- Texty mise v češtině s jiným podstatným jménem, například 'nejvhodnější boty', se neskloňují jako 'produkt'. Rozhodnutí o rozsahu skloňování musí padnout před implementací.
- Stávající testy a mocky předpokládají hodnoty 3 až 5 a blok pod posledním krokem. Úprava je rozptýlená přes 4 testovací soubory a snadno se přehlédne.
- Nativní radio nepotvrzuje mezerníkem. AC-13 v jsdom jde ověřit jen strukturálně (role, popisek, jeden tabstop, změna šipkou). Chování Tabu patří do human kritéria.
- Rozsah 1 až 10 se mění v typu. Výsledky a pohledy, které počet zobrazují (RecommendationCountResultViews), se musí zkontrolovat kvůli předpokladu, že počet je 3 až 5.
- Klíč překladu 'summary' zůstane nepoužitý a musí se buď odstranit, nebo ponechat bez volání. Test shody cs a en to zkontroluje.
## Technical notes
- Výchozí hodnota počtu zůstává taková, jaká je dnes (zachovat stávající default).
- Validace počtu (cesta v API a prompt) musí přijmout celé číslo 1 až 10; zkontrolovat všechna místa, kde je dnes omezení na 3 až 5.
- Nový krok doplnit do překladů v src/lib/i18n/translations.ts v cs i en a upravit související testy ve složkách __tests__.
- Krok se nemá počítat jako otázka z výzkumu Luke; přidává ho klient wizardu po dynamických otázkách.
- Requirements: FR-8 uvádí tvary slov jen pro 1, 2 a 10. Čeština ale tvary mění i jinde: 3 a 4 mají „nejvhodnější produkty“ a 5 až 9 mají „nejvhodnějších produktů“. Zadání nestanoví, jak se tvar odvodí pro ostatní čísla. — Do FR-8 dopsat pravidlo pro všechna čísla 1 až 10: 1 jednotné číslo, 2 až 4 první pád množného čísla, 5 až 10 druhý pád množného čísla. AC-12 rozšířit na 3 a 5 v češtině.
- Requirements: FR-8 předpokládá pevné podstatné jméno „produkt“. Mise agentů jsou ale volný text s vlastním podstatným jménem (například „3 nejvhodnější boty“) a regulární výraz zachytí jen číslo před „nejvhodnější/best“. Zadání neříká, jak se tvar mění u jiných podstatných jmen a v textech, kde fráze chybí. — Určit, zda se skloňuje jen pevná fráze s „produkt“ (a mise s jiným podstatným jménem se o
- Requirements: FR-7 mluví o „příznaku dokončení“, jako by existoval všude. V kódu ho ale nemají všechny uložené stavy. Wizard při dokončení ukládá index stepGroups.length (řádky ~846 a ~861 v DynamicAgentWizard.tsx) a příznak isCompleted se někde dopočítává jen z neprázdného systemPrompt. Zadání nestanoví, co je dokončený stav, když příznak chybí. — Určit zdroj příznaku (isCompleted z uloženého sta
- Requirements: FR-9 je vnitřně nejasný. „Šipky mění vybranou hodnotu a mezerník ji potvrdí“ neodpovídá nativním přepínačům (radio), kde šipka hodnotu rovnou vybere a mezerník nic dalšího nedělá. Věta „Zvolenou hodnotu lze změnit jen klávesnicí“ se dá číst jako zákaz myši a dotyku. — Přeformulovat: hodnotu lze změnit i klávesnicí (šipky vyberou, Tab opustí skupinu). Mezerník buď zrušit, nebo popsat
- Acceptance criteria: AC-13 jako auto kritérium ověřuje chování Tabu (vstup do skupiny a výstup z ní jednou) v testovacím prostředí. To je v jsdom nespolehlivé a je to chování prohlížeče, ne kódu. — Auto test omezit na strukturu: role radiogroup, popisek, jeden tabstop (roving tabindex nebo nativní radio) a změna šipkou. Chování Tabu přesunout do human kritéria AC-14.
- Requirements: Formát výčtu menších počtů je nejednoznačný. Dnešní listCountsBelow píše „1, 2 nebo 3“ (se spojkou), zatímco ticket říká „1 až 9 vzestupně“. Není jasné, zda se spojka a formát zachovají, nebo zda jde o rozsah. — Uvést přesný text pro 2, 3 a 10, například „1“, „1 nebo 2“ a „1, 2, …, 8 nebo 9“. Případně výslovně říct, že se formát zachovává.
- Requirements: FR-6 je zmatená větou „tedy i dříve mimo rozsah platná 1, 2 a 6 až 10“. FR-7 a AC-11 nedefinují ořez záporného nebo neceločíselného indexu. — FR-6 zjednodušit na: „obnoví se jakékoli celé číslo 1 až 10“. V FR-7 doplnit, že neplatný nebo záporný index dává krok 0 a index nad N + 1 dává N + 1.
## Definition of Ready
- [x] [auto] DOR-FORMAT: Ticket matches the factory standard
- [x] [auto] DOR-AC: Has acceptance criteria; FEATURE and BUG have at least one [auto] criterion
- [x] [auto] DOR-AC-IDS: Criterion ids are AC-1…AC-n, unique and in order
- [x] [auto] DOR-FEASIBLE: Architect judged it feasible
- [x] [auto] DOR-SIZE: Size is XS–L (XL must be split)
- [x] [auto] DOR-SIZE-BAND: Size matches the cost estimate
- [x] [auto] DOR-FILES: Affected files listed; modified/deleted files exist, created files do not
- [x] [auto] DOR-DOD: DoD contains every factory and project item; every [auto] item is a factory check or has a command
- [x] [auto] DOR-PROJECT: Project DoR/DoD files are valid
- [x] [auto] DOR-TYPE-SECTIONS: The type's required sections are present and non-empty
- [x] [auto] DOR-CATALOGUE: Every required catalogue item is resolved; no open question, no unapproved assumption
- [x] [auto] DOR-TRACE: Every story, requirement and eval is covered by an acceptance criterion; every criterion covers an id that exists
- [x] [auto] DOR-CRITIC: Every review question answered
- [x] [auto] DOR-AI: An AI feature has enough evals and failure probes for its depth
- [x] [auto] DOR-SCOPE: Every requirement says where it comes from
## Definition of Done
- [ ] [auto] DOD-TESTS: All tests pass
- [ ] [auto] DOD-AC-TESTS: Every [auto] acceptance criterion has a test that names its id
- [ ] [auto] DOD-LINT: Lint passes (skipped if no lint command)
- [ ] [auto] DOD-TYPECHECK: Typecheck passes (skipped if no typecheck command)
- [ ] [auto] DOD-BUILD: Build passes (skipped if no build command)
- [ ] [human] DOD-HUMAN-AC: Every [human] acceptance criterion is confirmed by the user at Gate 2
