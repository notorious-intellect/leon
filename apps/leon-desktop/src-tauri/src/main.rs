// Leon desktop shell — Tauri 2 window chrome + a native File menu
// (Open… / Save Markdown… / Export Markdown…) around the vite/React build.
// The webview talks back over two events ("leon://open", "leon://save") and
// one command (save_markdown); everything else is the ordinary P15 web app.

use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use tauri::{AppHandle, Emitter};
use tauri_plugin_dialog::DialogExt;

/// Save dialog + write; returns the chosen path so the UI can show it.
/// Async so the blocking dialog never runs on the main thread.
#[tauri::command]
async fn save_markdown(app: AppHandle, content: String) -> Option<String> {
    let path = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_file_name("leon-doc.md")
            .add_filter("Markdown", &["md"])
            .blocking_save_file()
    })
    .await
    .ok()??;
    let Some(p) = path.into_path().ok() else { return None };
    std::fs::write(&p, content).ok()?;
    Some(p.to_string_lossy().into_owned())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![save_markdown])
        .setup(|app| {
            let open = MenuItemBuilder::with_id("open", "Open…").build(app)?;
            let save = MenuItemBuilder::with_id("save", "Save Markdown…").build(app)?;
            let export = MenuItemBuilder::with_id("export", "Export Markdown…").build(app)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let quit = MenuItemBuilder::with_id("quit", "Quit").build(app)?;
            let file = SubmenuBuilder::new(app, "File")
                .items(&[&open, &save, &export, &sep, &quit])
                .build()?;
            let menu = MenuBuilder::new(app).items(&[&file]).build()?;
            app.set_menu(menu)?;

            let handle = app.handle().clone();
            handle.on_menu_event(move |app, event| {
                match event.id().as_ref() {
                    "open" => {
                        let h = app.clone();
                        app.dialog()
                            .file()
                            .add_filter("Markdown", &["md"])
                            .pick_file(move |picked| {
                                let Some(path) = picked else { return };
                                let Some(p) = path.into_path().ok() else { return };
                                let Ok(content) = std::fs::read_to_string(&p) else { return };
                                let _ = h.emit(
                                    "leon://open",
                                    serde_json::json!({
                                        "path": p.to_string_lossy(),
                                        "content": content,
                                    }),
                                );
                            });
                    }
                    "save" | "export" => {
                        let _ = app.emit(
                            "leon://save",
                            serde_json::json!({ "mode": event.id().as_ref() }),
                        );
                    }
                    "quit" => app.exit(0),
                    _ => {}
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}