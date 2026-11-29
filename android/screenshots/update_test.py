"""The app's own update, for real, in an emulator (android-update-test.yml):
an older version finds a newer one, downloads it and installs it.
    python3 android/screenshots/update_test.py <folder with v900.apk…> <tag>
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

folder, tag = sys.argv[1], sys.argv[2]
repo = os.environ["GITHUB_REPOSITORY"]
app = "cz.tkkoskovi.sal"


def adb(*args):
    return subprocess.run(["adb", *args], check=False, capture_output=True).stdout.decode("utf-8", "replace")


def gh(*args):
    subprocess.run(["gh", *args, "--repo", repo], check=True)


def publish(version, broken=False):
    path = f"{folder}/v{version}.apk"
    digest = hashlib.sha256(open(path, "rb").read()).hexdigest()
    with open("version.json", "w", encoding="utf-8") as file:
        json.dump({
            "versionCode": version,
            "versionName": f"1.0.{version}",
            "url": f"https://github.com/{repo}/releases/download/{tag}/v{version}.apk",
            "sha256": "0" * 64 if broken else digest,
        }, file)
    gh("release", "upload", tag, path, "version.json", "--clobber")
    # GitHub may serve the previous file for a moment.
    time.sleep(20)


def installed():
    match = re.search(r"versionCode=(\d+)", adb("shell", "dumpsys", "package", app))
    return int(match[1]) if match else 0


def nodes():
    adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
    xml = adb("exec-out", "cat", "/sdcard/ui.xml")
    try:
        return list(ET.fromstring(xml[xml.index("<?xml"):]).iter("node"))
    except (ValueError, ET.ParseError):
        return []


def tap(*texts, tries=10):
    for _ in range(tries):
        for node in nodes():
            # "… isn't responding": wait and look again.
            if (node.get("text") or "") in (*texts, "Wait") and node.get("text"):
                x1, y1, x2, y2 = map(int, re.findall(r"\d+", node.get("bounds")))
                adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))
                print("tap", node.get("text"), flush=True)
                if node.get("text") not in texts:
                    break
                return True
        time.sleep(2)
    print("not found", texts, [n.get("text") for n in nodes() if n.get("text")], flush=True)
    return False


def sees(text, tries=15):
    for _ in range(tries):
        if any(text in (node.get("text") or "") for node in nodes()):
            return True
        time.sleep(2)
    return False


def start():
    adb("shell", "am", "force-stop", app)
    adb("shell", "am", "start", "-W", "-n", f"{app}/.MainActivity")
    time.sleep(8)


def wait_for(version, seconds=90):
    for _ in range(seconds // 3):
        if installed() == version:
            return True
        time.sleep(3)
    return False


def check(name, ok):
    print("OK  " if ok else "FAIL", name, flush=True)
    if not ok:
        print([n.get("text") for n in nodes() if n.get("text")], flush=True)
        for line in adb("logcat", "-d", "-s", "KoskoviUpdate").splitlines()[-25:]:
            print("LOG", line, flush=True)
        sys.exit(1)


# The emulator's own "isn't responding" windows would be in the way.
adb("shell", "settings", "put", "global", "hide_error_dialogs", "1")
time.sleep(30)
print(adb("install", "-r", f"{folder}/v900.apk"))
check("v900 installed", installed() == 900)

publish(901, broken=True)
adb("shell", "appops", "set", app, "REQUEST_INSTALL_PACKAGES", "deny")
start()
check("bar offers the update", tap("Aktualizovat"))
check("asks for the permission in Settings", sees("Install unknown apps"))
# As a person does it: the switch, and back to the app.
check("permission given", tap("Allow from this source"))
for _ in range(2):
    adb("shell", "input", "keyevent", "BACK")
    time.sleep(1)
adb("shell", "appops", "set", app, "REQUEST_INSTALL_PACKAGES", "allow")
adb("shell", "input", "keyevent", "HOME")
start()
check("bar again", tap("Aktualizovat"))
check("a file that does not match is refused", sees("nepodařilo", tries=40) and installed() == 900)

publish(901)
start()
check("bar offers 901", tap("Aktualizovat"))
# Android may not ask when an app updates itself.
silent = wait_for(901, 45)
print("901 without asking:", silent, flush=True)
if not silent:
    tap("Update", "Install", tries=10)
check("updated to 901", wait_for(901))

publish(902)
start()
check("bar offers 902", tap("Aktualizovat"))
time.sleep(5)
silent = wait_for(902, 60)
print("902 without asking:", silent, flush=True)
if not silent:
    tap("Update", "Install", tries=10)
check("updated to 902", wait_for(902))
start()
time.sleep(10)
check("the app runs", sees("Kalendář"))
check("nothing more to update", not any(n.get("text") == "Aktualizovat" for n in nodes()))
print("ALL OK")
