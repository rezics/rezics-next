import Darwin
import Foundation
import Tauri
import UIKit
import WebKit
import UniformTypeIdentifiers

private struct WriteRequest: Decodable {
  let token: String
  let source: String
  let name: String
}

private final class BackupFolders: Plugin, UIDocumentPickerDelegate {
  private var pending: Invoke?
  private var lockObserver: NSObjectProtocol?

  override func load(webview: WKWebView) {
    if let previous = lockObserver { NotificationCenter.default.removeObserver(previous) }
    lockObserver = NotificationCenter.default.addObserver(
      forName: UIApplication.protectedDataWillBecomeUnavailableNotification, object: nil, queue: .main
    ) { [weak webview] _ in
      webview?.evaluateJavaScript("window.dispatchEvent(new Event('vault:device-lock'))")
    }
  }

  deinit {
    if let observer = lockObserver { NotificationCenter.default.removeObserver(observer) }
  }

  @objc func deviceLock(_ invoke: Invoke) { DeviceLock.perform(invoke) }

  @objc func chooseFolder(_ invoke: Invoke) {
    DispatchQueue.main.async {
      guard self.pending == nil, let presenter = invoke.presentingViewController(),
        presenter.viewIfLoaded?.window != nil, presenter.presentedViewController == nil
      else {
        invoke.reject("Could not open the folder picker.")
        return
      }
      let picker: UIDocumentPickerViewController
      if #available(iOS 14.0, *) {
        picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder], asCopy: false)
      } else {
        picker = UIDocumentPickerViewController(documentTypes: ["public.folder"], in: .open)
      }
      self.pending = invoke
      picker.delegate = self
      picker.allowsMultipleSelection = false
      picker.modalPresentationStyle = .fullScreen
      presenter.present(picker, animated: true)
    }
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    pending?.resolve()
    pending = nil
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    guard let invoke = pending else { return }
    pending = nil
    guard let folder = urls.first, folder.isFileURL, folder.startAccessingSecurityScopedResource() else {
      invoke.reject("Choose a writable folder outside Vault.")
      return
    }
    defer { folder.stopAccessingSecurityScopedResource() }
    do {
      let home = URL(fileURLWithPath: NSHomeDirectory()).resolvingSymlinksInPath().pathComponents
      guard !folder.resolvingSymlinksInPath().pathComponents.starts(with: home),
        try folder.resourceValues(forKeys: [.isDirectoryKey]).isDirectory == true
      else {
        invoke.reject("Choose a directory outside Vault.")
        return
      }
      let bookmark = try folder.bookmarkData(
        options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil
      )
      invoke.resolve(["token": bookmark.base64EncodedString(), "name": folder.lastPathComponent])
    } catch {
      invoke.reject("Could not retain folder access.")
    }
  }

  @objc func writeBackup(_ invoke: Invoke) {
    DispatchQueue.global(qos: .utility).async {
      guard let request = try? invoke.parseArgs(WriteRequest.self),
        let bookmark = Data(base64Encoded: request.token)
      else {
        invoke.reject("Invalid backup request.")
        return
      }
      var stale = false
      guard let folder = try? URL(
        resolvingBookmarkData: bookmark, options: .withoutUI, relativeTo: nil,
        bookmarkDataIsStale: &stale
      ), !stale, folder.startAccessingSecurityScopedResource() else {
        invoke.resolve(["permission": false])
        return
      }
      defer { folder.stopAccessingSecurityScopedResource() }
      let files = FileManager.default
      let source = URL(fileURLWithPath: request.source).resolvingSymlinksInPath()
      guard let cache = files.urls(for: .cachesDirectory, in: .userDomainMask).first,
        source.pathComponents.starts(with: cache.resolvingSymlinksInPath().pathComponents),
        source.lastPathComponent.hasPrefix("vault-export-"),
        request.name.range(of: #"^rezics-vault-[a-zA-Z0-9-]+\.json$"#, options: .regularExpression) != nil
      else {
        invoke.reject("Invalid backup file.")
        return
      }

      let destination = folder.appendingPathComponent(request.name)
      var error: NSError?
      var saved = false
      NSFileCoordinator().coordinate(writingItemAt: destination, options: [], error: &error) { target in
        let staged = target.deletingLastPathComponent().appendingPathComponent(UUID().uuidString + ".part")
        do {
          try files.copyItem(at: source, to: staged)
          defer { try? files.removeItem(at: staged) }
          let output = try FileHandle(forWritingTo: staged)
          guard fsync(output.fileDescriptor) == 0 else { return }
          try output.close()
          guard files.contentsEqual(atPath: source.path, andPath: staged.path) else { return }
          // Same-directory move refuses an existing destination.
          try files.moveItem(at: staged, to: target)
          saved = true
        } catch {
          saved = false
        }
      }
      invoke.resolve(["saved": saved && error == nil])
    }
  }
}

@_cdecl("init_plugin_vault_folders")
public func initVaultFolders() -> Plugin {
  BackupFolders()
}
