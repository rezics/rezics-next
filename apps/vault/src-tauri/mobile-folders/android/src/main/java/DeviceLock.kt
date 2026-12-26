package app.rezics.vault.folders

import android.app.Activity
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricManager.Authenticators
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.annotation.RequiresApi
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import java.security.KeyStore
import javax.crypto.KeyGenerator
import javax.crypto.Mac
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import kotlin.concurrent.thread

internal object DeviceLock {
    private const val unavailable = "Device unlock is unavailable."
    private const val provider = "AndroidKeyStore"
    private const val authenticators = Authenticators.BIOMETRIC_STRONG or Authenticators.DEVICE_CREDENTIAL

    fun perform(host: Activity, invoke: Invoke) {
        if (Build.VERSION.SDK_INT < 30) {
            invoke.reject(unavailable)
            return
        }
        thread {
            try {
                val args = invoke.getArgs()
                val action = args.getString("action")
                if (action == "supported") {
                    val allowed = host.getSystemService(BiometricManager::class.java)
                        .canAuthenticate(authenticators) == BiometricManager.BIOMETRIC_SUCCESS
                    invoke.resolve(JSObject().put("supported", allowed))
                    return@thread
                }
                val alias = "rezics.vault." + args.getString("id")
                val store = KeyStore.getInstance(provider).apply { load(null) }
                if (action == "remove") {
                    store.deleteEntry(alias)
                    invoke.resolve(JSObject().put("removed", true))
                    return@thread
                }
                if (action == "create") {
                    check(!store.containsAlias(alias))
                    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_HMAC_SHA256, provider)
                    generator.init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN)
                        .setKeySize(256)
                        .setUserAuthenticationRequired(true)
                        .setUserAuthenticationParameters(0,
                            KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL)
                        .build())
                    generator.generateKey()
                }
                open(host, args.getString("id"), args.getString("scope")) { result ->
                    if (result == null) invoke.reject(unavailable)
                    else invoke.resolve(JSObject().put("key", result))
                }
            } catch (_: Exception) {
                invoke.reject(unavailable)
            }
        }
    }

    @RequiresApi(30)
    fun open(host: Activity, id: String, scope: String, reply: (String?) -> Unit) {
        val store = KeyStore.getInstance(provider).apply { load(null) }
        val key = store.getKey("rezics.vault.$id", null) as SecretKey
        val info = SecretKeyFactory.getInstance(key.algorithm, provider)
            .getKeySpec(key, KeyInfo::class.java) as KeyInfo
        @Suppress("DEPRECATION")
        check(info.isInsideSecureHardware && info.isUserAuthenticationRequired)
        val mac = Mac.getInstance("HmacSHA256").apply { init(key) }
        host.runOnUiThread { authenticate(host, mac, scope, reply) }
    }

    @RequiresApi(30)
    private fun authenticate(host: Activity, mac: Mac, scope: String, reply: (String?) -> Unit) {
        try {
            val title = if (scope == "approval") "Authorize Vault device approval" else "Unlock Vault"
            val prompt = BiometricPrompt.Builder(host).setTitle(title)
                .setAllowedAuthenticators(authenticators).build()
            prompt.authenticate(BiometricPrompt.CryptoObject(mac), CancellationSignal(), host.mainExecutor,
                object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationError(code: Int, message: CharSequence) {
                        reply(null)
                    }

                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                        try {
                            val operation = requireNotNull(result.cryptoObject?.mac)
                            val bytes = operation.doFinal("rezics-vault-local-v1/$scope".toByteArray())
                            try {
                                reply(Base64.encodeToString(bytes, Base64.NO_WRAP))
                            } finally {
                                bytes.fill(0)
                            }
                        } catch (_: Exception) {
                            reply(null)
                        }
                    }
                })
        } catch (_: Exception) {
            reply(null)
        }
    }
}
