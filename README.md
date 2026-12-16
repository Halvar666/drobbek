# Drobbek MOD

Rozšíření pro Firefox určené pro uživatele a moderátory W.A.R. fóra (Warforum). Navazuje na původní Drobbek a rozšiřuje možnosti práce s příspěvky, prohlížení témat a správu diskusních sekcí.

**Aktuální verze:** 2.0.0 Beta 2 (interní verze 2.0.0.9)  
**Kompatibilita:** Mozilla Firefox 142 a novější  
**Jazyk rozhraní:** čeština

## Funkce

### Psaní a editace příspěvků

- Změna velikosti editačního pole včetně zapamatování jeho velikosti pro další použití.
- Panel smajlíků včetně české a slovenské vlajky a vkládání na pozici kurzoru.
- Panel BBCode pro rychlou odpověď: tučné písmo, kurzíva, podtržení, citace, kód, seznam, obrázek, odkaz a skrytý obsah. Značky lze vložit na pozici kurzoru nebo jimi obalit označený text.
- Lokální živý náhled příspěvku dostupný před jeho odesláním.
- Číslování skutečných řádků textu v editoru, nikoli každého vizuálně zalomeného řádku.
- Průběžná kontrola správnosti BBCode při psaní i editaci staršího příspěvku.
- Rozpoznávání chybějících, přebytečných a nesprávně spárovaných značek, chybějících hranatých závorek a lomítek.
- Barevné zvýraznění místa chyby, zvýraznění čísla řádku a navigace kliknutím na chybové hlášení. Kontrola respektuje doslovný obsah bloků CODE, NOPARSE a PRE.
- Závěrečné upozornění na možné chyby BBCode před odesláním s možností pokračovat nebo se vrátit k editaci.
- Funkce **Najít a nahradit** pomocí klávesové zkratky `Ctrl+Shift+F` v editoru – hromadné nahrazení zadaného textu.
- Klikací nicky pro vložení uživatelského jména do rychlé odpovědi.
- Rychlá citace příspěvku do rychlé odpovědi tlačítkem RQ v podporovaných strukturách stránky.

Číslování řádků a kontrolu BBCode lze používat nezávisle. Náhled je orientační; výsledné formátování příspěvku určuje fórum. Dostupnost klikacích nicků a rychlé citace závisí na struktuře stránky a přítomnosti rychlé odpovědi.

### Šablony příspěvků

- Vytváření vlastních pojmenovaných textových a BBCode šablon.
- Úprava, odstranění a změna pořadí uložených šablon.
- Vložení vybrané šablony do editoru na pozici kurzoru.
- Kopírování obsahu šablony do systémové schránky.

Šablony se spravují v nastavení. Pro rychlý přístup slouží nabídka Drobbka na nástrojové liště Firefoxu.

### Prohlížení témat

Nezávislé nastavení zobrazení:

- Skrýt avatary.
- Skrýt hodnosti.
- Skrýt podpisy.
- Skrýt doplňující údaje o uživatelích.

Filtry příspěvků v otevřeném tématu:

| Filtr | Význam |
| --- | --- |
| Všechny | Obnoví zobrazení všech příspěvků na stránce. |
| Pouze s odkazy (CODE) | Příspěvky s rozpoznaným odkazem v bloku CODE. |
| Pouze bez odkazů (CODE) | Příspěvky bez takového odkazu. |
| Pouze moderátorské | Příspěvky autorů s rozpoznanou moderátorskou nebo administrátorskou hodností. |
| Pouze vlastní | Příspěvky přihlášeného uživatele. |
| Vlastní + reakce na mě | Vlastní příspěvky a příspěvky s rozpoznanou zmínkou vlastního nicku. |

Filtry jsou dostupné v nabídce doplňku a v kontextové nabídce stránky. Počet zobrazených příspěvků se uvádí v nabídce doplňku. Filtrování pouze mění aktuální zobrazení stránky, nemaže ani neupravuje příspěvky na serveru. Osobní filtry vyžadují rozpoznání přihlášeného uživatele.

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

## Instalace a aktualizace

1. Stáhněte podepsané XPI z [GitHub Releases](https://github.com/Halvar666/drobbek/releases).
2. V běžném Firefoxu 142 nebo novějším otevřete Správce doplňků (`about:addons`) a zvolte instalaci doplňku ze souboru.
3. Po instalaci obnovte otevřené stránky fóra.

Díky podpisu Mozilly není nutné používat Firefox ESR ani vývojové sestavení prohlížeče.

Přechod z Beta 1 na Beta 2 vyžaduje jednorázovou ruční instalaci, protože předchozí verze ještě neobsahovala aktualizační adresu. Následující podepsané verze budou dostupné prostřednictvím nativního aktualizačního mechanismu Firefoxu, využívajícího soubor [updates.json](updates.json).

## Vývoj

Zdrojový kód verze pro Firefox je v adresáři `src/`. Postup sestavení a vydání nové verze je v [RELEASING.md](RELEASING.md). Změny jednotlivých verzí najdete v [CHANGELOG.md](CHANGELOG.md).

Chyby a náměty lze hlásit v sekci [Issues](https://github.com/Halvar666/drobbek/issues).
