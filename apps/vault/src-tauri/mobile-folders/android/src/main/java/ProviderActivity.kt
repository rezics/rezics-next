package app.rezics.vault.folders

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.util.Base64
import android.view.WindowManager
import android.webkit.*
import androidx.annotation.Keep
import androidx.annotation.RequiresApi
import androidx.credentials.*
import androidx.credentials.provider.CallingAppInfo
import androidx.credentials.provider.PendingIntentHandler
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.util.UUID
import java.util.concurrent.Executors

@Keep
@RequiresApi(34)
class ProviderActivity : Activity() {
    private val token = UUID.randomUUID().toString()
    private val queue = Executors.newSingleThreadExecutor()
    private lateinit var web: WebView
    private lateinit var kind: String
    private var request: JSONObject? = null
    private var allowed = emptySet<String>()
    private var ended = false
    private external fun dispatch(root: String, token: String, payload: String?): String?

    // Only explicitly trusted, signed browser packages can assert a website
    // origin. A native app without an origin needs a different DAL flow.
    private fun origin(caller: CallingAppInfo): String {
        val apps = JSONArray()
        fun add(name: String, cert: String) {
            if (cert.isEmpty()) return
            val signature = JSONObject().put("build", "release").put("cert_fingerprint_sha256", cert)
            val info = JSONObject().put("package_name", name).put("signatures", JSONArray().put(signature))
            apps.put(JSONObject().put("type", "android").put("info", info))
        }
        add("org.rezics.browser", BuildConfig.BROWSER_CERTIFICATE)
        // Stable Chrome release certificate from Google's privileged-app list.
        add("com.android.chrome", "F0:FD:6C:5B:41:0F:25:CB:25:C3:B5:33:46:C8:97:2F:AE:30:F8:EE:74:11:DF:91:04:80:AD:6B:2D:60:DB:83")
        val uri = URI(requireNotNull(caller.getOrigin(JSONObject().put("apps", apps).toString())))
        require(uri.scheme == "https" && uri.userInfo == null && uri.host != null &&
            uri.rawPath in setOf("", "/") && uri.query == null && uri.fragment == null)
        val port = if (uri.port == 443 || uri.port == -1) "" else ":${uri.port}"
        return "https://${uri.host.lowercase()}$port"
    }

    private fun begin(): JSONObject {
        val data = JSONObject().put("kind", kind)
        fun passkey(json: String, hash: ByteArray?) {
            data.put("options", JSONObject(json))
            if (hash != null) data.put("hash", Base64.encodeToString(hash,
                Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP))
        }
        if (kind == "create" || kind == "save") {
            val create = requireNotNull(PendingIntentHandler.retrieveProviderCreateCredentialRequest(intent))
            data.put("origin", origin(create.callingAppInfo))
            when (val credential = create.callingRequest) {
                is CreatePublicKeyCredentialRequest -> {
                    require(kind == "create")
                    passkey(credential.requestJson, credential.clientDataHash)
                }
                is CreatePasswordRequest -> {
                    require(kind == "save")
                    data.put("username", credential.id).put("password", credential.password)
                }
                else -> error("Unsupported credential")
            }
        } else {
            val get = requireNotNull(PendingIntentHandler.retrieveProviderGetCredentialRequest(intent))
            data.put("origin", origin(get.callingAppInfo))
            if (kind == "get") {
                val option = get.credentialOptions.filterIsInstance<GetPublicKeyCredentialOption>().single()
                passkey(option.requestJson, option.clientDataHash)
            } else {
                require(kind == "password")
                allowed = get.credentialOptions.filterIsInstance<GetPasswordOption>().single().allowedUserIds
                data.put("allowed", JSONArray(allowed))
            }
        }
        return data
    }

    private fun complete(value: JSONObject?) {
        if (ended || isFinishing) return
        ended = true
        try {
            if (value == null) return
            val result = Intent()
            when (kind) {
                "save" -> {
                    require(value.getBoolean("saved"))
                    PendingIntentHandler.setCreateCredentialResponse(result, CreatePasswordResponse())
                }
                "create" -> PendingIntentHandler.setCreateCredentialResponse(result,
                    CreatePublicKeyCredentialResponse(value.toString()))
                "password" -> {
                    val username = value.getString("username")
                    require(allowed.isEmpty() || username in allowed)
                    PendingIntentHandler.setGetCredentialResponse(result, GetCredentialResponse(
                        PasswordCredential(username, value.getString("password"))))
                }
                "get" -> PendingIntentHandler.setGetCredentialResponse(result,
                    GetCredentialResponse(PublicKeyCredential(value.toString())))
                else -> return
            }
            setResult(RESULT_OK, result)
        } catch (_: Exception) {
            setResult(RESULT_CANCELED)
        } finally {
            finish()
        }
    }

    private inner class Bridge {
        @JavascriptInterface
        fun postMessage(message: String) {
            runOnUiThread {
                if (ended || isFinishing || isDestroyed) return@runOnUiThread
                val body = JSONObject(message)
                val args = body.getJSONObject("args")
                val id = body.getInt("id")
                fun reply(result: String?) {
                    runOnUiThread {
                        if (!ended && !isDestroyed) {
                            val encoded = result?.let { JSONObject.quote(it) } ?: "null"
                            web.evaluateJavascript("window.vaultReply($id,$encoded)", null)
                        }
                    }
                }
                when (body.getString("command")) {
                    "begin" -> {
                        reply(request?.toString())
                        request = null
                    }
                    "finish" -> complete(args.optJSONObject("result"))
                    "vault_device_key" -> queue.execute {
                        try {
                            DeviceLock.open(this@ProviderActivity, args.getString("id"), "profile") { key ->
                                reply(key?.let { JSONObject.quote(it) })
                            }
                        } catch (_: Exception) { reply(null) }
                    }
                    else -> queue.execute { reply(dispatch(dataDir.absolutePath, token, message)) }
                }
            }
        }
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        setResult(RESULT_CANCELED)
        if (state != null) return finish()
        try {
            kind = requireNotNull(intent.action).substringBefore('/')
            request = begin()
            System.loadLibrary("rezics_vault_app")
        } catch (_: Exception) { return finish() }
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        val base = "https://vault-provider.invalid/"
        web = WebView(this)
        web.settings.apply {
            javaScriptEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            blockNetworkLoads = true
        }
        web.filterTouchesWhenObscured = true
        web.importantForAutofill = android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                val file = request.url.toString().removePrefix(base)
                val mime = when (file) {
                    "provider.html" -> "text/html"
                    "provider.js" -> "application/javascript"
                    "provider.css" -> "text/css"
                    else -> return WebResourceResponse("text/plain", "UTF-8", null)
                }
                return WebResourceResponse(mime, "UTF-8", assets.open(file))
            }
        }
        web.addJavascriptInterface(Bridge(), "VaultProvider")
        setContentView(web)
        web.loadUrl(base + "provider.html")
    }

    override fun onStop() {
        super.onStop()
        if (!ended) finish()
    }

    override fun onDestroy() {
        ended = true
        if (::web.isInitialized) {
            web.removeJavascriptInterface("VaultProvider")
            web.destroy()
            queue.execute { dispatch(dataDir.absolutePath, token, null) }
        }
        queue.shutdown()
        super.onDestroy()
    }
}
