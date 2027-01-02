"""Screenshots of the Android app on made-up data (src/debug/.../Demo.kt), taken
in an emulator by .github/workflows/android-screenshots.yml:
    python3 android/screenshots/run.py <folder for the pictures>
They also check that the app builds before a release.
"""
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

out = sys.argv[1]
app = "cz.tkkoskovi.sal"


def adb(*args, **kwargs):
    return subprocess.run(["adb", *args], check=False, capture_output=True, **kwargs).stdout


def start(account, url="/", *extra):
    adb("shell", "am", "force-stop", app)
    adb("shell", "am", "start", "-W", "-n", f"{app}/.MainActivity", "--es", "demo", account, "--es", "url", url, *extra)
    time.sleep(6)


def close_dialogs():
    """A slow emulator sometimes shows "… isn't responding" over the app."""
    adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
    xml = adb("exec-out", "cat", "/sdcard/ui.xml").decode("utf-8", "replace")
    if "isn't responding" in xml or "neodpovídá" in xml:
        tap("Wait") or tap("Počkat")
        time.sleep(1)


def shot(name):
    time.sleep(1.5)
    close_dialogs()
    with open(f"{out}/{name}.png", "wb") as file:
        file.write(adb("exec-out", "screencap", "-p"))
    print("shot", name, flush=True)


def tap(text, contains=False):
    """Taps the first thing with this text (or description)."""
    for _ in range(3):
        adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
        xml = adb("exec-out", "cat", "/sdcard/ui.xml").decode("utf-8", "replace")
        try:
            root = ET.fromstring(xml[xml.index("<?xml"):])
        except (ValueError, ET.ParseError):
            time.sleep(1)
            continue
        for node in root.iter("node"):
            for value in (node.get("text") or "", node.get("content-desc") or ""):
                if value == text or (contains and text in value):
                    x1, y1, x2, y2 = map(int, re.findall(r"\d+", node.get("bounds")))
                    adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))
                    time.sleep(2)
                    return True
        time.sleep(1)
    print("not found:", text, flush=True)
    return False


def scroll():
    adb("shell", "input", "swipe", "540", "1800", "540", "500", "400")
    time.sleep(1)


# Scrolls down until the text can be tapped.
def scroll_to(text):
    for _ in range(4):
        if tap(text):
            return
        scroll()


for setting in ("window_animation_scale", "transition_animation_scale", "animator_duration_scale"):
    adb("shell", "settings", "put", "global", setting, "0")
adb("shell", "cmd", "uimode", "night", "no")
# The app is started directly, so the launcher is not needed; on a slow
# emulator it would stop responding and cover the pictures with a dialog.
adb("shell", "pm", "disable-user", "--user", "0", "com.google.android.apps.nexuslauncher")
# Warm up: the first start is slow.
start("dancer")
time.sleep(10)

# The guide after an update ("Návod a novinky") counts as seen, or it would
# cover every picture. The demo build is debuggable, so run-as may write it.
with open("android/app/src/main/java/cz/tkkoskovi/sal/HelpContent.kt", encoding="utf-8") as source:
    help_version = re.search(r'const val VERSION = "([^"]+)"', source.read()).group(1)
with open("/tmp/help.xml", "w", encoding="utf-8") as prefs:
    prefs.write(f"<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n<map>\n    <string name=\"seenVersion\">{help_version}</string>\n</map>\n")
adb("shell", "am", "force-stop", app)
adb("push", "/tmp/help.xml", "/data/local/tmp/help.xml")
adb("shell", f"run-as {app} sh -c 'mkdir -p shared_prefs && cat /data/local/tmp/help.xml > shared_prefs/help.xml'")

# What came with 1.3.0: the person's calendar, attendance, the waiting list,
# when one can come and the payments.
def news(prefix):
    start("dancer")
    shot(f"{prefix}-kalendar")
    scroll()
    shot(f"{prefix}-kalendar-dole")
    tap("Společná LAT")
    shot(f"{prefix}-trenink")
    start("dancer", "/info", "--es", "part", "interest")
    shot(f"{prefix}-zajem")
    start("admin")
    tap("Správa")
    tap("Rozpis")
    scroll()
    tap("Lekce a platby")
    shot(f"{prefix}-platby")
    scroll()
    shot(f"{prefix}-platby-dole")


news("60")
# A day when one has nothing: its card stays small.
start("dancer")
tap("Ne")
shot("60-prazdny-den")
start("dancer")
scroll()
scroll()
shot("60-moje-pod-programem")
start("dancer")
scroll_to("+ Přidat akci")
shot("61-moje-akce")
scroll()
shot("61-moje-akce-dole")
start("dancer")
scroll_to("Mít to i v kalendáři telefonu")
shot("62-telefon")
for part in ("waitlist", "waiting", "offer"):
    start("dancer", "/rozpis", "--es", "part", part)
    shot(f"63-nahradnici-{part}")
    scroll()
    shot(f"63-nahradnici-{part}-dole")
