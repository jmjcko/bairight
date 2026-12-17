---
id: 2
title: Počet doporučených produktů (1 až 10) jako samostatný poslední krok wizardu
type: REFACTOR
depth: light
ai_feature: false
size: L
cost_estimate_usd: 11.5
factory_standard_version: 4
approved_at: '2026-12-17T12:32:04+00:00'
---
# #2 Počet doporučených produktů (1 až 10) jako samostatný poslední krok wizardu
## Context
V minulém úkolu přibyla volba "Počet doporučených produktů" (3, 4 nebo 5). Je umístěná dole pod poslední otázkou wizardu, takže se nechová jako ostatní kroky. Má být samostatným posledním krokem a nabízet rozsah 1 až 10.
## Problem
Volba počtu je dnes součástí posledního kroku s otázkami a ne vlastním krokem, takže ji uživatel snadno přehlédne. Nabízí jen 3, 4 a 5. Rozšíření na 1 až 10 navíc dnes nefunguje: kontrola hodnoty přijímá jen 3, 4 a 5, a jiná hodnota se tiše změní na 3. Text promptu předpokládá aspoň 3 produkty, takže pro 1 a 2 vychází špatná věta a české tvary slov platí jen pro některé počty. Rozsah schválený v návrhu platí: mění se místo volby, rozsah, počet kroků, uložený postup a texty. Výběr a řazení doporučení se nemění. Mění se jen tvary slov v textech s počtem, a to kvůli rozsahu 1 až 10. Nadpisy s "Top {počet}" zůstávají s číslicí, jak bylo rozhodnuto při kontrole. To znamená, že pro 1 a 10 zní česky i anglicky méně přirozeně. Volba počtu na stránce se shrnutím před odesláním není součástí tohoto úkolu.
## Motivation
Chyba v umístění je lepší opravit hned, než si na ni uživatelé zvyknou. Hotovo je, když poslední krok wizardu obsahuje volbu 1 až 10, pod posledními otázkami volba není, a ostatní kroky (včetně kroku zkušenost na začátku), jejich pořadí, výběr a řazení doporučení zůstávají stejné.
## Requirements
- FR-1 [IDEA-1]: Počet doporučených produktů se volí v samostatném novém kroku, který následuje za posledním krokem s otázkami agenta. Krok zkušenost zůstává první (index 0) a pořadí ani obsah ostatních kroků se nemění. N je počet skupin kroků s otázkami. Nový krok má index N + 1 a wizard má celkem N + 2 kroků včetně kroku zkušenost a nového kroku. Uživatel může volit celé číslo od 1 do 10.
- FR-2 [idea]: Volba počtu, včetně řádku shrnutí "Počet doporučených produktů: {počet}", se už nezobrazuje pod posledním krokem s otázkami ani na jiném místě mimo nový krok. Text s počtem v hlavičce a na stránce výsledků se nemění.
- FR-3 [IDEA-1]: Nový krok se počítá do počtu kroků a do ukazatele postupu. Tlačítko pro odeslání se zobrazí až na novém kroku, na všech dřívějších krocích je tlačítko pro pokračování. Na nový krok se dá jít zpět a hodnotu upravit. Při návratu zpět a znovu dopředu zůstane zvolená hodnota.
- FR-4 [needed]: Při prvním zobrazení nového kroku, kdy uživatel nic nezvolil, je předvybraná hodnota 3.
- FR-5 [needed]: Sdílená kontrola počtu i typ a seznam nabízených hodnot přijímají pouze celá čísla 1 až 10 s výchozí hodnotou 3. Každá jiná hodnota (nečíselná, necelá, 0, 11 a víc, záporná, chybějící) se změní na 3. Stejnou sdílenou kontrolu používá klient i obě serverové cesty (chat a vyhodnocení universal agenta). Stávající testy, které předpokládají jen 3, 4 a 5 nebo konec wizardu na posledním kroku s otázkami, se upraví na nový rozsah a nový počet kroků.
- FR-6 [needed]: Počáteční krok se počítá na jednom místě ze všech zdrojů: z předaného počátečního indexu, z lokálního úložiště, z cloudového uloženého stavu wizardu a ze záložního stavu složeného z uložených cílových hodnot. Výsledný index se vždy ořízne do rozsahu 0 až N + 1, i když se mezitím změnil počet skupin N. Dokončený wizard se pozná podle příznaku dokončení nebo dokončeného promptu, nikoli podle indexu. Dokončený stav otevře výsledky a nový krok se mu nevnucuje, a to i když uložený index odpovídá starému počtu skupin. Při dokončení se ukládá index N + 1. Nedokončený uložený index N + 1 otevře krok s počtem a s uloženou hodnotou. Uložený nedokončený index N otevře poslední krok s otázkami, ze kterého uživatel pokračuje na nový krok.
- FR-7 [needed]: Uložená hodnota počtu 1 až 10 se po otevření wizardu obnoví. Chybějící nebo mimo rozsah se změní na 3. Dříve nepřípustná hodnota (např. 9) uložená v úložišti projde. U dokončeného uloženého stavu s počtem 3, 4 nebo 5 se hodnota zachová.
- FR-8 [needed]: Text promptu i souhrn skládaný serverem pro stránku výsledků se skládají jednou sdílenou pomůckou pro frázi s počtem a tvar slova (česky i anglicky), použitou na všech místech s počtem. V promptu nezůstane pevná číslice 3 pro žádnou hodnotu 1 až 10. Česky se podle počtu mění tvar slova "nejvhodnější" a "produkt" a "model". Počet 1: "nejvhodnější produkt", "model". Počty 2 až 4: "nejvhodnější produkty", "modely". Počty 5 až 10: "nejvhodnějších produktů", "modelů". Anglicky: "best product"/"model" pro 1 a "best products"/"models" pro 2 až 10. Vyhledávání a nahrazování textu se upraví tak, aby pokrylo všechny tyto tvary.
- FR-9 [needed]: Věty s počtem v promptu mají pro krajní hodnoty tento výstup. Odstavec o doplňujících pozicích "#2 až #n" se pro 1 vynechá celý, pro 2 zní "#2" a pro 3 a víc zní "#2 až #n". Věta "nejvýše n modelů" používá tvar slova z FR-8. Výčet "ne 1 nebo 2" (počty menší než zvolený) je pro 1 prázdný a věta se vynechá, pro 2 zní "ne 1" a pro 3 a víc je rostoucí výčet všech menších počtů (např. 10: "ne 1, 2, ..., 9"). Obrácený výčet je tedy takový, který není rostoucí. V žádném tvaru se nezobrazí prázdná položka ani položka nad zvolený počet. Funkce pro výčet menších počtů pro 1 nevrací text, který by se do věty vložil.
- FR-10 [needed]: Texty s počtem na straně klienta ("Top {počet} Recommendations", "Aktuální žebříček top {počet}", "Parametry & Top {počet}", "(počet: {počet})") zůstávají s číslicí a bez tvarů slov, jak bylo rozhodnuto při kontrole návrhu.
- FR-11 [needed]: Nový krok má vlastní název a nápovědu ve slovníku překladů, česky i anglicky, v tónu ostatních kroků a s plnou shodou obou jazyků. Nový text shrnutí se nezavádí.
- FR-12 [needed]: Volba počtu je skupina přepínačů s popiskem a se stejným chováním jako ostatní kroky s výběrem jedné hodnoty. Tab skupinu projde jednou, šipky mění zvolenou hodnotu a mezerník ji potvrdí. Zvolená hodnota je viditelně označená a zaměřený prvek má zřetelný fokus. Hodnotu lze zvolit i změnit jen klávesnicí.
- NFR-1 [needed]: Nový krok používá stejnou komponentu kroku, stejné třídy rozvržení a stejná písma jako ostatní kroky. Nemá emodži ani dekorativní ikony. Na šířce 320 px se 10 voleb zalomí do více řad bez vodorovného posunu stránky.
- NFR-2 [needed]: Změna splňuje kvalitu projektu: nula chyb TypeScriptu a všechny testy projdou.
## Non-goals
- Neměnit pořadí ani obsah ostatních kroků wizardu.
- Neměnit, jak AI doporučení vybírá a řadí; mění se jen počet v rozsahu 1 až 10.
- Not in this ticket: Ponechat jako volbu na stránce se shrnutím před odesláním
## Assumptions
- Size check: Je to dost malá a samostatná změna pro jeden úkol: nový krok na konci wizardu, odstranění volby z předchozího místa, rozsah 1 až 10 a texty v obou jazycích.
- What must not change: Zbytek wizardu, pořadí ostatních otázek včetně kroku "zkušenost" a způsob, jakým se počet promítne do promptu a doporučení, zůstávají stejné. Volba zmizí z původního místa pod poslední otázkou. Texty zůstávají v obou jazycích přes překladový slovník.
## Decisions
- Mají se nadpisy „Top {počet}“ u výsledků upravit tak, aby zněly přirozeně i pro 1 a 10, nebo je necháme s číslicí? → Nechat s číslicí
## Acceptance criteria
### AC-1 [auto] (FR-1, FR-3)
- **Given** wizard agenta s N skupinami kroků s otázkami
- **When** se vykreslí wizard
- **Then** má celkem N + 2 kroků, krok zkušenost má index 0 a krok s počtem má index N + 1 a je poslední
### AC-2 [auto] (FR-3)
- **Given** uživatel prochází kroky wizardu
- **When** je na posledním kroku s otázkami a na všech dřívějších
- **Then** vidí tlačítko pro pokračování a tlačítko pro odeslání se objeví až na kroku s počtem, ukazatel postupu počítá N + 2 kroků
### AC-3 [auto] (FR-2)
- **Given** uživatel je na posledním kroku s otázkami
- **When** se podívá pod otázky a na další místa wizardu
- **Then** nevidí volbu počtu ani řádek shrnutí s počtem a text s počtem v hlavičce a na stránce výsledků zůstává beze změny
### AC-4 [auto] (FR-4)
- **Given** uživatel poprvé otevře krok s počtem
- **When** nic nezvolí
- **Then** je předvybraná hodnota 3 a odeslání použije 3
### AC-5 [auto] (FR-1, FR-3)
- **Given** uživatel je na kroku s počtem
- **When** zvolí 1, pak 10, jde zpět a znovu dopředu
- **Then** je nabídka 1 až 10 a po návratu je zvolena poslední hodnota 10 a odeslání použije přesně tuto hodnotu
### AC-6 [auto] (FR-5)
- **Given** sdílená kontrola počtu
- **When** dostane 1, 5, 9 a 10 a pak 0, 11, -2, 3.5, text a prázdnou hodnotu
- **Then** vrátí první čtyři beze změny a všechny ostatní vrátí 3
### AC-7 [auto] (FR-5, FR-8)
- **Given** serverové cesty chat a vyhodnocení universal agenta
- **When** se zavolají s počtem 1, 10 a neplatnou hodnotou
- **Then** výsledný prompt obsahuje počet 1, 10 a 3 a obě cesty používají stejnou sdílenou kontrolu
### AC-8 [auto] (FR-6, FR-7)
- **Given** uložený rozpracovaný stav s indexem N + 1 a uloženým počtem 7, a stav s počtem 9
- **When** se wizard znovu otevře
- **Then** otevře se krok s počtem a zvolenou hodnotou 7 resp. 9; hodnota mimo rozsah nebo chybějící se změní na 3
### AC-9 [auto] (FR-6)
- **Given** uložený stav s indexem větším než N + 1, záporným indexem, nebo se změněným N po úpravě agenta
- **When** se wizard otevře z libovolného zdroje (předaný index, lokální úložiště, cloudový stav, záložní stav z cílových hodnot)
- **Then** index je oříznut do rozsahu 0 až N + 1 a otevře se platný krok
### AC-10 [auto] (FR-6, FR-7)
- **Given** uložený dokončený stav (příznak nebo dokončený prompt) se starým indexem rovným dosavadnímu počtu skupin a s počtem 3, 4 nebo 5
- **When** se wizard otevře
- **Then** zobrazí se výsledky, nový krok se nevnucuje a původní počet se zachová; uložený stav bez počtu použije 3
### AC-11 [auto] (FR-6)
- **Given** uživatel dokončí wizard na kroku s počtem
- **When** se uloží postup
- **Then** uložený index je N + 1 a wizard je označen jako dokončený
### AC-12 [auto] (FR-8)
- **Given** prompt složený pro každý počet 1 až 10 česky i anglicky
- **When** se zkontroluje text
- **Then** obsahuje přesné fráze podle FR-8 (např. cs: 1 "nejvhodnější produkt", 2 a 4 "nejvhodnější produkty", 5 a 10 "nejvhodnějších produktů"; en: 1 "best product", 2 až 10 "best products") a neobsahuje pevnou číslici 3 pro hodnoty jiné než 3
### AC-13 [auto] (FR-8, FR-9)
- **Given** prompt pro počty 1, 2, 3 a 10
- **When** se zkontrolují věty o pozicích, nejvýše n modelech a výčtu menších počtů
- **Then** pro 1 odstavec o pozicích a výčet menších počtů chybí, pro 2 je "#2" a "ne 1", pro 3 "#2 až #3", pro 10 "#2 až #10" a rostoucí výčet 1 až 9; žádná prázdná ani obrácená položka a tvary slova model odpovídají FR-8
### AC-14 [auto] (FR-8)
- **Given** souhrn skládaný serverem pro stránku výsledků
- **When** se složí pro 1, 2, 4, 5 a 10 česky i anglicky
- **Then** používá stejné tvary slov jako prompt podle FR-8
### AC-15 [auto] (FR-10)
- **Given** texty "Top {počet}", "Aktuální žebříček top {počet}", "Parametry & Top {počet}" a "(počet: {počet})"
- **When** se zobrazí pro počet 1 a 10
- **Then** obsahují číslici bez tvarů slov
### AC-16 [auto] (FR-11)
- **Given** slovník překladů
- **When** se zkontroluje název a nápověda nového kroku
- **Then** existují v češtině i angličtině, nejsou prázdné a nový text shrnutí nepřibyl
### AC-17 [auto] (FR-12)
- **Given** uživatel je na kroku s počtem a používá jen klávesnici
- **When** stiskne Tab, šipky a mezerník
- **Then** Tab projde skupinu přepínačů jednou, šipky mění zvolenou hodnotu v rozsahu 1 až 10, mezerník ji potvrdí, skupina má popisek a zvolená hodnota je označena
### AC-18 [auto] (NFR-1)
- **Given** krok s počtem na šířce 320 px
- **When** se zobrazí 10 voleb
- **Then** volby se zalomí do více řad bez vodorovného posunu stránky
### AC-19 [human] (NFR-1, FR-12)
- **Given** nový krok vedle ostatních kroků wizardu
- **When** člověk porovná vzhled
- **Then** krok používá stejnou komponentu, stejné třídy rozvržení a stejná písma, a nemá emodži ani dekorativní ikony a zřetelný fokus je vidět
### AC-20 [auto] (NFR-2, FR-5)
- **Given** celý projekt po změně včetně upravených stávajících testů (testy wizardu klikají na pokračování o jeden krok víc)
- **When** se spustí kontrola typů a testy
- **Then** nejsou žádné chyby TypeScriptu a všechny testy projdou
## Architecture impact
Změna zůstává v existujících vrstvách. Sdílená validace a typ počtu v src/lib/agent/universal-agent-schema.ts se rozšíří z 3–5 na 1–10 a převezmou ji klient i obě serverové cesty (chat a evaluate-universal-agent). Přibude jedna sdílená pomůcka pro frázi s počtem a tvary slov (cs/en), kterou využije sestavení promptu a přepis textu mise od agenta. Přepis mise bude rozšířený regex, který pokryje všechny tvary. DynamicAgentWizard.tsx dostane syntetický krok s počtem (index N+1) za skupinami otázek z Luke. Blok pod posledními otázkami se odstraní. Počet kroků, ukazatel postupu a podmínka pro tlačítko odeslání se přepočtou na N+2. Výpočet počátečního kroku se sjednotí na jednu funkci pro initialStepIndex, localStorage, cloudový wizardState a záložní stav z targetValues. Funkce ořízne index do 0..N+1 a dokončení pozná podle příznaku nebo dokončeného promptu. Přibudou překlady v cs a en a skupina přepínačů s roving tabindex. Úpravy page.tsx jsou minimální: texty s počtem zůstávají s číslicí a mění se jen předávání a validace hodnoty.
## Affected files
- modify `src/lib/agent/universal-agent-schema.ts`
- modify `src/app/api/agent/chat/route.ts`
- modify `src/app/api/agent/evaluate-universal-agent/route.ts`
- modify `src/components/DynamicAgentWizard.tsx`
- modify `src/app/page.tsx`
- modify `src/lib/i18n/translations.ts`
- modify `src/lib/agent/__tests__/recommendation-count.test.ts`
- modify `src/lib/agent/__tests__/chat-route-locale-and-compiled-prompt.test.ts`
- modify `src/components/__tests__/DynamicAgentWizard.test.tsx`
- modify `src/components/__tests__/RecommendationCountResultViews.test.tsx`
- create `src/components/__tests__/RecommendationCountStep.test.tsx`
- create `src/lib/agent/__tests__/recommendation-count-phrases.test.ts`
## Risks
- Text mise pochází od agenta s libovolným zněním a dnes se přepisuje regexem. Přepis tvarů slov pro 1 až 10 v cs i en může minout nestandardní formulace nebo zasáhnout cizí číslice. Kontrolu je třeba omezit na konkrétní řetězce.
- Počáteční krok se dnes bere ze čtyř zdrojů a záložní stav z targetValues používá index = počet otázek, ne počet skupin. Chyba v ořezu nebo v rozpoznání dokončeného stavu může otevřít špatný krok nebo vnutit nový krok už dokončenému wizardu.
- Do wizardu zasahují tři až čtyři existující testy, které předpokládají odeslání na posledním kroku s otázkami. Po změně se v nich klikání na pokračování prodlouží o jeden krok.
- initialChatRequest jde modelu jako zpráva uživatele. Text „top {count} specific product choices“ nebo „(počet: {count})“ zůstává s číslicí, takže pro 1 vychází gramaticky špatně. Je to vědomé rozhodnutí, ale týká se kvality odpovědi modelu.
- Dříve nepřípustné hodnoty (například 9) v localStorage a v cloudovém stavu najednou projdou. Je třeba hlídat konzistentní chování klienta a serveru.
- AC-7 a AC-14 mluví o souhrnu skládaném serverem pro stránku výsledků, ale v kódu takový text zřejmě není (počet se skládá na klientu). Požadavek je potřeba před implementací zpřesnit nebo odstranit.
- Přepínače s roving tabindex a šipkami musí sedět na existující komponentu kroku. Test zalomení na 320 px je v jsdom jen kontrola použitých tříd.
- Vyšší počet kroků a více testovaných kombinací (10 hodnot × 2 jazyky × hraniční tvary) zvyšuje náklady na RED a na opravy.
## Technical notes
- Výchozí hodnota počtu zůstává taková, jaká je dnes (zachovat stávající default).
- Validace počtu (cesta v API a prompt) musí přijmout celé číslo 1 až 10; zkontrolovat všechna místa, kde je dnes omezení na 3 až 5.
- Nový krok doplnit do překladů v src/lib/i18n/translations.ts v cs i en a upravit související testy ve složkách __tests__.
- Krok se nemá počítat jako otázka z výzkumu Luke; přidává ho klient wizardu po dynamických otázkách.
- Requirements: FR-9 říká, že pomůcka vytvoří frázi a pevná „3“ nikde nezůstane. Věta o poslání (mission) ale pochází z textu agenta, který se dnes přepisuje regulárním výrazem. Ticket neříká, jak se tvar slov upraví v tomto volném textu. — Určit, jak se přepisuje text mise od agenta, který může mít libovolné znění: šablona se zástupným symbolem, nebo rozšířený přepis s tvary „1 nejvhodnější produkt
- Requirements: FR-10 a AC-14 mluví o „souhrnném textu na stránce výsledků, který skládá server“. V kódu žádný takový text nenajdu. Server vrací seznam doporučení a text s počtem se skládá na klientovi. Požadavek se tak nedá ověřit a může jít o zbytečný požadavek. — Pojmenovat konkrétní řetězec a soubor, který FR-10 myslí. Pokud takový řetězec neexistuje, FR-10 a AC-14 odstranit. Pokud se myslí init
- Requirements: FR-5 ponechává „Top {count}“, ale initialChatRequest se posílá chatu jako zpráva uživatele. Česká verze je „(počet: {count})“ a anglická „top {count} specific product choices“. Pro 1 vychází „top 1 specific product choices“, což je gramaticky špatně. To je v rozporu s FR-9 a FR-10, které požadují správné tvary slov. — Rozhodnout, zda se initialChatRequest, který jde modelu, přepíše p
- Acceptance criteria: AC-10 a FR-6 mluví o „čtyřech zdrojích“, ale kritérium je těžko ověřitelné. Pro záložní stav z cílových hodnot dnes platí index = počet otázek (questions.length), nikoli počet skupin. Ticket nerozlišuje počet otázek a počet skupin N a neříká, který z nich je správný. — Do FR-6 zapsat, že záložní stav má index vzniklý z N (nebo N + 1 pro dokončený wizard), a do AC-10 přidat kon
- Requirements: FR-6 a FR-7 si odporují při rozlišení starého uloženého indexu N. FR-6 říká, že se u nedokončeného wizardu otevře poslední krok s otázkami. FR-7 říká, že u dokončeného se nezobrazí nový krok. Neřeší se ale dokončený wizard bez příznaku dokončení a bez dokončeného promptu, ani to, co se stane při změně N, kdy index N + 1 starého agenta padne na jiný krok. — Doplnit tabulku rozhodování
- Acceptance criteria: AC-13 požaduje „v textu nezůstala pevná ‚3‘ pro jinou hodnotu než 3“. To je automaticky neověřitelné, protože prompt může legitimně obsahovat „3“ z jiných důvodů (například rady, rozsahy, jiná čísla v textu agenta). — Omezit kontrolu na konkrétní řetězce (mise, mandát, výčet „ne …“, věta o modelech) a sestavit je očekávanými hodnotami z tabulky tvarů, místo hledání znaku „3“.
- Requirements: FR-9 uvádí, že výčet „ne 1 nebo 2“ je pro n = 1 prázdný (vynechá se) a pro n = 2 zbývá „ne 1“. Ticket ale u listCountsBelow nepopisuje tvar pro n = 2 a anglickou/českou spojku. Také „věty o doplňujících pozicích“ a „o nejvýše n modelech“ nemají v tabulce uvedené konkrétní znění, takže AC-13 nejde napsat jednoznačně. — Přidat do FR-9 přesná znění vět pro n = 1, 2, 3 a 10 v obou jazycí
- Acceptance criteria: AC-16 a AC-18 jsou označena jako human, ale jde o kontroly, které se dají automatizovat. Třída šířky a omezení zalamování jde ověřit testem (použité třídy, žádné emodži). Podle pravidel týmu se kontrola kódu nebo procesu má dát na auto, nebo vypustit. — AC-18 převést na test (použitá komponenta, třídy, bez emodži v překladech). U AC-16 ponechat jen vizuální kontrolu zalomení n
- Requirements: FR-11 popisuje chování přepínačů (roving tabindex, šipky), ale chybí stavy kroku: co se stane při chybě odeslání, jak vypadá tlačítko odeslání při načítání a zda je „Zpět“ dostupné. Ticket také neříká, že popisek a nápověda se musí propojit se skupinou čtečky. — Uvést, že chování tlačítka odeslání (načítání, chyba) zůstává jako dnes na posledním kroku, a že název a nápověda kroku jso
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
