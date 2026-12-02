# TK Koškovi pro Windows

Aplikace pro Windows v Rustu (Tauri 2): okno s webem sal.tkkoskovi.cz, takže
umí všechno co web, s přihlášením, které si pamatuje. Odkazy mimo weby klubu
otevře v prohlížeči. Instalátor (NSIS) se instaluje bez práv správce.

Sestavuje ji `.github/workflows/windows.yml` na Windows na GitHubu; z větve
main jde do vydání „windows-latest“ a odtud ji nabízí
app.tkkoskovi.cz/app/koskovi-sal-windows.exe (relay na NAS).

Ikony se vytvoří při sestavení z ikony aplikace pro iPhone (`tauri icon`).
