fn main() {
    println!("cargo:rerun-if-changed=ios/Package.swift");
    println!("cargo:rerun-if-changed=ios/Sources");
    println!("cargo:rerun-if-changed=android/src");
    println!("cargo:rerun-if-changed=android/build.gradle.kts");
    // Native bridge only. The webview has no direct plugin commands.
    tauri_plugin::Builder::new(&[])
        .android_path("android")
        .ios_path("ios")
        .build();
}
