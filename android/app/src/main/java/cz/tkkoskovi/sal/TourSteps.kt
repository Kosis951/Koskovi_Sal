package cz.tkkoskovi.sal

// Generated from navod/navod.json by scripts/navod.mjs, do not edit.
internal val tourSteps = listOf(
    TourStep(
        "/", null, "Vítej v TK Koškovi!",
        "Za minutku ti ukážu, kde co najdeš – na smyšlených ukázkových datech, tvoje skutečná se vrátí hned po průvodci. Můžeš ho kdykoli přeskočit a pustit si ho znovu v Účtu.",
        "12:00",
    ),
    TourStep(
        "/", TourTarget.HallStatus, "Je sál volný?",
        "Tady hned vidíš, co je v sále právě teď. Zelená = sál je volný a můžeš přijít trénovat. Červená = obsazeno, šedá = zavřeno.",
        "12:00",
    ),
    TourStep(
        "/", TourTarget.HallStatus, "A co je „Čeká na úklid“?",
        "Tohle není obsazeno! Akce už skončila a sál je volný, klidně můžeš trénovat. Jen po ní ještě nikdo nepotvrdil úklid – kdo sál uklidí, klepne na „Uklidil jsem sál“.",
    ),
    TourStep(
        "/", TourTarget.CalendarCard, "Kalendář sálu",
        "Klepni na den a uvidíš jeho program. Přetažením prstem doleva nebo doprava přepneš týden či měsíc. Po přihlášení tu uvidíš i svoje lekce a soutěže.",
    ),
    TourStep(
        "/", TourTarget.DayCard, "Program dne",
        "Akce, tréninky i volné časy vybraného dne. Štítek „Čeká na úklid“ u akce neznamená obsazeno – po jejím konci je sál volný. Klepni na trénink a dej vědět, jestli přijdeš.",
    ),
    TourStep(
        "/lekce", TourTarget.Lessons, "Lekce u trenérů",
        "Volné termíny tvého trenéra. Klepni na termín, objednej si lekci a trenér ji potvrdí.",
    ),
    TourStep(
        "/lekce", TourTarget.Lessons, "Vykřičník u lekce",
        "Vykřičník u lekce znamená, že je před ní volno. Den předem se lekce posune na začátek volna a ty posun potvrdíš do hodiny. Trenér může posun při potvrzení vypnout.",
    ),
    TourStep(
        "/rozpis", TourTarget.ScheduleMine, "Rozpis externího trenéra",
        "Když přijede externí trenér, přepni nahoře v Lekcích na jeho rozpis. Tvoje lekce najdeme podle příjmení, zvýrazní se a připomeneme ti je hodinu předem.",
    ),
    TourStep(
        "/rozpis", TourTarget.ScheduleSignup, "Zápis na volný čas",
        "Když je otevřený zápis, klepni u volného času na Zapsat se a lekce je tvoje. Na lekci přijď 15 minut předem. Odepsat se můžeš do týdne před příjezdem trenéra. Když je plno, přidej se mezi náhradníky.",
    ),
    TourStep(
        "/rozpis", TourTarget.ScheduleMine, "Prohození s jiným párem",
        "Klepni na svou lekci v rozpisu, zvol Přesunout a vyber lekci páru, se kterým se chceš prohodit. Ostatní to potvrdí v aplikaci. Požádat jde nejpozději 4 hodiny před lekcí, potvrdit 2 hodiny před.",
    ),
    TourStep(
        "/burza-lekci", TourTarget.Market, "Burza lekcí",
        "Nemůžeš na lekci? V Burze ji nabídni k výměně, přenechej ji nebo prodej. Vyber si trenéry, jejichž nabídky chceš sledovat, a přijde ti upozornění.",
    ),
    TourStep(
        "/info", TourTarget.Info, "Info z klubu",
        "Nahoře jsou oznámení od klubu. U některých můžeš hlasovat nebo dát zájem o lekce. Pod nimi najdeš, co se právě děje: externího trenéra, akce v sále, soustředění i své přihlášky.",
    ),
    TourStep(
        "/info", null, "Soutěže",
        "V Infu otevři Soutěže a uvidíš, kde páry z klubu tančí a jak dopadly. Zvonečkem u páru si zapneš upozornění na jeho výsledky.",
    ),
    TourStep(
        "/profil", TourTarget.Settings, "Nastavení aplikace",
        "Tady si zapneš upozornění: oznámení klubu, obsazený sál, úklid nebo připomínku své lekce s odpočtem. Vybereš si tu i světlý nebo tmavý vzhled.",
    ),
    TourStep(
        "/profil", TourTarget.Partner, "Partner/ka",
        "Tančíte každý na svůj účet? Najdi partnera nebo partnerku a uvidíte lekce společně.",
    ),
    TourStep(
        "/profil", null, "Problém nebo nápad",
        "Něco nefunguje nebo ti něco chybí? Klepni na otazník nahoře v Účtu a napiš nám to. Odpovíme ti v chatu tady v Účtu.",
    ),
    TourStep(
        "/profil", null, "Hotovo!",
        "Průvodce i podrobný Návod a novinky najdeš kdykoli v Účtu. Ať se ti dobře tančí!",
    ),
)
