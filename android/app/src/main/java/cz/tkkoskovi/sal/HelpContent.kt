package cz.tkkoskovi.sal

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*

// Generated content of the in-app guide (same text as on iOS).
object HelpContent {
    const val VERSION = "1.2"

    val news = listOf(
        "Burza lekcí: výměna, přenechání nebo prodej lekce, sledování trenérů.",
        "Prohození lekcí v rozpisu externího trenéra s potvrzením obou párů: požádat jde do 4 hodin, potvrdit do 2 hodin před lekcí.",
        "Zapomenuté heslo přímo z přihlášení a odkaz na nové heslo ve Správě.",
        "Časy lekcí se při velkém písmu už nerozpadají na dva řádky.",
        "Tenhle návod: najdeš ho kdykoli v Účtu.",
    )

    val all = listOf(
        HelpTopic("results", Icons.Rounded.EmojiEvents, HelpAudience.All, true, "Soutěže a výsledky", "Info → Soutěže",
            "V Infu pod oznámeními otevřeš Soutěže: kde jsou páry z klubu přihlášené na 6 týdnů dopředu a o víkendu, kam postoupily a jaké mají umístění. Zvonečkem u páru si zapneš upozornění na jeho výsledky. Klepnutím na pár otevřeš jeho stránku: třída a body, přihlášky a výsledky za poslední rok. Hvězdičkou si ho přidáš do oblíbených a upozornění dostaneš ze všech jeho soutěží, i den před koncem přihlášek. Propoj účet se svým číslem IDT z ČSTS (karta Můj ČSTS) a uvidíš svoje soutěže, výsledky svého páru dostaneš samy a trenéři uvidí, kde porotují (večer předem přijde připomínka). Soutěž tvého páru se ti sama zapíše do Deníku (kolik kol, jak jste dopadli) a výsledek můžeš z detailu soutěže poslat trenérovi. Tlačítkem Moje soutěže do kalendáře si je přidáš do kalendáře v telefonu.",
            "/info"),
        HelpTopic("market", Icons.Rounded.SwapHorizontalCircle, HelpAudience.Dancer, true, "Burza lekcí", "Lekce → Burza",
            "Nemůžeš na svou potvrzenou lekci u trenéra? V Burze ji nabídni ostatním: buď k výměně za jinou lekci u stejného trenéra, nebo ji přenech či prodej (cenu napsat nemusíš). Kdo o ni má zájem, pošle žádost a ty ji potvrdíš. Platbu si domluvíte mimo aplikaci. Dole si vyber trenéry, jejichž nabídky chceš sledovat, a zapni si upozornění.",
            "/burza-lekci"),
        HelpTopic("swap", Icons.Rounded.SwapHoriz, HelpAudience.Dancer, true, "Prohození lekcí v rozpisu", "Lekce → Externí trenér",
            "Chceš se s jiným párem prohodit? Klepni na svou lekci v rozpisu, zvol Přesunout a vyber lekci, se kterou se chceš prohodit. Ostatní dostanou žádost a potvrdí ji tlačítkem Souhlasím, nebo ji odmítnou. Požádat jde nejpozději 4 hodiny před dřívější z obou lekcí, potvrdit nejpozději 2 hodiny před ní. Prohození platí, až souhlasí všichni, kdo mají účet. Jak to vypadá, vidíš nahoře v rozpisu.",
            "/rozpis"),
        HelpTopic("schedule", Icons.Rounded.EventNote, HelpAudience.All, false, "Rozpis externího trenéra", "Lekce → Externí trenér",
            "Když přijede externí trenér, najdeš tu jeho rozpis po dnech. Tvoje lekce najdeme podle příjmení, zvýrazní se a připomeneme ti je předem. Zrušit lekci jde do týdne před příjezdem trenéra, o přesun nebo prohození můžeš požádat nejpozději 4 hodiny před lekcí. Potom už jen osobně u organizátora.",
            "/rozpis"),
        HelpTopic("shift", Icons.Rounded.ErrorOutline, HelpAudience.Dancer, true, "Vykřičník a posun lekce", "Lekce → Trenéři",
            "Vykřičník u lekce znamená, že je před ní volno. Den předem se lekce posune na začátek volna a ty posun potvrdíš do hodiny. Trenér může při potvrzení posun vypnout, pak lekce zůstane ve svém čase a uvidíš to u ní.",
            "/lekce"),
        HelpTopic("week", Icons.Rounded.CalendarViewWeek, HelpAudience.Trainer, true, "Týdenní kalendář lekcí", "Lekce → Trenéři",
            "Jako trenér vidíš své lekce i jako kalendář na celý týden. Klepnutím do volna zapíšeš lekci, klepnutím na lekci ji potvrdíš, odmítneš nebo zrušíš. Při potvrzení můžeš vypnout posun, aby lekce zůstala v čase.",
            "/lekce"),
        HelpTopic("diary", Icons.Rounded.MenuBook, HelpAudience.Dancer, false, "Tréninkový deník páru", "Účet → Tréninkový deník",
            "Zapisuj tréninky a lekce, sleduj statistiky a zátěž vašeho páru. Poznámky od trenérů najdeš nahoře v části Od trenéra. Do deníku vidí partner/ka (s vlastním účtem) a trenéři, které si vyberete.",
            "/info"),
        HelpTopic("students", Icons.Rounded.Groups, HelpAudience.Trainer, false, "Žáci a poznámky do deníku", "Účet → Žáci",
            "Jako trenér tu najdeš deníky svých žáků. Ke každému záznamu můžeš připsat poznámku, pár ji uvidí v části Od trenéra.",
            "/info"),
        HelpTopic("camps", Icons.Rounded.Hiking, HelpAudience.All, false, "Soustředění", "Info",
            "Přihlášku na soustředění otevřeš v Infu. Odeslané přihlášky najdeš v Infu pod Moje přihlášky, i s platbou přes QR kód a se svými lekcemi z rozpisu soustředění. Přihlášku můžeš zrušit i sám/sama, storno se počítá podle počtu dní předem.",
            "/info"),
        HelpTopic("partner", Icons.Rounded.People, HelpAudience.Dancer, false, "Partner/ka", "Účet",
            "Tančíte každý na svůj účet? V Účtu si najdi partnera nebo partnerku. Pak uvidíte lekce i deník společně.",
            "/profil"),
        HelpTopic("notifications", Icons.Rounded.NotificationsActive, HelpAudience.All, false, "Upozornění", "Účet → Upozornění",
            "Vyber si, co chceš vědět: oznámení klubu, obsazený sál, úklid, připomínku své lekce nebo nové nabídky v Burze.",
            "/profil"),
        HelpTopic("feedback", Icons.Rounded.HelpOutline, HelpAudience.All, true, "Problém nebo nápad", "Účet → otazník nahoře",
            "Něco nefunguje, nebo ti v aplikaci něco chybí? Klepni na otazník v hlavičce Účtu a napiš nám to. Zprávu dostanou správci.",
            "/profil"),
        HelpTopic("password", Icons.Rounded.Key, HelpAudience.All, true, "Zapomenuté heslo", "Přihlášení",
            "Na přihlášení klepni na Zapomenuté heslo. Pošleme ti e-mailem odkaz na nové heslo (na e-mail z tvého profilu).",
            null),
        HelpTopic("admin", Icons.Rounded.AdminPanelSettings, HelpAudience.Admin, true, "Pro správce", "Správa",
            "Ve Správě najdeš i Problémy a nápady od uživatelů. U uživatele můžeš upravit e-mail a poslat mu odkaz na nové heslo. Oznámení v Infu jde poslat znovu jako upozornění.",
            null),
    )
}
