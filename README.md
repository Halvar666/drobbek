# Drobbek MOD

Rozšíření pro Firefox určené pro uživatele a moderátory W.A.R. fóra (Warforum). Navazuje na původní Drobbek a rozšiřuje možnosti práce s příspěvky, prohlížení témat a správu diskusních sekcí.

**Verze:** [2.0.0b3](https://github.com/Halvar666/drobbek/releases/tag/v2.0.0b3) (interní verze 2.0.0.399)  
**Kompatibilita:** Mozilla Firefox 142 a novější  
**Jazyk rozhraní:** čeština

## Funkce

### Psaní a editace příspěvků

- Změna velikosti editačního pole včetně zapamatování jeho velikosti pro další použití.
- Panel smajlíků včetně české a slovenské vlajky a vkládání na pozici kurzoru.
- Panel BBCode pro rychlou odpověď: tučné písmo, kurzíva, podtržení, citace, kód, seznam, obrázek, odkaz, skrytý obsah a Spoiler. V lokálním náhledu lze Spoiler rozbalit. Značky lze vložit na pozici kurzoru nebo jimi obalit označený text.
- Lokální živý náhled příspěvku dostupný před jeho odesláním, s bezpečným vykreslováním DOM.
- Automatické ukládání konceptů (text a předmět) a jejich ruční obnova po obnovení stránky. Koncepty zůstávají v profilu Firefoxu, oddělené podle účtu, tématu, sekce či upravovaného příspěvku. Uložené kopie lze ručně mazat; vyprší po 30 dnech od posledního uložení. Po odeslání se automaticky nemažou. Soukromá okna a soukromé zprávy jsou vynechány.
- Číslování skutečných řádků textu v editoru, nikoli každého vizuálně zalomeného řádku.
- Průběžná kontrola správnosti BBCode při psaní i editaci staršího příspěvku.
- Rozpoznávání chybějících, přebytečných a nesprávně spárovaných značek, chybějících hranatých závorek a lomítek.
- Barevné zvýraznění místa chyby, zvýraznění čísla řádku a navigace kliknutím na chybové hlášení. Kontrola respektuje doslovný obsah bloků CODE, NOPARSE a PRE.
- Závěrečné upozornění na možné chyby BBCode před odesláním s možností pokračovat nebo se vrátit k editaci.
- Panel **Najít a nahradit** (tlačítko nebo `Ctrl+Shift+F` v editoru), doslovné vyhledávání s volbou rozlišování velikosti písmen, další/předchozí výskyt, jednotlivé nahrazení i hromadné nahrazení po potvrzení.
- Klávesové zkratky BBCode v samotném editoru: `Ctrl+B/I/U` (tučné, kurzíva, podtržení), `Ctrl+Alt+Q/C/H/L` (citace, kód, skrytý obsah, odkaz). Zkratky obalí vybraný text nebo vloží dvojici tagů na pozici kurzoru. Opakování při zachovaném výběru odebere přímo přilehlou dvojici odpovídajících tagů.
- Přechod na skutečný řádek podle čísla (tlačítko nebo `Ctrl+Alt+G`), nezávisle na číslování řádků. Samostatná volba zkratek a navigace; vyhledávání má vlastní existující volbu.
- Editační nástroje mají přednostně využívat nativní editační transakci prohlížeče, s náhradním postupem pomocí setRangeText; dostupnost nativního Zpět a klávesových zkratek může záviset na prohlížeči a prostředí.
- Klikací nicky pro vložení uživatelského jména do rychlé odpovědi.
- Rychlá citace viditelného textu příspěvku tlačítkem RQ i v klasickém Warforu.
- Citace označené části příspěvku pomocí plovoucího tlačítka.
- Vícenásobné citace: tlačítko + Citace přidá celý text nebo vybranou část do fronty; lze je jednotlivě odstranit či vložit všechny do odpovědi. Fronta je v paměti, oddělena podle tématu, účtu a karty; zůstává při stránkování a zanikne po zavření karty či restartu Firefoxu. Citace přebírají viditelný text a CODE bloky, ne obrázky nebo ostatní HTML formátování. Doslovné BBCode značky mimo CODE jsou při citaci neutralizovány, aby se neměnily v aktivní formátování. Vyžadují rozpoznaný formulář odpovědi.

Číslování řádků a kontrolu BBCode lze používat nezávisle. Náhled je orientační; výsledné formátování příspěvku určuje fórum. Dostupnost klikacích nicků a rychlé citace závisí na struktuře stránky a přítomnosti rychlé odpovědi.

### Prevence duplicit při zakládání tématu

- Při vyplňování předmětu nového tématu Drobbek zobrazuje až osm podobných názvů ze stejné sekce s odkazem a orientační mírou podobnosti.
- Lokální index se automaticky doplňuje z navštívených výpisů témat a z pokročilého generátoru seznamů; není nutné provádět nový plošný síťový dotaz. Výpis nemusí pokrývat celou sekci.
- Názvy se porovnávají bez ohledu na velikost písmen, diakritiku, interpunkci a běžné rozdíly v římských a arabských číslicích. Nepřesné shody jsou pouze kandidáty pro ruční ověření.
- Index je oddělený podle sekce, přihlášeného uživatele a instalace fóra; soukromá okna se neindexují. Obsahuje pouze názvy, identifikátory a datum posledního načtení. Maximálně 16 000 záznamů napříč sekcemi, nejvýše 24 sekcí/účtů. Data starší než 30 dní se při použití vyřazují, stáří přes 7 dní se označuje.
- Index lze pro danou sekci ručně smazat. Funkci lze vypnout v nastavení. Nezabraňuje odeslání příspěvku a nic na fóru nemění.

### Šablony příspěvků

- Vytváření vlastních pojmenovaných textových a BBCode šablon.
- Úprava, odstranění a změna pořadí uložených šablon.
- Vložení vybrané šablony do editoru na pozici kurzoru.
- Kopírování obsahu šablony do systémové schránky.

Šablony se spravují v nastavení. Pro rychlý přístup slouží nabídka Drobbka na nástrojové liště Firefoxu.

### Stav na liště Firefoxu

Zelený panáček označuje aktivaci Drobbka na podporované stránce. Na ostatních stránkách je červený. Původní ikony 16 × 16 px pocházejí z uživatelem poskytnutého doplňku drobbek@shabbi.cz.xpi. Jejich původní licence nebyla ověřena.

### Prohlížení témat

Dlouhé citace a bloky CODE lze sbalovat samostatně. Výchozí hranice je 300 px, v nastavení lze zadat 100 až 1 200 px. Tlačítko pod blokem zobrazí celý obsah a umožní jeho opětovné sbalení. Úprava se týká zobrazení stránky. Po změně voleb použijte **Uložit vše** a obnovte téma.

Nezávislé nastavení zobrazení:

- Skrýt avatary.
- Skrýt hodnosti.
- Skrýt podpisy.
- Skrýt doplňující údaje o uživatelích.

Filtry příspěvků v otevřeném tématu:

| Filtr | Význam |
| --- | --- |
| Všechny | V nabídce doplňku ponechá výběr autora. V kontextové nabídce zruší oba filtry. |
| Pouze s odkazy (CODE) | Příspěvky s rozpoznaným odkazem v bloku CODE. |
| Pouze bez odkazů (CODE) | Příspěvky bez takového odkazu. |
| Pouze moderátorské | Příspěvky autorů s rozpoznanou moderátorskou nebo administrátorskou hodností. |
| Pouze vlastní | Příspěvky přihlášeného uživatele. |
| Vlastní + reakce na mě | Vlastní příspěvky a příspěvky s rozpoznanou zmínkou vlastního nicku. |

Filtry jsou dostupné v nabídce doplňku a v kontextové nabídce stránky. Počet zobrazených příspěvků se uvádí v nabídce doplňku. Filtrování pouze mění aktuální zobrazení stránky, nemaže ani neupravuje příspěvky na serveru. Osobní filtry vyžadují rozpoznání přihlášeného uživatele.

#### Filtr podle autora

V nabídce pod zeleným panáčkem vyberte v poli **Autor** přezdívku a režim **Jen tento autor** nebo **Skrýt autora**. Číslo v závorce udává počet příspěvků autora na celé otevřené stránce, včetně těch, které už skryl jiný filtr. Pro zobrazení příspěvků jednoho autora s odkazy vyberte také **Pouze s odkazy (CODE)**.

Tlačítko **Zrušit filtr autora** nad příspěvky ponechá ostatní kritéria. **Zobrazit vše** nad příspěvky nebo **Zrušit filtry** v nabídce zruší oba filtry. Výběr se po obnovení stránky nebo přechodu na další stránku tématu smaže.

#### Pojmenování interních odkazů

Volba **Pojmenovávat interní odkazy názvy témat** v nastavení prohlížení nahrazuje viditelnou URL odkazu v příspěvku názvem cílového tématu. Kliknutí nadále otevře původní adresu, která je dostupná také v popisku odkazu. Funguje s odkazy na témata a jednotlivé příspěvky (`t=` a `p=`), včetně starších domén Warfora. Ručně pojmenované odkazy, obrázky, externí odkazy, bloky CODE a skrytý obsah se nemění. Při citování celého odkazu zůstává původní text URL.

Názvy se načtou z hlavičky cílové stránky prostřednictvím aktuálního přihlášení na Warforu. Požadavky probíhají postupně, maximálně 24 různých cílových adres na stránku. Stejná adresa se načte jen jednou. Pokud téma není dostupné nebo jeho název nelze jednoznačně zjistit, původní odkaz zůstane bez změny. Úprava je pouze vizuální a nezasahuje do uloženého BBCode. Výchozí stav je zapnuto, lze jej vypnout v nastavení a obnovit stránku.

### Moderátorské nástroje

#### IMG → CODE

- Výběr jednoho či více přímo zobrazených obrázků nebo klikacích miniatur bez omezení na předem určený seznam imagehostingů.
- Převod běžného obrázku na textový odkaz v CODE.
- U klikací miniatury převod celého bloku URL/IMG na CODE s cílovou adresou.
- Podpora historických domén Postimages, Pixhost a Pixxxels, včetně jejich subdomén.
- Při neshodě vykreslené adresy s původním BBCode nabídka ručního výběru zdrojových tagů s čísly řádků.

#### Odstranění obrázků

- Úplné odstranění vybraných obrázkových BBCode tagů včetně jejich adres.
- U klikacích miniatur odstranění celého bloku včetně vnějšího odkazu.
- Stejné párování starších adres a možnost ručního výběru jako při převodu.

Obě funkce mají samostatná tlačítka a samostatné nastavení. Drobbek otevře editační formulář a připraví změny k ruční kontrole; příspěvek nikdy sám neodešle. Není-li párování jednoznačné, automatická úprava se neprovede.

#### Moderátorský panel (MODCP)

- Volitelné přidání odkazů Upravit a Smazat přímo k příspěvkům v moderátorském panelu Warfora.
- Samotnou editaci či odstranění provádí standardní rozhraní fóra s jeho oprávněními a potvrzováním.

### Generování seznamů témat

Pokročilý generátor abecedních seznamů témat (topiců) určený pro moderátory Warfora.

- Načítání témat z vícestránkového výpisu vybrané sekce fóra.
- Automatické zjišťování stránkování, počtu stránek a průběhu načítání.
- Zobrazení aktuální stránky, celkového počtu stránek a uplynulého času.
- Podpora českého kódování i u starších stránek fóra.
- Vynechání rozpoznaných oznámení a důležitých témat, odstranění opakovaných výskytů stejného ID tématu.
- Zapamatování dříve použitých sekcí a jejich nabídka pro další generování.
- Výběr všech nebo jednotlivých počátečních písmen, skupiny 0–9 a skupiny symbolů.
- České abecední řazení včetně diakritiky a samostatného CH.
- Detekce možných duplicit podle normalizovaného názvu s tolerancí rozdílů ve velikosti písmen, diakritice, interpunkci a římských či arabských číslicích.
- Samostatný přehled skupin možných duplicit, označení DUP v seznamu a doplnění identifikátoru tématu, autora a informací o posledním příspěvku, jsou-li dostupné.
- Rozdělení rozsáhlých abecedních skupin na části s cílovým limitem 31 000 znaků pro snazší vkládání do příspěvků.
- Uživatelsky upravitelný BBCode formát hlavičky a jednotlivých řádků seznamu se zástupnými znaky `%letter`, `%title` a `%link`.
- Uložení vlastního formátu, obnovení výchozího formátu, editovatelný výstup a kopírování do schránky.

**Použití:** Otevřete výpis témat požadované sekce fóra a v kontextové nabídce stránky zvolte **Drobbek: Vytvořit seznam topiců (WAR forum)**. V otevřeném dialogu načtěte témata, zvolte písmena a vygenerujte seznam. Nalezené duplicity jsou kandidáty podle názvu, nikoli automaticky potvrzenými duplicitami; Drobbek je nemaže.

Vedle pokročilého generátoru je v nabídce na nástrojové liště dostupné i tlačítko **Seznam topiců** pro jednoduché kopírování seznamu. Tento starší rychlý režim sleduje stránkování nejvýše do 50 stran a nenabízí všechny možnosti pokročilého generátoru.

### Nastavení a ovládání

- Nastavení dostupné z nabídky doplňku i kontextové nabídky stránky.
- Volby pro editaci, prohlížení témat a moderátorské nástroje.
- Whitelist a blacklist domén pro omezení aktivace doplňku; ve výchozím stavu je povolen Warforum.
- Lokální ukládání nastavení, šablon, velikostí editačních polí a formátu generovaných seznamů.

Po změně nastavení použijte tlačítko **Uložit vše** a obnovte stránku fóra. Zobrazení avatarů, hodností, podpisů a detailů lze změnit také přímo v nabídce doplňku tlačítkem Použít.

### Záloha a obnova

V nastavení nejprve klikněte na **Uložit vše** a potom na **Exportovat JSON**. Soubor obsahuje nastavení, domény, šablony, formát seznamů a uložené rozměry editoru. Volitelné koncepty se ukládají jako nešifrovaný text.

Pomocí **Vybrat JSON** načtěte zálohu a zkontrolujte přehled změn. Import přepíše nastavení a šablony až po potvrzení. Pokud povolíte import konceptů, doplní se jen dosud chybějící platné koncepty. Tlačítko **Obnovit nastavení před importem** vrátí stav před posledním importem a ponechá doplněné koncepty.

## Instalace a aktualizace podepsané verze

1. Stáhněte podepsané XPI z [GitHub Releases](https://github.com/Halvar666/drobbek/releases).
2. V běžném Firefoxu 142 nebo novějším otevřete Správce doplňků (`about:addons`) a zvolte instalaci doplňku ze souboru.
3. Po instalaci obnovte otevřené stránky fóra.

Díky podpisu Mozilly není nutné používat Firefox ESR ani vývojové sestavení prohlížeče.

Přechod z 2.0.0b1 na novější verzi vyžaduje jednorázovou ruční instalaci, protože b1 ještě neobsahovala aktualizační adresu. Z verze 2.0.0b2 je b3 dostupná prostřednictvím nativního aktualizačního mechanismu Firefoxu, využívajícího soubor [updates.json](updates.json).

## Označování verzí

Veřejný název vydání je vždy ve tvaru `2.0.0b3`, interní číslo používá Firefox k instalaci a aktualizacím. V nabídce doplňku a nastavení se zobrazuje veřejný název; ve správci doplňků je veřejný název uveden v popisu a v položce verze je číselná hodnota.

| Veřejná verze | Interní verze Firefoxu |
| --- | --- |
| 2.0.0b1 | 2.0.0.1 |
| 2.0.0b2 | 2.0.0.9 |
| 2.0.0b3 | 2.0.0.399 |
| 2.0.0b4a1 (případné testování) | 2.0.0.401 |
| 2.0.0b4 (případné vydání) | 2.0.0.499 |

Od b3 je každé betě vyhrazen blok 100 interních čísel, z toho 01 až 98 pro předběžná sestavení a 99 pro výslednou betu. Předchozí interní čísla zůstávají platná; pro konečnou 2.0.0 je rezervováno 2.0.0.10000. Podrobnosti viz [RELEASING.md](RELEASING.md).

## Vývoj

Zdrojový kód verze pro Firefox je v adresáři `src/`. Postup sestavení a vydání nové verze je v [RELEASING.md](RELEASING.md). Změny jednotlivých verzí najdete v [CHANGELOG.md](CHANGELOG.md).

Chyby a náměty lze hlásit v sekci [Issues](https://github.com/Halvar666/drobbek/issues).

## Historie projektu

Drobbek MOD navazuje na původní komunitní doplněk pro Warforum, jehož autorem je na1k (aka shabbi). Poděkování patří také členům moderátorského týmu, kteří pokračovali v jeho údržbě. Nově samostatně implementované moduly konceptů, náhledu, citací, indexu názvů a rozšířeného ovládání editoru jsou označeny MPL-2.0; toto označení nepřelicencovává starší zděděný kód.
