fn main() {
    let manifest =
        tauri_build::AppManifest::new().commands(&["vault_request", "vault_read", "vault_swap"]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("failed to prepare REZICS Vault");
}
