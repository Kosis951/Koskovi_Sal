# TK Koškovi pro Windows

Aplikace pro Windows v Rustu (Tauri 2) s vlastními obrazovkami (`dist/`):
kalendář sálu s přidáváním a úpravami akcí (`hall.js`), rozpis, info, deník,
lekce s trenéry (`lessons.js`), soustředění (`camps.js`) a Správa
(`admin.js`: akce, pravidelné tréninky, prázdniny, rozpis a žádosti z něj,
soustředění s přihláškami a rozpisem lekcí, uživatelé, historie změn; záložky
podle práv účtu). Data bere z API webu sal.tkkoskovi.cz přes Rust
(`src/main.rs`), který si pamatuje přihlášení. Instalátor (NSIS, české texty v `installer/Czech.nsh`) se
instaluje bez práv správce.

Sestavuje ji `.github/workflows/windows.yml` na Windows na GitHubu. Každé
sestavení má vlastní verzi 1.1.<číslo běhu>; z větve main jde do vydání
„windows-latest“ spolu s `version.json`. Odtud ji nabízí
app.tkkoskovi.cz/app/koskovi-sal-windows.exe (relay na NAS) a aplikace podle
něj sama nabídne aktualizaci: stáhne instalátor, zkontroluje SHA-256 a spustí
ho s `/P /UPDATE /R` (jen ukazatel průběhu, pak se znovu otevře).

Ikony se vytvoří při sestavení z ikony aplikace pro iPhone (`tauri icon`).
