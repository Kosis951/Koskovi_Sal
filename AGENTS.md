<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Návod, novinky a průvodce v aplikacích

Texty návodu, novinek i kroky průvodce pro iOS a Android jsou jen v `navod/navod.json`. Vygenerované soubory (`HelpContent.*`, `TourSteps.*`) ručně neupravuj.

- Každá změna, kterou uživatel aplikace uvidí, patří ve stejném commitu i do `navod/navod.json`: řádek do `news` aktuální verze a oprava témat (`topics`) a kroků průvodce (`tour`), kterých se týká. Popisuj skutečné názvy tlačítek a obrazovek.
- Nová verze: změň `version` a přidej její `news`. Číslo verze se samo přepíše v iOS i Android projektu.
- Štítek „Novinka“ dostanou témata, jejichž `since` je aktuální verze.
- Potom spusť `npm run navod`. Sestavení aplikací spadne, když soubory nesedí nebo verzi chybí novinky.
