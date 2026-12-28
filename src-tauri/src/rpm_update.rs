//! Installs RPM updates. The updater plugin runs `rpm -U`, which rpm 6 (Fedora 43+) refuses for
//! packages without a GPG signature. `download` has already checked the package against the
//! updater's public key, so rpm can safely skip its own check.

use std::sync::Mutex;

use tauri::{ipc::Channel, AppHandle, Manager, State};
use tauri_plugin_updater::UpdaterExt;

#[derive(Default)]
pub struct DownloadedRpm(Mutex<Option<Vec<u8>>>);

#[tauri::command]
pub async fn rpm_update_download(
    app: AppHandle,
    downloaded: State<'_, DownloadedRpm>,
    on_progress: Channel<f64>,
) -> Result<(), String> {
    let update = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?
        .ok_or("The update is no longer available")?;

    let mut received = 0;
    let bytes = update
        .download(
            |chunk, total| {
                received += chunk;
                if let Some(total) = total.filter(|t| *t > 0) {
                    let _ = on_progress.send(received as f64 / total as f64);
                }
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;

    *downloaded.0.lock().unwrap() = Some(bytes);
    Ok(())
}

#[tauri::command]
pub async fn rpm_update_install(
    app: AppHandle,
    downloaded: State<'_, DownloadedRpm>,
) -> Result<(), String> {
    let bytes = downloaded.0.lock().unwrap().take();
    let bytes = bytes.ok_or("The update was not downloaded")?;
    let folder = app.path().app_cache_dir().map_err(|e| e.to_string())?;

    tauri::async_runtime::spawn_blocking(move || {
        std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
        let package = folder.join("update.rpm");
        std::fs::write(&package, bytes).map_err(|e| e.to_string())?;
        let output = std::process::Command::new("pkexec")
            .args(["rpm", "-U", "--nosignature"])
            .arg(&package)
            .output();
        let _ = std::fs::remove_file(&package);

        let output = output.map_err(|e| format!("Could not run pkexec: {e}"))?;
        match output.status.code() {
            Some(0) => Ok(()),
            // pkexec's own code for a password prompt that the user closed
            Some(126) => Err("The password request was cancelled.".into()),
            _ => Err(String::from_utf8_lossy(&output.stderr).trim().to_string()),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}
