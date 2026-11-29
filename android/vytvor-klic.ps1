# Vytvoří stálý podpisový klíč aplikace pro Android a provede tě uložením do
# tajných hodnot na GitHubu. Spouští se jednou:
#   powershell -ExecutionPolicy Bypass -File android\vytvor-klic.ps1
# Klíč zůstane jen u tebe (mimo repozitář) a na GitHubu. Zálohuj ho: bez něj
# nepůjde vydat aktualizace a lidé by museli aplikaci přeinstalovat.
$ErrorActionPreference = "Stop"
$slozka = Join-Path ([Environment]::GetFolderPath("MyDocuments")) "koskovi-android-klic"
$klic = Join-Path $slozka "koskovi-release.p12"
$hesloSoubor = Join-Path $slozka "heslo.txt"
$alias = "koskovi"
$stranka = "https://github.com/Kosis951/Koskovi_Sal/settings/secrets/actions/new"

$openssl = @(
    "C:\Program Files\Git\mingw64\bin\openssl.exe",
    "C:\Program Files\Git\usr\bin\openssl.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $openssl) { throw "Nenašel jsem openssl (je součástí Gitu pro Windows)." }

if (Test-Path $klic) {
    Write-Host "Klíč už existuje: $klic - použiju ho, nový nevytvářím." -ForegroundColor Yellow
    if (-not (Test-Path $hesloSoubor)) { throw "Chybí $hesloSoubor s heslem ke klíči." }
    $heslo = [IO.File]::ReadAllText($hesloSoubor).Trim()
} else {
    New-Item -ItemType Directory -Force -Path $slozka | Out-Null
    $bajty = New-Object byte[] 24
    $nahoda = [Security.Cryptography.RandomNumberGenerator]::Create()
    $nahoda.GetBytes($bajty)
    $heslo = -join ($bajty | ForEach-Object { $_.ToString("x2") })
    [IO.File]::WriteAllText($hesloSoubor, $heslo)

    $soukromy = Join-Path $slozka "docasny.pem"
    $certifikat = Join-Path $slozka "docasny.crt"
    $konfigurace = Join-Path $slozka "docasny.cnf"
    [IO.File]::WriteAllText($konfigurace, "[req]`nprompt = no`ndistinguished_name = dn`n[dn]`nCN = TK Koskovi`n")
    # openssl píše průběh na chybový výstup, to není chyba.
    $ErrorActionPreference = "Continue"
    & $openssl req -x509 -newkey rsa:4096 -sha256 -days 12000 -nodes -config $konfigurace -keyout $soukromy -out $certifikat 2>$null
    & $openssl pkcs12 -export -name $alias -inkey $soukromy -in $certifikat -out $klic -passout "file:$hesloSoubor" 2>$null
    $ErrorActionPreference = "Stop"
    Remove-Item $soukromy, $certifikat, $konfigurace -Force -ErrorAction SilentlyContinue
    if (-not (Test-Path $klic) -or (Get-Item $klic).Length -lt 1000) { throw "Klíč se nepodařilo vytvořit." }
    Write-Host "Klíč je vytvořený: $klic" -ForegroundColor Green
}

$hodnoty = @(
    @{ Jmeno = "ANDROID_KEYSTORE_B64"; Hodnota = [Convert]::ToBase64String([IO.File]::ReadAllBytes($klic)) },
    @{ Jmeno = "ANDROID_KEYSTORE_PASSWORD"; Hodnota = $heslo },
    @{ Jmeno = "ANDROID_KEY_ALIAS"; Hodnota = $alias },
    @{ Jmeno = "ANDROID_KEY_PASSWORD"; Hodnota = $heslo }
)

Write-Host ""
Write-Host "Teď na GitHubu přidáš 4 tajné hodnoty. Hodnotu ti vždycky dám do schránky,"
Write-Host "na stránce vyplníš Name, do Secret vložíš Ctrl+V a potvrdíš Add secret."
Read-Host "Enter otevře stránku v prohlížeči"
Start-Process $stranka

$poradi = 0
foreach ($polozka in $hodnoty) {
    $poradi++
    Set-Clipboard -Value $polozka.Hodnota
    Write-Host ""
    Write-Host "$poradi/4  Name:  $($polozka.Jmeno)" -ForegroundColor Cyan
    Write-Host "      Secret: je ve schránce (Ctrl+V)"
    Read-Host "Až bude uložená, Enter"
    if ($poradi -lt 4) { Start-Process $stranka }
}

Set-Clipboard -Value " "
Write-Host ""
Write-Host "Hotovo. Složku $slozka si zálohuj na bezpečné místo a nikomu ji neposílej." -ForegroundColor Green
