// TK Koškovi for Windows: its own screens (dist/), which get their data from
// the web's API (sal.tkkoskovi.cz/api) through this side. The login cookie is
// kept here and saved, so the app stays signed in.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, State};

const BASE: &str = "https://sal.tkkoskovi.cz";

// The newest version, as the Windows workflow publishes it next to the
// installer (version.json of the release "windows-latest").
const UPDATE_INFO: &str = "https://github.com/Kosis951/Koskovi_Sal/releases/download/windows-latest/version.json";
const UPDATE_FILES: &str = "https://github.com/Kosis951/Koskovi_Sal/releases/download/windows-latest/";

struct Http {
    client: reqwest::Client,
    cookies: Mutex<BTreeMap<String, String>>,
    file: PathBuf,
}

impl Http {
    fn cookie_header(&self) -> String {
        let cookies = self.cookies.lock().expect("cookies");
        cookies.iter().map(|(name, value)| format!("{name}={value}")).collect::<Vec<_>>().join("; ")
    }

    // What the web sets ("name=value; Path=/; Max-Age=0…"); an empty value or
    // Max-Age=0 removes it.
    fn remember(&self, headers: &reqwest::header::HeaderMap) {
        let mut cookies = self.cookies.lock().expect("cookies");
        let mut changed = false;

        for value in headers.get_all(reqwest::header::SET_COOKIE) {
            let Ok(text) = value.to_str() else { continue };
            let mut parts = text.split(';');
            let Some((name, value)) = parts.next().and_then(|pair| pair.split_once('=')) else { continue };
            let expired = parts.any(|part| {
                let part = part.trim().to_ascii_lowercase();
                part == "max-age=0" || part.starts_with("max-age=-") || part.contains("1970")
            });

            if value.is_empty() || expired {
                cookies.remove(name.trim());
            } else {
                cookies.insert(name.trim().to_string(), value.trim().to_string());
            }
            changed = true;
        }

        if changed {
            if let Ok(json) = serde_json::to_string(&*cookies) {
                let _ = fs::write(&self.file, json);
            }
        }
    }
}

#[derive(Serialize)]
struct Answer {
    status: u16,
    body: serde_json::Value,
}

// One call to the web's API, e.g. ("GET", "/api/availability", None).
#[tauri::command]
async fn api(
    http: State<'_, Http>,
    method: String,
    path: String,
    body: Option<serde_json::Value>,
) -> Result<Answer, String> {
    if !path.starts_with("/api/") {
        return Err("Neplatná adresa.".into());
    }

    let method = reqwest::Method::from_bytes(method.as_bytes()).map_err(|_| "Neplatná metoda.".to_string())?;
    let mut request = http
        .client
        .request(method, format!("{BASE}{path}"))
        .header("Accept", "application/json")
        .header("Cookie", http.cookie_header());

    if let Some(body) = body {
        request = request.json(&body);
    }

    let response = request
        .send()
        .await
        .map_err(|_| "Nepodařilo se spojit se serverem. Zkontroluj připojení.".to_string())?;
    http.remember(response.headers());
    let status = response.status().as_u16();
    let text = response.text().await.unwrap_or_default();
    let body = serde_json::from_str(&text).unwrap_or(serde_json::Value::Null);

    Ok(Answer { status, body })
}

// Links to the web (lessons, camps, administration) and to other sites open
// in the default browser.
#[tauri::command]
fn open_web(url: String) -> Result<(), String> {
    let url = if url.starts_with('/') { format!("{BASE}{url}") } else { url };

    if !(url.starts_with("https://") || url.starts_with("mailto:")) {
        return Err("Neplatná adresa.".into());
    }

    open::that_detached(url).map_err(|error| error.to_string())
}

#[derive(Clone, Deserialize, Serialize)]
struct Update {
    version: String,
    url: String,
    sha256: String,
}

