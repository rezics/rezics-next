package app.rezics.vault.folders

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import android.system.Os
import android.system.OsConstants
import androidx.activity.result.ActivityResult
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import java.io.InputStream
import java.security.MessageDigest
import kotlin.concurrent.thread

@TauriPlugin
class BackupFolders(private val host: Activity) : Plugin(host) {
    private var screen: BroadcastReceiver? = null

    override fun load(webView: WebView) {
        screen?.let { host.unregisterReceiver(it) }
        val listener = object : BroadcastReceiver() {
            override fun onReceive(context: Context?, intent: Intent?) {
                if (intent?.action == Intent.ACTION_SCREEN_OFF) {
                    webView.post {
                        webView.evaluateJavascript("window.dispatchEvent(new Event('vault:device-lock'))", null)
                    }
                }
            }
        }
        ContextCompat.registerReceiver(host, listener, IntentFilter(Intent.ACTION_SCREEN_OFF),
            ContextCompat.RECEIVER_NOT_EXPORTED)
        screen = listener
    }

    override fun onDestroy(activity: AppCompatActivity) {
        screen?.let { host.unregisterReceiver(it) }
        screen = null
    }

    @Command
    fun deviceLock(invoke: Invoke) = DeviceLock.perform(host, invoke)

    private val resolver = host.contentResolver
    private val access = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION

    @Command
    fun chooseFolder(invoke: Invoke) {
        host.runOnUiThread {
            try {
                val picker = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(
                    access or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
                )
                startActivityForResult(invoke, picker, "folderChosen")
            } catch (_: Exception) {
                invoke.reject("Could not open the folder picker.")
            }
        }
    }

    private fun root(tree: Uri): Uri {
        require(tree.scheme == "content" && DocumentsContract.isTreeUri(tree))
        return DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
    }

    @ActivityCallback
    fun folderChosen(invoke: Invoke, result: ActivityResult) {
        if (result.resultCode == Activity.RESULT_CANCELED) {
            invoke.resolve()
            return
        }
        thread {
            try {
                val data = requireNotNull(result.data)
                val tree = requireNotNull(data.data)
                require(result.resultCode == Activity.RESULT_OK && (data.flags and access) == access)
                val columns = arrayOf(Document.COLUMN_DISPLAY_NAME, Document.COLUMN_FLAGS)
                val name = requireNotNull(resolver.query(root(tree), columns, null, null, null)).use {
                    check(it.moveToFirst() && (it.getInt(1) and Document.FLAG_DIR_SUPPORTS_CREATE) != 0)
                    it.getString(0)
                }
                invoke.resolve(JSObject().put("token", tree.toString()).put("name", name))
            } catch (_: Exception) {
                invoke.reject("Choose a writable directory.")
            }
        }
    }

    // Only persist a selection once Rust has matched the pending picker and installation.
    @Command
    fun rememberFolder(invoke: Invoke) {
        try {
            val tree = Uri.parse(invoke.getArgs().getString("token"))
            resolver.takePersistableUriPermission(tree, access)
            invoke.resolve()
        } catch (_: Exception) {
            invoke.reject("Could not retain folder access.")
        }
    }

    @Command
    fun releaseFolder(invoke: Invoke) {
        try {
            resolver.releasePersistableUriPermission(Uri.parse(invoke.getArgs().getString("token")), access)
        } catch (_: SecurityException) {
            // The user may already have revoked this grant.
        }
        invoke.resolve()
    }

    @Command
    fun writeBackup(invoke: Invoke) {
        thread {
            try {
                val args = invoke.getArgs()
                val tree = Uri.parse(args.getString("token"))
                val source = File(args.getString("source")).canonicalFile
                val name = args.getString("name")
                require(source.parentFile == host.cacheDir.canonicalFile && source.name.startsWith("vault-export-"))
                require(name.matches(Regex("rezics-vault-[a-zA-Z0-9-]+\\.json")))
                if (resolver.persistedUriPermissions.none {
                    it.uri == tree && it.isReadPermission && it.isWritePermission
                }) throw SecurityException()
                publish(root(tree), source, name)
                invoke.resolve(JSObject().put("saved", true))
            } catch (_: SecurityException) {
                invoke.resolve(JSObject().put("permission", false))
            } catch (_: Exception) {
                invoke.reject("Could not publish the encrypted backup.")
            }
        }
    }

    private fun publish(parent: Uri, source: File, name: String) {
        val staged = requireNotNull(DocumentsContract.createDocument(
            resolver, parent, "application/octet-stream", name.removeSuffix(".json") + ".part"
        ))
        try {
            // Never modify a previous document. Refuse a provider that cannot publish a staged copy.
            requireNotNull(resolver.query(staged, arrayOf(Document.COLUMN_FLAGS), null, null, null)).use {
                check(it.moveToFirst() && (it.getInt(0) and Document.FLAG_SUPPORTS_RENAME) != 0)
            }
            val descriptor = requireNotNull(resolver.openFileDescriptor(staged, "w"))
            ParcelFileDescriptor.AutoCloseOutputStream(descriptor).use { output ->
                source.inputStream().use { it.copyTo(output) }
                output.flush()
                // Provider pipes are committed on close. Flush regular files before publication.
                if (OsConstants.S_ISREG(Os.fstat(output.fd).st_mode)) output.fd.sync()
            }
            val saved = digest(requireNotNull(resolver.openInputStream(staged)))
            check(saved.contentEquals(digest(source.inputStream())))
            checkNotNull(DocumentsContract.renameDocument(resolver, staged, name))
        } catch (error: Exception) {
            runCatching { DocumentsContract.deleteDocument(resolver, staged) }
            throw error
        }
    }

    private fun digest(stream: InputStream): ByteArray = stream.use {
        val hash = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(64 * 1024)
        while (true) {
            val length = it.read(buffer)
            if (length < 0) break
            hash.update(buffer, 0, length)
        }
        hash.digest()
    }
}
