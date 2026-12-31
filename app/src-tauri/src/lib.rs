mod server;

use server::{Received, Shared, Status};

#[tauri::command]
fn get_backlog(state: tauri::State<Shared>) -> Vec<Received> {
    state.lock().unwrap().backlog.iter().cloned().collect()
}

#[tauri::command]
fn clear_backlog(state: tauri::State<Shared>) {
    state.lock().unwrap().backlog.clear();
}

#[tauri::command]
fn get_status(state: tauri::State<Shared>) -> Status {
    state.lock().unwrap().status.clone()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let shared: Shared = Default::default();
    let port = server::port_from_env();
    shared.lock().unwrap().status.port = port;

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(shared.clone())
        .setup(move |app| {
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(server::serve(handle, shared, port));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_backlog, clear_backlog, get_status])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
