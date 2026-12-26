import CryptoKit
import Foundation
import LocalAuthentication
import Security
import Tauri

private struct Request: Decodable {
  let action: String
  let id: String?
  let scope: String?
}

enum DeviceLock {
  static func perform(_ invoke: Invoke) {
    DispatchQueue.global(qos: .userInitiated).async {
      let failure = "Device unlock is unavailable."
      guard let request = try? invoke.parseArgs(Request.self) else {
        invoke.reject(failure)
        return
      }
      let context = LAContext()
      defer { context.invalidate() }
      if request.action == "supported" {
        invoke.resolve(["supported": context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil)])
        return
      }
      guard let id = request.id else {
        invoke.reject(failure)
        return
      }
      var query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "app.rezics.vault.unlock",
        kSecAttrAccount as String: id,
        kSecAttrSynchronizable as String: false,
      ]
      if request.action == "remove" {
        let status = SecItemDelete(query as CFDictionary)
        invoke.resolve(["removed": status == errSecSuccess || status == errSecItemNotFound])
        return
      }
      guard let scope = request.scope else {
        invoke.reject(failure)
        return
      }
      let input = Data("rezics-vault-local-v1/\(scope)".utf8)
      if request.action == "create" || request.action == "prepare" {
        guard let acl = SecAccessControlCreateWithFlags(
          nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .userPresence, nil
        ) else {
          invoke.reject(failure)
          return
        }
        var item = query
        item[kSecAttrAccessControl as String] = acl
        let key = SymmetricKey(size: .bits256)
        item[kSecValueData as String] = key.withUnsafeBytes { Data($0) }
        guard SecItemAdd(item as CFDictionary, nil) == errSecSuccess else {
          invoke.reject(failure)
          return
        }
        if request.action == "prepare" {
          let output = HMAC<SHA256>.authenticationCode(for: input, using: key)
          invoke.resolve(["key": Data(output).base64EncodedString()])
          return
        }
      }
      context.localizedReason = scope == "approval" ? "Authorize Vault device approval" : "Unlock Vault"
      query[kSecUseAuthenticationContext as String] = context
      query[kSecReturnData as String] = true
      var result: CFTypeRef?
      guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
        let data = result as? Data, data.count == 32
      else {
        invoke.reject(failure)
        return
      }
      let output = HMAC<SHA256>.authenticationCode(for: input, using: SymmetricKey(data: data))
      invoke.resolve(["key": Data(output).base64EncodedString()])
    }
  }
}
