// Leon desktop shell — Tauri 2 window chrome + the native macOS menu bar
// (File / Edit / Format / View / Navigation / Window / Help — CMP-49) around
// the vite/React build. The webview talks back over events ("leon://open",
// "leon://save", "leon://menu", "leon://docs", "leon://tab") and one command
// (save_markdown). Menu rows that have a web-app seam emit "leon://menu" and
// App.tsx's routeMenu rides the real surface; window ops, dialogs and URLs
// are handled here; predefined Edit/Window items self-handle in the webview.

use std::sync::{Arc, Mutex};

use tauri::menu::{
    CheckMenuItem, CheckMenuItemBuilder, IsMenuItem, Menu, MenuBuilder, MenuItemBuilder,
    PredefinedMenuItem, SubmenuBuilder,
};
use tauri::{AppHandle, Emitter, Listener, Manager, Wry};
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
    let Some(p) = path.into_path().ok() else {
        return None;
    };
    std::fs::write(&p, content).ok()?;
    Some(p.to_string_lossy().into_owned())
}

/// Open a URL in the default browser (macOS `open`; no opener plugin dep).
fn open_url(url: &str) {
    let _ = std::process::Command::new("open").arg(url).spawn();
}

/// The Window ▸ Documents checkmarks. The web app reports its tab list over
/// "leon://docs" and the focused doc over "leon://tab"; the shell rebuilds
/// the submenu with a ✓ on the focused row (menu rebuilds are cheap).
struct TabMarks {
    docs: Mutex<Vec<(String, String)>>,
    focus: Mutex<Option<String>>,
}

