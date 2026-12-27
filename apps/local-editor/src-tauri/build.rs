fn main() {
    let generator = "../../../scripts/brand-icons.mjs";
    println!("cargo:rerun-if-changed={generator}");
    println!("cargo:rerun-if-changed=../../../packages/brand-tools/index.mjs");
    println!("cargo:rerun-if-changed=../../../packages/ui/brand/rezics.svg");
    for file in ["icons/icon.png", "icons/icon.ico", "icons/icon.icns"] {
        println!("cargo:rerun-if-changed={file}");
        let status = std::process::Command::new("node")
            .args([generator, "rezics", file, "128"])
            .status()
            .expect("failed to start the REZICS icon generator");
        assert!(status.success(), "could not render {file}");
    }
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "open_manuscript",
            "release_manuscript",
            "save_manuscript",
            "save_manuscript_as",
            "write_proof",
        ]),
    ))
    .expect("failed to prepare the local editor");
}
