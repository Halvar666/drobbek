# Drobbek MOD 2.0.0b2

WebExtension pro Warforum, Firefox 142 a novější.
Interní (manifestová) verze: 2.0.0.9. ID: drobbek@warforum.xyz.
Výchozím bodem je uživatelsky ověřená b2a7. V b2 se mění pouze manifest.

## Podpis a vydání

1. Odešlete unsigned XPI jako novou verzi stávajícího doplňku v AMO (self-distribution / unlisted).
2. XPI vrácené Mozillou přejmenujte na `Drobbek-2.0.0b2-MOD-Firefox142-signed.xpi`. Neměňte jeho obsah.
3. Založte veřejný repozitář `Halvar666/drobbek` s větví `main`. Adresa musí odpovídat manifestu v již podepsaném XPI.
4. Vytvořte GitHub release s tagem `v2.0.0b2` a nahrajte k němu podepsané XPI pod uvedeným názvem.
5. Spusťte:
   ```bash
   python3 tools/make-update-manifest.py Drobbek-2.0.0b2-MOD-Firefox142-signed.xpi --tag v2.0.0b2
   ```
   Skript přečte verzi přímo z podepsaného XPI, zkontroluje ID, aktualizační URL,
   minimální verzi Firefoxu a přítomnost souborů podpisu, vypočítá SHA-256 a sestaví `updates.json`.
   Přítomnost souborů podpisu není kryptografické ověření; důvěryhodnost podpisu ověří Firefox.
6. Teprve po ověření dostupnosti podepsaného assetu zveřejněte aktualizovaný `updates.json` v kořeni větve `main`.

Do té doby zůstává seznam aktualizací prázdný. Nepublikujte unsigned XPI jako automatickou aktualizaci.

## Další verze

Zvyšujte číselnou verzi v `src/manifest.json`, zachovejte stejné ID a stejnou HTTPS aktualizační adresu.
Každou novou verzi nejdříve podepište u Mozilly, následně vydejte na GitHubu a aktualizujte manifest.
Firefox kontroluje aktualizace nativně; doplněk nepotřebuje vlastní časovač, dodatečná oprávnění ani stahování/spouštění vzdáleného kódu.

B1 podepsaná bez update_url se na b2 automaticky nepřepne. B2 je třeba jednorázově ručně nainstalovat.
Protože se nemění ID, Firefox může při běžné aktualizaci stávající instalace zachovat nastavení.

## Sestavení unsigned XPI

```bash
python3 tools/build.py dist/Drobbek-2.0.0b2-MOD-Firefox142-Mozilla-signing-unsigned.xpi
```

Skript balí pouze zdrojové soubory v `src/`, nikoli starší sestavení, testovací data nebo podpisy.
