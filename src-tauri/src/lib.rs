// monopaque desktop: a thin native shell around the web app.
// Your notebook is a plain folder of files (Markdown pages, JSON links and desks, pictures).
// Copyright (C) 2026 BlazingDrako. Licensed under the GNU GPL v3 or later.

use base64::Engine;
use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use tauri::ipc::Response;
use tauri::{Manager, State};

struct Notebook(PathBuf);

const README: &str = "This folder is your monopaque notebook.\n\n\
pages/        one Markdown file per page (the header holds its kind, dates and belief history)\n\
links.json    the connections between pages\n\
desks/        one file per desk\n\
attachments/  pictures you added\n\n\
Everything here is yours. Back it up, sync it with iCloud Drive, or open the pages in any text editor.\n\
Quit monopaque before editing files here by hand.\n";

/// Resolve a path inside the notebook, refusing anything that could escape it.
fn inside(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let p = Path::new(rel);
    if rel.is_empty() || p.is_absolute() || !p.components().all(|c| matches!(c, Component::Normal(_))) {
        return Err(format!("Refused path: {rel}"));
    }
    Ok(root.join(p))
}

/// Write via a temporary file and rename, so a crash never leaves a half-written page.
fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("tmp-write");
    {
        let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(bytes).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

fn read_dir_texts(dir: &Path, ext: &str) -> Vec<String> {
    let mut out = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for e in entries.flatten() {
            let p = e.path();
            if p.extension().and_then(|x| x.to_str()) == Some(ext) {
                if let Ok(t) = fs::read_to_string(&p) {
                    out.push(t);
                }
            }
        }
    }
    out
}

#[derive(Serialize)]
struct Loaded {
    root: String,
    pages: Vec<String>,
    links: Option<String>,
    desks: Vec<String>,
    attachments: Vec<String>,
}

#[tauri::command]
fn nb_load(nb: State<Notebook>) -> Result<Loaded, String> {
    let root = &nb.0;
    fs::create_dir_all(root.join("pages")).map_err(|e| e.to_string())?;
    let readme = root.join("README.txt");
    if !readme.exists() {
        let _ = fs::write(&readme, README);
    }
    let attachments = fs::read_dir(root.join("attachments"))
        .map(|it| it.flatten().filter_map(|e| e.file_name().into_string().ok()).filter(|n| !n.starts_with('.')).collect())
        .unwrap_or_default();
    Ok(Loaded {
        root: root.to_string_lossy().into_owned(),
        pages: read_dir_texts(&root.join("pages"), "md"),
        links: fs::read_to_string(root.join("links.json")).ok(),
        desks: read_dir_texts(&root.join("desks"), "json"),
        attachments,
    })
}

#[tauri::command]
fn nb_write_text(nb: State<Notebook>, rel: String, text: String) -> Result<(), String> {
    write_atomic(&inside(&nb.0, &rel)?, text.as_bytes())
}

#[tauri::command]
fn nb_write_bytes(nb: State<Notebook>, rel: String, base64: String) -> Result<(), String> {
    let bytes = base64::engine::general_purpose::STANDARD.decode(base64).map_err(|e| e.to_string())?;
    write_atomic(&inside(&nb.0, &rel)?, &bytes)
}

#[tauri::command]
fn nb_read_bytes(nb: State<Notebook>, rel: String) -> Result<Response, String> {
    let bytes = fs::read(inside(&nb.0, &rel)?).map_err(|e| e.to_string())?;
    Ok(Response::new(bytes))
}

#[tauri::command]
fn nb_delete(nb: State<Notebook>, rel: String) -> Result<(), String> {
    let p = inside(&nb.0, &rel)?;
    if p.exists() {
        fs::remove_file(p).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Move everything into the Trash-like "erased" folder rather than deleting outright.
#[tauri::command]
fn nb_erase(nb: State<Notebook>) -> Result<(), String> {
    let root = &nb.0;
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let dest = root.join(".erased").join(stamp.to_string());
    fs::create_dir_all(&dest).map_err(|e| e.to_string())?;
    for name in ["pages", "desks", "attachments", "links.json"] {
        let p = root.join(name);
        if p.exists() {
            fs::rename(&p, dest.join(name)).map_err(|e| e.to_string())?;
        }
    }
    fs::create_dir_all(root.join("pages")).map_err(|e| e.to_string())
}

/// Open a web link in the user's own browser. Only http(s) and mailto links are allowed.
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    let ok = (url.starts_with("https://") || url.starts_with("http://") || url.starts_with("mailto:"))
        && !url.chars().any(|c| c.is_control());
    if !ok { return Err("Only web links can be opened.".into()); }
    #[cfg(target_os = "macos")]
    let cmd = std::process::Command::new("open").arg(&url).spawn();
    #[cfg(target_os = "windows")]
    let cmd = std::process::Command::new("explorer").arg(&url).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let cmd = std::process::Command::new("xdg-open").arg(&url).spawn();
    cmd.map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn nb_reveal(nb: State<Notebook>) -> Result<(), String> {
    let root = nb.0.to_string_lossy().into_owned();
    #[cfg(target_os = "macos")]
    let cmd = std::process::Command::new("open").arg(&root).spawn();
    #[cfg(target_os = "windows")]
    let cmd = std::process::Command::new("explorer").arg(&root).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let cmd = std::process::Command::new("xdg-open").arg(&root).spawn();
    cmd.map(|_| ()).map_err(|e| e.to_string())
}

/// Save a backup file to Downloads and return where it went.
#[tauri::command]
fn save_backup(app: tauri::AppHandle, name: String, text: String) -> Result<String, String> {
    if name.contains('/') || name.contains('\\') || name.starts_with('.') {
        return Err("Refused file name".into());
    }
    let dir = app.path().download_dir().or_else(|_| app.path().home_dir()).map_err(|e| e.to_string())?;
    let path = dir.join(name);
    write_atomic(&path, text.as_bytes())?;
    Ok(path.to_string_lossy().into_owned())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let docs = app.path().document_dir().or_else(|_| app.path().home_dir())?;
            let root = docs.join("monopaque notebook");
            fs::create_dir_all(&root)?;
            app.manage(Notebook(root));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            nb_load, nb_write_text, nb_write_bytes, nb_read_bytes, nb_delete, nb_erase, nb_reveal, save_backup, open_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running monopaque");
}
