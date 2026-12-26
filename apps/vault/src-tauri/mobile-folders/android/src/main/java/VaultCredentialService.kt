package app.rezics.vault.folders

import android.app.PendingIntent
import android.content.Intent
import android.os.CancellationSignal
import android.os.OutcomeReceiver
import androidx.annotation.RequiresApi
import androidx.credentials.exceptions.*
import androidx.credentials.provider.*
import java.util.UUID

// No credential index is published outside the encrypted vault. The system
// chooser opens one local account picker for the selected credential type.
@RequiresApi(34)
class VaultCredentialService : CredentialProviderService() {
    private fun open(kind: String): PendingIntent {
        val intent = Intent(this, ProviderActivity::class.java)
            .setAction("$kind/" + UUID.randomUUID())
        return PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_ONE_SHOT)
    }

    override fun onBeginCreateCredentialRequest(
        request: BeginCreateCredentialRequest, cancellationSignal: CancellationSignal,
        callback: OutcomeReceiver<BeginCreateCredentialResponse, CreateCredentialException>
    ) {
        if (cancellationSignal.isCanceled) return
        val kind = when (request) {
            is BeginCreatePublicKeyCredentialRequest -> "create"
            is BeginCreatePasswordCredentialRequest -> "save"
            else -> return callback.onResult(BeginCreateCredentialResponse())
        }
        callback.onResult(BeginCreateCredentialResponse(listOf(CreateEntry("REZICS Vault", open(kind)))))
    }

    override fun onBeginGetCredentialRequest(
        request: BeginGetCredentialRequest, cancellationSignal: CancellationSignal,
        callback: OutcomeReceiver<BeginGetCredentialResponse, GetCredentialException>
    ) {
        if (cancellationSignal.isCanceled) return
        val entries = request.beginGetCredentialOptions.mapNotNull { option ->
            when (option) {
                is BeginGetPublicKeyCredentialOption ->
                    PublicKeyCredentialEntry(this, "Choose a passkey", open("get"), option)
                is BeginGetPasswordOption ->
                    PasswordCredentialEntry(this, "Choose a password", open("password"), option)
                else -> null
            }
        }
        callback.onResult(BeginGetCredentialResponse(entries))
    }

    override fun onClearCredentialStateRequest(
        request: ProviderClearCredentialStateRequest, cancellationSignal: CancellationSignal,
        callback: OutcomeReceiver<Void?, ClearCredentialException>
    ) {
        // There is no persistent sign-in or auto-select session.
        callback.onResult(null)
    }
}
