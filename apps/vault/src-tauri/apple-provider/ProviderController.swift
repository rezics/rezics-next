import AuthenticationServices
import CryptoKit
import LocalAuthentication
import Security
import WebKit
#if os(iOS)
import UIKit
#else
import AppKit
#endif

private extension Data {
  var encoded: String {
    base64EncodedString().replacingOccurrences(of: "+", with: "-")
      .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
  }

  init?(encoded: Any?) {
    guard var text = encoded as? String else { return nil }
    text = text.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    self.init(base64Encoded: text + String(repeating: "=", count: (4 - text.count % 4) % 4))
  }
}

// Only the serial provider queue can access this isolated Rust session.
private final class Session {
  private var handle: OpaquePointer?

  deinit {
    if let handle { vault_provider_close(handle) }
  }

  func call(_ message: String) -> String? {
    if handle == nil {
      guard let group = Bundle.main.object(forInfoDictionaryKey: "VaultProviderGroup") as? String,
        let url = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
      else { return nil }
      handle = vault_provider_open(url.path)
    }
    guard let handle, let value = vault_provider_call(handle, message) else { return nil }
    defer { vault_provider_release(value) }
    return String(validatingUTF8: value)
  }

  func deviceKey(_ id: String) -> String? {
    let context = LAContext()
    defer { context.invalidate() }
    context.localizedReason = "Unlock Vault to continue"
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: "app.rezics.vault.unlock",
      kSecAttrAccount as String: id,
      kSecUseDataProtectionKeychain as String: true,
      kSecAttrSynchronizable as String: false,
      kSecUseAuthenticationContext as String: context,
      kSecReturnData as String: true,
    ]
    var item: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
      let secret = item as? Data, secret.count == 32 else { return nil }
    let key = HMAC<SHA256>.authenticationCode(for: Data("rezics-vault-local-v1/profile".utf8),
      using: SymmetricKey(data: secret))
    return "\"" + Data(key).base64EncodedString() + "\""
  }
}

private final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
  weak var controller: ProviderController?

  func userContentController(_ userContentController: WKUserContentController,
    didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
    guard let controller, message.frameInfo.isMainFrame,
      let text = message.body as? String, message.webView === controller.web else {
      replyHandler(nil, "Inactive request")
      return
    }
    controller.receive(text, reply: replyHandler)
  }
}

final class ProviderController: ASCredentialProviderViewController, WKNavigationDelegate {
  private let queue = DispatchQueue(label: "app.rezics.vault.provider")
  private var session: Session?
  private var input: [String: Any]?
  private var operation = ""
  private var hash = Data()
  private var rp = ""
  fileprivate var web: WKWebView?
  private var document: URL? {
    Bundle.main.url(forResource: "provider", withExtension: "html")
  }

  override func loadView() {
    #if os(iOS)
    view = UIView()
    #else
    view = NSView(frame: NSRect(x: 0, y: 0, width: 460, height: 630))
    #endif
  }

  // A domain association alone does not establish a URL scheme or port.
  private func site(_ services: [ASCredentialServiceIdentifier]) -> String? {
    let origins = Set(services.compactMap { service -> String? in
      guard service.type == .URL, let url = URL(string: service.identifier),
        url.scheme == "https", url.user == nil, url.password == nil,
        let host = url.host?.lowercased() else { return nil }
      let port = url.port.flatMap { $0 == 443 ? nil : ":\($0)" } ?? ""
      return "https://" + host + port
    })
    return origins.count == 1 ? origins.first : nil
  }

  override func prepareCredentialList(for serviceIdentifiers: [ASCredentialServiceIdentifier]) {
    guard let origin = site(serviceIdentifiers) else { return cancel() }
    show("password", ["origin": origin])
  }

  override func prepareCredentialList(for serviceIdentifiers: [ASCredentialServiceIdentifier],
    requestParameters parameters: ASPasskeyCredentialRequestParameters) {
    rp = parameters.relyingPartyIdentifier
    hash = parameters.clientDataHash
    let options: [String: Any] = [
      "rpId": rp, "allowCredentials": parameters.allowedCredentials.map {
        ["type": "public-key", "id": $0.encoded]
      },
    ]
    show("get", ["origin": site(serviceIdentifiers) ?? "https://" + rp, "hash": hash.encoded,
      "options": options, "rpOnly": site(serviceIdentifiers) == nil])
  }

