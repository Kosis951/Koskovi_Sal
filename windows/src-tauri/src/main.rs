// TK Koškovi for Windows: its own screens (dist/), which get their data from
// the web's API (sal.tkkoskovi.cz/api) through this side. The login cookie is
// kept here and saved, so the app stays signed in.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::Serialize;
use tauri::{Manager, State};

const BASE: &str = "https://sal.tkkoskovi.cz";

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
        .invoke_handler(tauri::generate_handler![api, open_web])
        .run(tauri::generate_context!())
        .expect("TK Koškovi could not start");
}
