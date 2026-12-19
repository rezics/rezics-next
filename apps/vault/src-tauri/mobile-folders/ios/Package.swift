// swift-tools-version:5.3
import PackageDescription

let package = Package(
  name: "tauri-plugin-vault-folders",
  platforms: [.iOS(.v13), .macOS(.v10_13)],
  products: [
    .library(name: "tauri-plugin-vault-folders", type: .static, targets: ["tauri-plugin-vault-folders"])
  ],
  dependencies: [.package(name: "Tauri", path: "../.tauri/tauri-api")],
  targets: [
    .target(name: "tauri-plugin-vault-folders", dependencies: [.byName(name: "Tauri")], path: "Sources")
  ]
)
