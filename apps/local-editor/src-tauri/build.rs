fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "open_manuscript",
            "save_manuscript",
            "save_manuscript_as",
        ]),
    ))
    .expect("failed to prepare the local editor");
}
