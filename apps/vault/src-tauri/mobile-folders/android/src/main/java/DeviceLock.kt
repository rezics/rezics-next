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
import java.io.File
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.SecureRandom
import java.security.spec.MGF1ParameterSpec
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.Mac
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.OAEPParameterSpec
import javax.crypto.spec.PSource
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
                val id = args.getString("id")
                val alias = "rezics.vault.$id"
                val store = KeyStore.getInstance(provider).apply { load(null) }
                if (action == "remove") {
                    store.deleteEntry(alias)
                    envelope(host, id).delete()
                    invoke.resolve(JSObject().put("removed", true))
                    return@thread
                }
                if (action == "prepare") {
                    check(!store.containsAlias(alias))
                    invoke.resolve(JSObject().put("key", prepare(host, id, alias)))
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

    private fun envelope(host: Activity, id: String) =
        File(host.noBackupFilesDir, "vault-${UUID.fromString(id)}.oaep")

    // Android Keystore authenticates each private operation. A fresh random
    // session key can be wrapped with the public key at sign-in without a prompt.
    private val oaep = OAEPParameterSpec("SHA-256", "MGF1", MGF1ParameterSpec.SHA1, PSource.PSpecified.DEFAULT)

    @Suppress("DEPRECATION")
    private fun requireHardware(key: PrivateKey) {
        val info = KeyFactory.getInstance(key.algorithm, provider).getKeySpec(key, KeyInfo::class.java)
        check(info.isInsideSecureHardware && info.isUserAuthenticationRequired)
    }

    @RequiresApi(30)
    private fun prepare(host: Activity, id: String, alias: String): String {
        val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, provider)
        generator.initialize(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(2048)
            .setDigests(KeyProperties.DIGEST_SHA256)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_RSA_OAEP)
            .setUserAuthenticationRequired(true)
            .setUserAuthenticationParameters(0,
                KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL)
            .build())
        val pair = generator.generateKeyPair()
        requireHardware(pair.private)
        val key = ByteArray(32).also { SecureRandom().nextBytes(it) }
        try {
            val cipher = Cipher.getInstance("RSA/ECB/OAEPPadding")
            cipher.init(Cipher.ENCRYPT_MODE, pair.public, oaep)
            val box = cipher.doFinal(key)
            check(box.size == 256)
            envelope(host, id).outputStream().use { it.write(box); it.fd.sync() }
            return Base64.encodeToString(key, Base64.NO_WRAP)
        } finally {
            key.fill(0)
        }
    }

    @RequiresApi(30)
    fun open(host: Activity, id: String, scope: String, reply: (String?) -> Unit) {
        val store = KeyStore.getInstance(provider).apply { load(null) }
        val key = store.getKey("rezics.vault.$id", null)
        if (key is PrivateKey) {
            check(scope == "profile")
            requireHardware(key)
            val file = envelope(host, id)
            check(file.length() == 256L)
            val box = file.readBytes()
            val cipher = Cipher.getInstance("RSA/ECB/OAEPPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, oaep)
            host.runOnUiThread { authenticate(host, BiometricPrompt.CryptoObject(cipher), scope, reply) {
                requireNotNull(it.cipher).doFinal(box)
            } }
            return
        }
        check(key is SecretKey)
        val info = SecretKeyFactory.getInstance(key.algorithm, provider)
            .getKeySpec(key, KeyInfo::class.java) as KeyInfo
        @Suppress("DEPRECATION")
        check(info.isInsideSecureHardware && info.isUserAuthenticationRequired)
        val mac = Mac.getInstance("HmacSHA256").apply { init(key) }
        host.runOnUiThread { authenticate(host, BiometricPrompt.CryptoObject(mac), scope, reply) {
            requireNotNull(it.mac).doFinal("rezics-vault-local-v1/$scope".toByteArray())
        } }
    }

    @RequiresApi(30)
    private fun authenticate(host: Activity, operation: BiometricPrompt.CryptoObject, scope: String,
        reply: (String?) -> Unit, finish: (BiometricPrompt.CryptoObject) -> ByteArray) {
        try {
            val title = if (scope == "approval") "Authorize Vault device approval" else "Unlock Vault"
            val prompt = BiometricPrompt.Builder(host).setTitle(title)
                .setAllowedAuthenticators(authenticators).build()
            prompt.authenticate(operation, CancellationSignal(), host.mainExecutor,
                object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationError(code: Int, message: CharSequence) {
                        reply(null)
                    }

                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                        try {
                            val bytes = finish(requireNotNull(result.cryptoObject))
                            try {
                                check(bytes.size == 32)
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