/// Build the whole menu bar. `marks` supplies the Documents checkmarks; an
/// empty list renders a placeholder row until the web app reports its tabs.
fn build_menu(app: &impl Manager<Wry>, marks: &TabMarks) -> tauri::Result<Menu<Wry>> {
    // ---- File --------------------------------------------------------------
    let new_tab = MenuItemBuilder::with_id("new-tab", "New Tab")
        .accelerator("CmdOrCtrl+T")
        .build(app)?;
    let new_window = MenuItemBuilder::with_id("new-window", "New Window")
        .accelerator("CmdOrCtrl+Shift+N")
        .build(app)?;
    let quick_entry = MenuItemBuilder::with_id("quick-entry", "Quick Entry").build(app)?;
    let new_doc = MenuItemBuilder::with_id("new-doc", "New Document")
        .accelerator("CmdOrCtrl+N")
        .build(app)?;
    let new_task = MenuItemBuilder::with_id("new-task", "New Task")
        .accelerator("CmdOrCtrl+J")
        .build(app)?;
    let sep_a = PredefinedMenuItem::separator(app)?;
    let copy_link = MenuItemBuilder::with_id("copy-deeplink", "Copy Deeplink")
        .accelerator("CmdOrCtrl+Alt+L")
        .build(app)?;
    let copy_md_link =
        MenuItemBuilder::with_id("copy-md-deeplink", "Copy Markdown Deeplink").build(app)?;
    let close_win = PredefinedMenuItem::close_window(app, Some("Close Window"))?;
    let print = MenuItemBuilder::with_id("print", "Print")
        .accelerator("CmdOrCtrl+P")
        .build(app)?;
    let sep_b = PredefinedMenuItem::separator(app)?;
    let open = MenuItemBuilder::with_id("open", "Open…").build(app)?;
    let save = MenuItemBuilder::with_id("save", "Save Markdown…").build(app)?;
    let export = MenuItemBuilder::with_id("export", "Export Markdown…").build(app)?;
    let sep_c = PredefinedMenuItem::separator(app)?;
    let quit = MenuItemBuilder::with_id("quit", "Quit")
        .accelerator("CmdOrCtrl+Q")
        .build(app)?;
    let file = SubmenuBuilder::new(app, "File")
        .items(&[
            &new_tab,
            &new_window,
            &quick_entry,
            &new_doc,
            &new_task,
            &sep_a,
            &copy_link,
            &copy_md_link,
            &close_win,
            &print,
            &sep_b,
            &open,
            &save,
            &export,
            &sep_c,
            &quit,
        ])
        .build()?;

    // ---- Edit ----------------------------------------------------------------
    let undo = PredefinedMenuItem::undo(app, Some("Undo"))?;
    let redo = PredefinedMenuItem::redo(app, Some("Redo"))?;
    let sep_d = PredefinedMenuItem::separator(app)?;
    let search = MenuItemBuilder::with_id("find", "Search")
        .accelerator("CmdOrCtrl+F")
        .build(app)?;
    let use_sel = MenuItemBuilder::with_id("use-selection-search", "Use Selection to Search")
        .accelerator("CmdOrCtrl+E")
        .build(app)?;
    let sep_e = PredefinedMenuItem::separator(app)?;
    let copy_as_md = MenuItemBuilder::with_id("copy-as-md", "Markdown").build(app)?;
    let copy_as_text = MenuItemBuilder::with_id("copy-as-text", "Plain Text").build(app)?;
    let copy_as = SubmenuBuilder::new(app, "Copy As")
        .items(&[&copy_as_md, &copy_as_text])
        .build()?;
    let duplicate = MenuItemBuilder::with_id("duplicate", "Duplicate")
        .accelerator("CmdOrCtrl+D")
        .build(app)?;
    let delete = MenuItemBuilder::with_id("delete", "Delete").build(app)?;
    let cut = PredefinedMenuItem::cut(app, Some("Cut"))?;
    let copy = PredefinedMenuItem::copy(app, Some("Copy"))?;
    let paste = PredefinedMenuItem::paste(app, Some("Paste"))?;
    let paste_nf = PredefinedMenuItem::paste_and_match_style(app, Some("Paste without Formatting"))?;
    let sep_f = PredefinedMenuItem::separator(app)?;
    let comments = MenuItemBuilder::with_id("comments", "Add or View Comments")
        .accelerator("CmdOrCtrl+Shift+M")
        .build(app)?;
    let remind_tmr = MenuItemBuilder::with_id("remind-tomorrow", "Tomorrow").build(app)?;
    let remind_wk = MenuItemBuilder::with_id("remind-next-week", "Next Week").build(app)?;
    let remind = SubmenuBuilder::new(app, "Remind me")
        .items(&[&remind_tmr, &remind_wk])
        .build()?;
    let sep_g = PredefinedMenuItem::separator(app)?;
    let group = MenuItemBuilder::with_id("group", "Group")
        .accelerator("CmdOrCtrl+G")
        .build(app)?;
    let ungroup = MenuItemBuilder::with_id("ungroup", "Ungroup")
        .accelerator("CmdOrCtrl+Shift+G")
        .build(app)?;
    let move_up = MenuItemBuilder::with_id("move-up", "Move Up").build(app)?;
    let move_down = MenuItemBuilder::with_id("move-down", "Move Down").build(app)?;
    let move_top = MenuItemBuilder::with_id("move-to-top", "Move to Top").build(app)?;
    let move_bottom = MenuItemBuilder::with_id("move-to-bottom", "Move to Bottom").build(app)?;
    let move_sub = SubmenuBuilder::new(app, "Move")
        .items(&[&move_up, &move_down, &move_top, &move_bottom])
        .build()?;
    let select_all = PredefinedMenuItem::select_all(app, Some("Select All"))?;
    let deselect = MenuItemBuilder::with_id("deselect", "Deselect").build(app)?;
    let select = SubmenuBuilder::new(app, "Select")
        .items(&[&select_all, &deselect])
        .build()?;
    let sub_dash = MenuItemBuilder::with_id("sub-dashes", "Smart Dashes").build(app)?;
    let sub_quotes = MenuItemBuilder::with_id("sub-quotes", "Smart Quotes").build(app)?;
    let sub_text = MenuItemBuilder::with_id("sub-text", "Text Substitution").build(app)?;
    let sub_links = MenuItemBuilder::with_id("sub-links", "Smart Links").build(app)?;
    let substitutions = SubmenuBuilder::new(app, "Substitutions")
        .items(&[&sub_dash, &sub_quotes, &sub_text, &sub_links])
        .build()?;
    let wt_proof = MenuItemBuilder::with_id("wt-proofread", "Proofread").build(app)?;
    let wt_rewrite = MenuItemBuilder::with_id("wt-rewrite", "Rewrite").build(app)?;
    let wt_synonyms = MenuItemBuilder::with_id("wt-synonyms", "Find Synonyms").build(app)?;
    let writing = SubmenuBuilder::new(app, "Writing Tools")
        .items(&[&wt_proof, &wt_rewrite, &wt_synonyms])
        .build()?;
    let autofill = MenuItemBuilder::with_id("autofill", "AutoFill").build(app)?;
    let dictation = MenuItemBuilder::with_id("dictation", "Start Dictation").build(app)?;
    let emoji = MenuItemBuilder::with_id("emoji", "Emoji & Symbols").build(app)?;
    let edit = SubmenuBuilder::new(app, "Edit")
        .items(&[
            &undo,
            &redo,
            &sep_d,
            &search,
            &use_sel,
            &sep_e,
            &copy_as,
            &duplicate,
            &delete,
            &cut,
            &copy,
            &paste,
            &paste_nf,
            &sep_f,
            &comments,
            &remind,
            &sep_g,
            &group,
            &ungroup,
            &move_sub,
            &select,
            &substitutions,
            &writing,
            &autofill,
            &dictation,
            &emoji,
        ])
        .build()?;

    // ---- Format ---------------------------------------------------------------
    let fmt_copy = MenuItemBuilder::with_id("fmt-copy", "Copy Format")
        .accelerator("CmdOrCtrl+Alt+C")
        .build(app)?;
    let fmt_paste = MenuItemBuilder::with_id("fmt-paste", "Paste Format")
        .accelerator("CmdOrCtrl+Alt+V")
        .build(app)?;
    let fmt_clear = MenuItemBuilder::with_id("fmt-clear", "Clear Format").build(app)?;
    let sep_h = PredefinedMenuItem::separator(app)?;
    let font_bigger = MenuItemBuilder::with_id("font-bigger", "Increase Font Size").build(app)?;
    let font_smaller = MenuItemBuilder::with_id("font-smaller", "Decrease Font Size").build(app)?;
    let sep_i = PredefinedMenuItem::separator(app)?;
    let fmt_title = MenuItemBuilder::with_id("fmt-title", "Title")
        .accelerator("CmdOrCtrl+1")
        .build(app)?;
    let fmt_subtitle = MenuItemBuilder::with_id("fmt-subtitle", "Subtitle")
        .accelerator("CmdOrCtrl+2")
        .build(app)?;
    let fmt_heading = MenuItemBuilder::with_id("fmt-heading", "Heading")
        .accelerator("CmdOrCtrl+3")
        .build(app)?;
    let fmt_strong = MenuItemBuilder::with_id("fmt-strong", "Strong")
        .accelerator("CmdOrCtrl+4")
        .build(app)?;
    let fmt_body = MenuItemBuilder::with_id("fmt-body", "Body")
        .accelerator("CmdOrCtrl+5")
        .build(app)?;
    let fmt_caption = MenuItemBuilder::with_id("fmt-caption", "Caption")
        .accelerator("CmdOrCtrl+6")
        .build(app)?;
    let fmt_page = MenuItemBuilder::with_id("fmt-page", "Page")
        .accelerator("CmdOrCtrl+Shift+P")
        .build(app)?;
    let fmt_card = MenuItemBuilder::with_id("fmt-card", "Card")
        .accelerator("CmdOrCtrl+Shift+L")
        .build(app)?;
    let sep_j = PredefinedMenuItem::separator(app)?;
    let indent_in = MenuItemBuilder::with_id("indent-in", "Indent")
        .accelerator("CmdOrCtrl+]")
        .build(app)?;
    let indent_out = MenuItemBuilder::with_id("indent-out", "Outdent")
        .accelerator("CmdOrCtrl+[")
        .build(app)?;
    let indentation = SubmenuBuilder::new(app, "Indentation")
        .items(&[&indent_in, &indent_out])
        .build()?;
    let fmt_bullet = MenuItemBuilder::with_id("fmt-bullet", "Bulleted").build(app)?;
    let fmt_numbered = MenuItemBuilder::with_id("fmt-numbered", "Numbered").build(app)?;
    let fmt_task = MenuItemBuilder::with_id("fmt-task", "Task").build(app)?;
    let fmt_toggle = MenuItemBuilder::with_id("fmt-toggle", "Toggle").build(app)?;
    let list = SubmenuBuilder::new(app, "List")
        .items(&[&fmt_bullet, &fmt_numbered, &fmt_task, &fmt_toggle])
        .build()?;
    let fmt_callout = MenuItemBuilder::with_id("fmt-callout", "Callout").build(app)?;
    let fmt_quote = MenuItemBuilder::with_id("fmt-quote", "Quote").build(app)?;
    let decorations = SubmenuBuilder::new(app, "Decorations")
        .items(&[&fmt_callout, &fmt_quote])
        .build()?;
    let txt_bold = MenuItemBuilder::with_id("txt-bold", "Bold").build(app)?;
    let txt_italic = MenuItemBuilder::with_id("txt-italic", "Italic").build(app)?;
    let txt_code = MenuItemBuilder::with_id("txt-code", "Inline Code").build(app)?;
    let text = SubmenuBuilder::new(app, "Text")
        .items(&[&txt_bold, &txt_italic, &txt_code])
        .build()?;
    let format = SubmenuBuilder::new(app, "Format")
        .items(&[
            &fmt_copy,
            &fmt_paste,
            &fmt_clear,
            &sep_h,
            &font_bigger,
            &font_smaller,
            &sep_i,
            &fmt_title,
            &fmt_subtitle,
            &fmt_heading,
            &fmt_strong,
            &fmt_body,
            &fmt_caption,
            &fmt_page,
            &fmt_card,
            &sep_j,
            &indentation,
            &list,
            &decorations,
            &text,
        ])
        .build()?;

    // ---- View --------------------------------------------------------------------
    let focus_mode = MenuItemBuilder::with_id("focus-mode", "Focus Mode")
        .accelerator("CmdOrCtrl+.")
        .build(app)?;
    let sidebar = MenuItemBuilder::with_id("sidebar", "Toggle Left Sidebar")
        .accelerator("CmdOrCtrl+\\")
        .build(app)?;
    let present = MenuItemBuilder::with_id("present", "Present").build(app)?;
    let fullscreen = PredefinedMenuItem::fullscreen(app, Some("Enter Full Screen"))?;
    let tab_bar_toggle = MenuItemBuilder::with_id("tab-bar", "Show Tab Bar").build(app)?;
    let tab_bar = SubmenuBuilder::new(app, "Tab Bar")
        .items(&[&tab_bar_toggle])
        .build()?;
    let sep_k = PredefinedMenuItem::separator(app)?;
    let actual_size = MenuItemBuilder::with_id("actual-size", "Actual Size")
        .accelerator("CmdOrCtrl+0")
        .build(app)?;
    let zoom_in = MenuItemBuilder::with_id("zoom-in", "Zoom In").build(app)?;
    let zoom_out = MenuItemBuilder::with_id("zoom-out", "Zoom Out").build(app)?;
    let view = SubmenuBuilder::new(app, "View")
        .items(&[
            &focus_mode,
            &sidebar,
            &present,
            &fullscreen,
            &tab_bar,
            &sep_k,
            &actual_size,
            &zoom_in,
            &zoom_out,
        ])
        .build()?;

    // ---- Navigation ---------------------------------------------------------------
    let nav_back = MenuItemBuilder::with_id("nav-back", "Back")
        .accelerator("CmdOrCtrl+Left")
        .build(app)?;
    let nav_forward = MenuItemBuilder::with_id("nav-forward", "Forward")
        .accelerator("CmdOrCtrl+Right")
        .build(app)?;
    let nav_out = MenuItemBuilder::with_id("nav-out", "Out")
        .accelerator("CmdOrCtrl+[")
        .build(app)?;
    let sep_l = PredefinedMenuItem::separator(app)?;
    let quick_open = MenuItemBuilder::with_id("quick-open", "Quick Open")
        .accelerator("CmdOrCtrl+O")
        .build(app)?;
    let nav_all = MenuItemBuilder::with_id("nav-all-docs", "All Docs")
        .accelerator("CmdOrCtrl+Alt+1")
        .build(app)?;
    let nav_starred = MenuItemBuilder::with_id("nav-starred", "Starred")
        .accelerator("CmdOrCtrl+Alt+2")
        .build(app)?;
    let nav_shared = MenuItemBuilder::with_id("nav-shared", "Shared with Me")
        .accelerator("CmdOrCtrl+Alt+3")
        .build(app)?;
    let nav_tasks = MenuItemBuilder::with_id("nav-tasks", "Tasks")
        .accelerator("CmdOrCtrl+Alt+4")
        .build(app)?;
    let nav_calendar = MenuItemBuilder::with_id("nav-calendar", "Calendar")
        .accelerator("CmdOrCtrl+Alt+5")
        .build(app)?;
    let nav_daily = MenuItemBuilder::with_id("nav-daily", "Daily Note")
        .accelerator("CmdOrCtrl+Alt+N")
        .build(app)?;
    let navigation = SubmenuBuilder::new(app, "Navigation")
        .items(&[
            &nav_back,
            &nav_forward,
            &nav_out,
            &sep_l,
            &quick_open,
            &nav_all,
            &nav_starred,
            &nav_shared,
            &nav_tasks,
            &nav_calendar,
            &nav_daily,
        ])
        .build()?;

    // ---- Window --------------------------------------------------------------------
    let minimize = PredefinedMenuItem::minimize(app, Some("Minimize"))?;
    let zoom = PredefinedMenuItem::zoom(app, Some("Zoom"))?;
    let win_fill = MenuItemBuilder::with_id("win-fill", "Fill").build(app)?;
    let win_center = MenuItemBuilder::with_id("win-center", "Center").build(app)?;
    let win_actual = MenuItemBuilder::with_id("win-actual-size", "Actual Size").build(app)?;
    let win_zoom = MenuItemBuilder::with_id("win-zoom", "Zoom Window").build(app)?;
    let move_resize = SubmenuBuilder::new(app, "Move & Resize")
        .items(&[&win_zoom, &win_actual, &win_center])
        .build()?;
    let tile_left = MenuItemBuilder::with_id("win-left-half", "Left Half").build(app)?;
    let tile_right = MenuItemBuilder::with_id("win-right-half", "Right Half").build(app)?;
    let tile_top = MenuItemBuilder::with_id("win-top-half", "Top Half").build(app)?;
    let tile_bottom = MenuItemBuilder::with_id("win-bottom-half", "Bottom Half").build(app)?;
    let tile = SubmenuBuilder::new(app, "Full Screen Tile")
        .items(&[&tile_left, &tile_right, &tile_top, &tile_bottom])
        .build()?;
    let move_primary = MenuItemBuilder::with_id("win-primary", "Primary Display").build(app)?;
    let move_to = SubmenuBuilder::new(app, "Move to")
        .items(&[&move_primary])
        .build()?;
    let sep_m = PredefinedMenuItem::separator(app)?;
    let win_front = MenuItemBuilder::with_id("win-front", "Bring All to Front").build(app)?;
    let win_remove = MenuItemBuilder::with_id("win-remove", "Remove Window from Set").build(app)?;
    let sep_n = PredefinedMenuItem::separator(app)?;
    let next_tab = MenuItemBuilder::with_id("next-tab", "Next Tab")
        .accelerator("Ctrl+Tab")
        .build(app)?;
    let prev_tab = MenuItemBuilder::with_id("prev-tab", "Previous Tab")
        .accelerator("Ctrl+Shift+Tab")
        .build(app)?;
    let sep_o = PredefinedMenuItem::separator(app)?;
    let win_float = MenuItemBuilder::with_id("win-float", "Float Window on Top").build(app)?;
    // The Documents checkmarks — rebuilt from the web app's tab reports.
    let focus = marks.focus.lock().unwrap().clone();
    let doc_rows: Vec<CheckMenuItem<Wry>> = {
        let docs = marks.docs.lock().unwrap();
        if docs.is_empty() {
            vec![CheckMenuItemBuilder::with_id("doc-none", "No open documents")
                .checked(false)
                .build(app)?]
        } else {
            docs.iter()
                .map(|(id, title)| {
                    CheckMenuItemBuilder::with_id(id.as_str(), title.as_str())
                        .checked(focus.as_deref() == Some(id.as_str()))
                        .build(app)
                })
                .collect::<tauri::Result<Vec<_>>>()?
        }
    };
    let doc_refs: Vec<&dyn IsMenuItem<Wry>> =
        doc_rows.iter().map(|m| m as &dyn IsMenuItem<Wry>).collect();
    let documents = SubmenuBuilder::new(app, "Documents")
        .items(&doc_refs)
        .build()?;
    let window = SubmenuBuilder::new(app, "Window")
        .items(&[
            &minimize,
            &zoom,
            &win_fill,
            &win_center,
            &move_resize,
            &tile,
            &move_to,
            &sep_m,
            &win_front,
            &win_remove,
            &sep_n,
            &next_tab,
            &prev_tab,
            &sep_o,
            &win_float,
            &documents,
        ])
        .build()?;

    // ---- Help ------------------------------------------------------------------------
    let help_website = MenuItemBuilder::with_id("help-website", "Website").build(app)?;
    let help_community = MenuItemBuilder::with_id("help-community", "Community").build(app)?;
    let sep_p = PredefinedMenuItem::separator(app)?;
    let help_shortcuts = MenuItemBuilder::with_id("help-shortcuts", "Show Keyboard Shortcuts")
        .accelerator("CmdOrCtrl+Shift+Comma")
        .build(app)?;
    let help_md = MenuItemBuilder::with_id("help-md-shortcuts", "Show Markdown Shortcuts").build(app)?;
    let help_sync = MenuItemBuilder::with_id("help-sync-error", "Report Sync Error").build(app)?;
    let help = SubmenuBuilder::new(app, "Help")
        .items(&[
            &help_website,
            &help_community,
            &sep_p,
            &help_shortcuts,
            &help_md,
            &help_sync,
        ])
        .build()?;

    MenuBuilder::new(app)
        .items(&[&file, &edit, &format, &view, &navigation, &window, &help])
        .build()
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![save_markdown])
        .setup(|app| {
            let marks = Arc::new(TabMarks {
                docs: Mutex::new(Vec::new()),
                focus: Mutex::new(None),
            });

            let menu = build_menu(app, &marks)?;
            app.set_menu(menu)?;

            // The web app reports its tab list → rebuild the Documents ✓ rows.
            {
                let marks = marks.clone();
                let handle = app.handle().clone();
                app.listen("leon://docs", move |ev| {
                    // Event::payload() is the serialized JSON string.
                    let Ok(v) = serde_json::from_str::<serde_json::Value>(ev.payload()) else {
                        return;
                    };
                    let Some(arr) = v.as_array() else {
                        return;
                    };
                    let mut docs = marks.docs.lock().unwrap();
                    docs.clear();
                    for d in arr {
                        let id = d.get("id").and_then(|v| v.as_str());
                        let title = d.get("title").and_then(|v| v.as_str());
                        if let (Some(id), Some(title)) = (id, title) {
                            docs.push((id.to_string(), title.to_string()));
                        }
                    }
                    drop(docs);
                    if let Ok(menu) = build_menu(&handle, &marks) {
                        let _ = handle.set_menu(menu);
                    }
                });
            }
            // A focus move re-checks the ✓ row.
            {
                let marks = marks.clone();
                let handle = app.handle().clone();
                app.listen("leon://tab", move |ev| {
                    let Ok(v) = serde_json::from_str::<serde_json::Value>(ev.payload()) else {
                        return;
                    };
                    if let Some(focus) = v.get("id").and_then(|x| x.as_str()) {
                        *marks.focus.lock().unwrap() = Some(focus.to_string());
                    }
                    if let Ok(menu) = build_menu(&handle, &marks) {
                        let _ = handle.set_menu(menu);
                    }
                });
            }

            let handle = app.handle().clone();
            handle.on_menu_event(move |app, event| {
                let id = event.id().as_ref();
                match id {
                    "open" => {
                        let h = app.clone();
                        app.dialog()
                            .file()
                            .add_filter("Markdown", &["md"])
                            .pick_file(move |picked| {
                                let Some(path) = picked else {
                                    return;
                                };
                                let Some(p) = path.into_path().ok() else {
                                    return;
                                };
                                let Ok(content) = std::fs::read_to_string(&p) else {
                                    return;
                                };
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
                        let _ = app.emit("leon://save", serde_json::json!({ "mode": id }));
                    }
                    "quit" => app.exit(0),
                    "win-fill" | "win-zoom" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.maximize();
                        }
                    }
                    "win-center" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.center();
                        }
                    }
                    "win-actual-size" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w
                                .set_size(tauri::Size::Logical(tauri::LogicalSize::new(1280.0, 800.0)));
                        }
                    }
                    "win-front" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.set_focus();
                        }
                    }
                    "win-float" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.set_always_on_top(true);
                        }
                    }
                    "win-left-half" | "win-right-half" | "win-top-half" | "win-bottom-half" => {
                        if let Some(w) = app.get_webview_window("main") {
                            if let Ok(size) = w.inner_size() {
                                let (sw, sh) = (size.width as f64, size.height as f64);
                                let (pw, ph, hw, hh) = match id {
                                    "win-left-half" => (0.0, 0.0, sw / 2.0, sh),
                                    "win-right-half" => (sw / 2.0, 0.0, sw / 2.0, sh),
                                    "win-top-half" => (0.0, 0.0, sw, sh / 2.0),
                                    _ => (0.0, sh / 2.0, sw, sh / 2.0),
                                };
                                let _ = w.set_size(tauri::Size::Logical(tauri::LogicalSize::new(hw, hh)));
                                let _ = w.set_position(tauri::Position::Logical(tauri::LogicalPosition::new(pw, ph)));
                            }
                        }
                    }
                    "help-website" => open_url("https://www.craft.do"),
                    "help-community" => open_url("https://www.craft.do/community"),
                    // Every other row rides the web app's command router.
                    _ => {
                        let _ = app.emit("leon://menu", serde_json::json!({ "id": id }));
                    }
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}