fn version_parts(version: &str) -> Vec<u64> {
    version.split('.').map(|part| part.trim().parse().unwrap_or(0)).collect()
}

// A newer version than this one, if there is any.
async fn newer_version(app: &AppHandle, client: &reqwest::Client) -> Result<Option<Update>, String> {
    let current = app.package_info().version.to_string();
    let update: Update = client
        .get(UPDATE_INFO)
        .send()
        .await
        .and_then(|response| response.error_for_status())
        .map_err(|_| "Nepodařilo se zjistit, jestli je nová verze.".to_string())?
        .json()
        .await
        .map_err(|_| "Nepodařilo se zjistit, jestli je nová verze.".to_string())?;

    // Only an installer of this app's own releases.
    let valid = update.url.starts_with(UPDATE_FILES)
        && update.url.ends_with(".exe")
        && update.sha256.len() == 64
        && update.sha256.chars().all(|c| c.is_ascii_hexdigit());

    Ok((valid && version_parts(&update.version) > version_parts(&current)).then_some(update))
}

#[derive(Serialize)]
struct AppInfo {
    version: String,
    update: Option<Update>,
}

// This app's version and the newer one, if there is any.
#[tauri::command]
async fn update_check(app: AppHandle, http: State<'_, Http>) -> Result<AppInfo, String> {
    let update = newer_version(&app, &http.client).await.unwrap_or(None);
    Ok(AppInfo { version: app.package_info().version.to_string(), update })
}

// Downloads the newer installer, checks it and runs it: it installs over this
// version with only a progress bar and starts the app again.
#[tauri::command]
async fn update_install(app: AppHandle, http: State<'_, Http>) -> Result<(), String> {
    let update = newer_version(&app, &http.client)
        .await?
        .ok_or_else(|| "Aplikace už je v nejnovější verzi.".to_string())?;
    let download = || "Novou verzi se nepodařilo stáhnout. Zkus to znovu.".to_string();
    let bytes = reqwest::Client::builder()
        .user_agent("TKKoskoviWindows/1.1")
        .timeout(std::time::Duration::from_secs(600))
        .build()
        .map_err(|_| download())?
        .get(&update.url)
        .send()
        .await
        .and_then(|response| response.error_for_status())
        .map_err(|_| download())?
        .bytes()
        .await
        .map_err(|_| download())?;

    let digest = Sha256::digest(&bytes).iter().map(|byte| format!("{byte:02x}")).collect::<String>();
    if !digest.eq_ignore_ascii_case(&update.sha256) {
        return Err("Stažený soubor nesedí, aktualizace se neprovedla.".into());
    }

    let folder = std::env::temp_dir().join("tk-koskovi-update");
    fs::create_dir_all(&folder).map_err(|error| error.to_string())?;
    let file = folder.join(format!("tk-koskovi-{}.exe", update.version));
    fs::write(&file, &bytes).map_err(|error| error.to_string())?;

    // /P: only a progress bar, /UPDATE: over the installed version, /R: start
    // the app again afterwards (as Tauri's own updater does).
    std::process::Command::new(&file)
        .args(["/P", "/UPDATE", "/R"])
        .spawn()
        .map_err(|_| "Instalátor se nepodařilo spustit.".to_string())?;
    app.exit(0);
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let folder = app.path().app_data_dir()?;
            fs::create_dir_all(&folder)?;
            let file = folder.join("prihlaseni.json");
            let cookies = fs::read_to_string(&file)
                .ok()
                .and_then(|text| serde_json::from_str(&text).ok())
                .unwrap_or_default();
            let client = reqwest::Client::builder()
                .user_agent("TKKoskoviWindows/1.1")
                .timeout(std::time::Duration::from_secs(20))
                .build()?;

            app.manage(Http { client, cookies: Mutex::new(cookies), file });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![api, open_web, update_check, update_install])
        .run(tauri::generate_context!())
        .expect("TK Koškovi could not start");
}
