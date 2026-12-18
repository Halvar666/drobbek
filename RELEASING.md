# Drobbek MOD 2.0.0b3

- Veřejná verze 2.0.0b3, interní verze 2.0.0.399.
- Firefox 142+, ID `drobbek@warforum.xyz`.
- Výchozí sestavení b3a8 bylo uživatelsky ověřeno.
- Aktuální `updates.json` obsahuje podepsaná vydání b2 a b3. U budoucích verzí ponechte dosavadní feed beze změny, dokud nebude nové podepsané XPI dostupné.

## Sestavení

V kořenové složce projektu:

```bash
set -e
for test in tests/*-mock.cjs tests/regression-*.cjs
do
  node "$test"
done
python3 tests/release-test.py
python3 tools/build.py dist/Drobbek-2.0.0b3-MOD-Firefox142-Mozilla-signing-unsigned.xpi
```

Skript balí pouze soubory v `src/`. Testy, výstupy a podpisy nejsou součástí XPI.

## Podpis a vydání

1. Odešlete unsigned XPI jako novou verzi stávajícího doplňku v AMO (self-distribution / unlisted).
2. XPI vrácené Mozillou přejmenujte na `Drobbek-2.0.0b3-MOD-Firefox142-signed.xpi`. Neměňte jeho obsah.
3. Nejprve zveřejněte odpovídající zdrojový kód v hlavní větvi existujícího repozitáře `Halvar666/drobbek`. Vytvořte release s tagem `v2.0.0b3` odkazujícím na tento commit a nahrajte k němu podepsané XPI. U dalších vydání použijte příslušnou novou verzi.
4. Po ověření dostupnosti podepsaného XPI spusťte:

   ```bash
   python3 tools/make-update-manifest.py Drobbek-2.0.0b3-MOD-Firefox142-signed.xpi --tag v2.0.0b3
   ```

   Nástroj čte verzi a SHA-256 z podepsaného XPI, kontroluje ID, aktualizační adresu, minimální verzi Firefoxu, název souboru, tag a přítomnost souborů podpisu. Kryptografickou platnost podpisu ověří Firefox.

5. Zveřejněte aktualizovaný `updates.json` v kořeni větve `main`.

Nepublikujte unsigned XPI jako automatickou aktualizaci. Při instalaci podepsané b3 přes b2 se zachovává ID a přístup ke stávajícím nastavením. Uživatelé b1 bez aktualizační adresy potřebují ruční instalaci.

## Číslování verzí

| Veřejný název | Interní číslo | Vydání |
| --- | --- | --- |
| 2.0.0b1 | 2.0.0.1 | historická beta |
| 2.0.0b2 | 2.0.0.9 | historická beta |
| 2.0.0b3a8 | 2.0.0.17 | poslední test b3 |
| 2.0.0b3 | 2.0.0.399 | beta 3 |
| 2.0.0b4a1 | 2.0.0.401 | příklad dalšího testu |
| 2.0.0b4a2 | 2.0.0.402 | příklad dalšího testu |
| 2.0.0b4 | 2.0.0.499 | příklad další bety |
| 2.0.0 | 2.0.0.10000 | vyhrazeno pro finální vydání |

Pro betu N je interní čtvrtá složka 100 × N + 99. Pro test aK je 100 × N + K (K = 1 až 98). To zajistí rostoucí čísla v rámci všech testů a bet (N = 1 až 99); dosavadní čísla se zpětně nemění. Finální verze 2.0.0 má interní rezervovanou hodnotu 2.0.0.10000, případné následující 2.0.1 je opět vyšší.

Veřejné označení v menu, nastavení a názvu zálohy je odvozeno z manifestu modulem `src/version.js`. Nástroje pro sestavení a generování aktualizací kontrolují shodu s popisem, názvem XPI a tagem. Firefox používá v manifestu pouze číselnou verzi; pole version_name nepodporuje. Ve veřejných oznámeních používejte jednotně tvar 2.0.0bN.

Zachovejte stejné ID, HTTPS aktualizační adresu a vždy rostoucí verzi v manifestu. Podepsaný soubor nejdříve zveřejněte v release a až poté upravte aktualizační feed.
