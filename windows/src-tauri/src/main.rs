// TK Koškovi for Windows: a window with the club's web (sal.tkkoskovi.cz).
// The web does everything; the window keeps the sign-in like a browser and
// sends links to other sites to the default browser.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{WebviewUrl, WebviewWindowBuilder};

const HOME: &str = "https://sal.tkkoskovi.cz/";

// The club's own sites stay in the window.
const OWN_HOSTS: [&str; 3] = ["sal.tkkoskovi.cz", "app.tkkoskovi.cz", "soustredeni.tkkoskovi.cz"];

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let home = HOME.parse().expect("the address is valid");

            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(home))
                .title("TK Koškovi")
                .inner_size(1280.0, 820.0)
                .min_inner_size(420.0, 560.0)
                .center()
                .on_navigation(|url| {
                    let is_own = matches!(url.scheme(), "https" | "http")
                        && url.host_str().is_some_and(|host| OWN_HOSTS.contains(&host));

                    if is_own || matches!(url.scheme(), "about" | "data" | "blob") {
                        return true;
                    }

                    // Another site, an e-mail or a phone number: outside.
                    let _ = open::that_detached(url.as_str());
                    false
                })
                .build()?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("TK Koškovi could not start");
}
