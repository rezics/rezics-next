fn main() {
    #[cfg(target_os = "windows")]
    {
        println!("cargo:rerun-if-changed=.temp/ui/favicon.ico");
        tauri_winres::WindowsResource::new()
            .set("ProductName", "REZICS Overlay")
            .set("FileDescription", "REZICS Overlay")
            .set_icon_with_id(".temp/ui/favicon.ico", "1")
            .compile()
            .expect("failed to embed the REZICS Overlay icon");
    }
}