  override func prepareInterface(forPasskeyRegistration request: any ASCredentialRequest) {
    guard let registration = request as? ASPasskeyCredentialRequest,
      let identity = request.credentialIdentity as? ASPasskeyCredentialIdentity,
      registration.supportedAlgorithms.contains(where: { $0.rawValue == -7 }) else { return cancel() }
    rp = identity.relyingPartyIdentifier
    hash = registration.clientDataHash
    let options: [String: Any] = [
      "rp": ["id": rp],
      "user": ["name": identity.userName, "id": identity.userHandle.encoded],
      "pubKeyCredParams": [["type": "public-key", "alg": -7]],
      "excludeCredentials": (registration.excludedCredentials ?? []).map {
        ["type": "public-key", "id": $0.credentialID.encoded]
      },
    ]
    show("create", ["origin": "https://" + rp, "hash": hash.encoded, "options": options, "rpOnly": true])
  }

  #if os(iOS)
  @available(iOS 26.2, *)
  override func performWithoutUserInteractionIfPossible(savePasswordRequest: ASSavePasswordRequest) {
    extensionContext.cancelRequest(withError: NSError(domain: ASExtensionErrorDomain,
      code: ASExtensionError.userInteractionRequired.rawValue))
  }

  @available(iOS 26.2, *)
  override func prepareInterface(for request: ASSavePasswordRequest) {
    guard let origin = site([request.serviceIdentifier]) else { return cancel() }
    show("save", ["origin": origin, "username": request.credential.user, "password": request.credential.password])
  }
  #endif

  private func show(_ kind: String, _ data: [String: Any]) {
    guard operation.isEmpty, let document else { return cancel() }
    operation = kind
    session = Session()
    input = data
    input?["kind"] = kind
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    let bridge = Bridge()
    bridge.controller = self
    config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "rezics")
    let web = WKWebView(frame: .zero, configuration: config)
    web.navigationDelegate = self
    self.web = web
    view.addSubview(web)
    web.translatesAutoresizingMaskIntoConstraints = false
    NSLayoutConstraint.activate([
      web.topAnchor.constraint(equalTo: view.topAnchor), web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
      web.leadingAnchor.constraint(equalTo: view.leadingAnchor), web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
    ])
    web.loadFileURL(document, allowingReadAccessTo: document.deletingLastPathComponent())
  }

  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    decisionHandler(action.request.url == document && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { cancel() }

  fileprivate func receive(_ message: String, reply: @escaping (Any?, String?) -> Void) {
    guard let session, let data = try? JSONSerialization.jsonObject(with: Data(message.utf8)) as? [String: Any],
      let command = data["command"] as? String, let args = data["args"] as? [String: Any] else {
      reply(nil, "Inactive request")
      return
    }
    if command == "begin" {
      guard let input, let encoded = try? JSONSerialization.data(withJSONObject: input) else {
        reply(nil, "No request")
        return
      }
      self.input = nil
      reply(String(decoding: encoded, as: UTF8.self), nil)
    } else if command == "finish" {
      reply("null", nil)
      complete(args["result"] as? [String: Any])
    } else {
      queue.async {
        let result = command == "vault_device_key" ? session.deviceKey(args["id"] as? String ?? "") : session.call(message)
        DispatchQueue.main.async { reply(result, result == nil ? "Unlock Vault and try again." : nil) }
      }
    }
  }

  private func cancel() {
    session = nil
    input = nil
    extensionContext.cancelRequest(withError: NSError(domain: ASExtensionErrorDomain,
      code: ASExtensionError.userCanceled.rawValue))
  }

  private func complete(_ result: [String: Any]?) {
    session = nil
    guard let result else { return cancel() }
    if operation == "password", let name = result["username"] as? String, let password = result["password"] as? String {
      extensionContext.completeRequest(withSelectedCredential: ASPasswordCredential(user: name, password: password), completionHandler: nil)
      return
    }
    #if os(iOS)
    if #available(iOS 26.2, *), operation == "save", result["saved"] as? Bool == true {
      extensionContext.completeSavePasswordRequest(completionHandler: nil)
      return
    }
    #endif
    guard let response = result["response"] as? [String: Any], let id = Data(encoded: result["rawId"]) else { return cancel() }
    if operation == "get", let handle = Data(encoded: response["userHandle"]),
      let signature = Data(encoded: response["signature"]), let auth = Data(encoded: response["authenticatorData"]) {
      let credential = ASPasskeyAssertionCredential(userHandle: handle, relyingParty: rp, signature: signature,
        clientDataHash: hash, authenticatorData: auth, credentialID: id)
      extensionContext.completeAssertionRequest(using: credential, completionHandler: nil)
    } else if operation == "create", let attestation = Data(encoded: response["attestationObject"]) {
      let credential = ASPasskeyRegistrationCredential(relyingParty: rp, clientDataHash: hash,
        credentialID: id, attestationObject: attestation)
      extensionContext.completeRegistrationRequest(using: credential, completionHandler: nil)
    } else { cancel() }
  }
}