start("admin", "/info", "--es", "part", "interest")
tap("Kdo má zájem", contains=True)
shot("64-zajem-spravce")
tap("Upravit oznámení")
scroll()
shot("64-zajem-uprava")
scroll()
shot("64-zajem-uprava-dole")
adb("shell", "cmd", "uimode", "night", "yes")
news("65-tmavy")
adb("shell", "cmd", "uimode", "night", "no")

start("dancer")
shot("01-kalendar")
scroll()
shot("02-kalendar-den")
start("dancer")
tap("Měsíc")
shot("03-mesic")
tap("Týden")
scroll()
tap("Soustředění juniorů")
shot("04-akce")

start("dancer", "/lekce")
shot("05-lekce")
tap("16:00–16:45")
shot("06-objednat")

start("dancer", "/rozpis")
shot("07-rozpis")
scroll()
shot("08-rozpis-dole")
tap("+ Zapsat se")
shot("08-rozpis-zapis")
start("admin")
tap("Správa")
tap("Rozpis")
shot("08-sprava-rozpis")
scroll()
shot("08-sprava-rozpis-dole")
tap("Vypsat volné časy")
shot("08-sprava-rozpis-casy")

start("dancer", "/burza-lekci")
shot("08-burza")

start("dancer", "/info")
shot("09-info")

start("dancer", "/profil")
shot("10-ucet")
scroll()
shot("11-ucet-dole")

# An account from a camp's registration: the camps instead of Info.
start("guest", "/info")
shot("11b-docasny-soustredeni")
tap("Účet")
shot("11c-docasny-ucet")
start("anonymous", "/soustredeni/zima")
for step in range(1, 6):
    scroll()
    shot(f"11d-prihlaska-login-{step}")

start("anonymous", "/profil")
shot("12-neprihlaseny")
tap("Přihlásit se")
shot("13-prihlaseni")
tap("Zaregistrovat se")
shot("14-registrace")

start("admin", "/info")
tap("Přidat oznámení")
shot("15-oznameni")
scroll()
shot("15-oznameni-dole")
start("admin", "/lekce")
shot("16-lekce-spravce")
start("admin")
tap("Správa")
shot("17-sprava")
tap("Uživatelé")
shot("18-uzivatele")
tap("Šárka")
shot("19-prava")
start("admin")
tap("Přidat akci")
shot("20-nova-akce")

tap("Neděle", contains=True) or tap("Den")
shot("23-datum")  # the calendar, in Czech
start("admin")
tap("Přidat akci")
tap("17:00")
shot("24-cas")  # the menu of times

start("admin", "/lekce")
tap("Zapsat lekci")
shot("26-zapsat-lekci")

start("dancer", "/info")
shot("40-info")
tap("Přihlášky jsou spuštěné", contains=True)
tap("Co s sebou")
shot("41-prihlaska")
scroll()
shot("42-prihlaska-dole")
scroll()
scroll()
shot("43-prihlaska-souhrn")
start("dancer", "/info")
tap("K zaplacení", contains=True)
shot("44-platba")
scroll()
shot("45-platba-dole")
scroll()
shot("45b-platba-konec")
scroll()
tap("Zrušit přihlášku")
shot("45c-zrusit")
start("dancer", "/soustredeni/zima", "--es", "full", "1")
shot("46-obsazene")
start("admin")
tap("Správa")
scroll()
tap("Dny, ceny, přihlášky a platby")
shot("47-sprava-soustredeni")
tap("Přihlášky")
shot("48-prihlasky")
scroll()
shot("49-prihlasky-dole")
tap("Všechny přihlášky", contains=True)
tap("Nezaplacené", contains=True)
scroll()
shot("49b-nezaplacene")
start("admin")
tap("Správa")
scroll()
tap("Dny, ceny, přihlášky a platby")
tap("Upravit")
shot("50-upravit")
for n in range(1, 9):
    scroll()
    shot(f"51-upravit-{n}")

start("dancer", "/profil")
tap("Průvodce aplikací")
with open("android/app/src/main/java/cz/tkkoskovi/sal/TourSteps.kt", encoding="utf-8") as source:
    tour_steps = source.read().count("    TourStep(")
for step in range(1, tour_steps + 1):
    time.sleep(2)
    shot(f"3{step:02d}-pruvodce")
    tap("Další" if step < tour_steps else "Hotovo")
shot("350-po-pruvodci")

start("dancer", "/", "--es", "update", "1")
shot("25-aktualizace")

adb("shell", "cmd", "uimode", "night", "yes")
start("dancer")
shot("21-tmavy-kalendar")
start("dancer", "/info")
shot("22-tmavy-info")
