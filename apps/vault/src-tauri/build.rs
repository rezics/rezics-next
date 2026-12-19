fn main() {
    // The desktop executable links the rlib. The mobile cdylib has no Windows entry
    // point, so MinGW would auto-export every Rust symbol and overflow the PE ordinal table.
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows")
        && std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("gnu")
    {
        println!("cargo:rustc-link-arg-cdylib=-Wl,--exclude-all-symbols");
    }

    let manifest =
        tauri_build::AppManifest::new().commands(&["vault_request", "vault_read", "vault_swap"]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("failed to prepare REZICS Vault");
}
