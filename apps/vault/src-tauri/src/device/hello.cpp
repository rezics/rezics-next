#include <windows.h>
#include <bcrypt.h>
#include <ncrypt.h>
#include <string>
#if __has_include(<userconsentverifierinterop.h>)
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Security.Credentials.UI.h>
#include <userconsentverifierinterop.h>

namespace {
struct Handle {
    NCRYPT_HANDLE value = 0;
    ~Handle() { if (value) NCryptFreeObject(value); }
};
struct Apartment {
    Apartment() { winrt::init_apartment(winrt::apartment_type::multi_threaded); }
    ~Apartment() { winrt::uninit_apartment(); }
};

bool property(NCRYPT_HANDLE handle, LPCWSTR name, DWORD &value) {
    DWORD size = 0;
    return NCryptGetProperty(handle, name, reinterpret_cast<PBYTE>(&value),
                            sizeof(value), &size, 0) == ERROR_SUCCESS && size == sizeof(value);
}

// The TPM protects the local random key at rest. Hello gates each use by
// this application. No biometric sample, Hello PIN or signature enters Vault.
bool consent(HWND window, bool probe, bool approval) {
    using namespace winrt::Windows::Security::Credentials::UI;
    Apartment runtime;
    auto verifier = winrt::get_activation_factory<UserConsentVerifier, ::IUserConsentVerifierInterop>();
    if (UserConsentVerifier::CheckAvailabilityAsync().get() != UserConsentVerifierAvailability::Available)
        return false;
    if (probe) return true;
    winrt::hstring prompt(approval ? L"Authorize Vault device approval" : L"Unlock Vault");
    using Result = winrt::Windows::Foundation::IAsyncOperation<UserConsentVerificationResult>;
    auto answer = winrt::capture<Result>(
        verifier, &::IUserConsentVerifierInterop::RequestVerificationForWindowAsync,
        window, reinterpret_cast<HSTRING>(winrt::get_abi(prompt)));
    return answer.get() == UserConsentVerificationResult::Verified;
}
}

// Older toolchains without the desktop Hello interop API remain password-only.
extern "C" int vault_platform_key(uintptr_t handle, int operation, const char *identifier,
                                  int approval, BYTE output[32], BYTE sealed[256]) noexcept {
    try {
        Handle provider, key;
        DWORD impl = 0;
        if (NCryptOpenStorageProvider(&provider.value, MS_PLATFORM_CRYPTO_PROVIDER, 0)
            || !property(provider.value, NCRYPT_IMPL_TYPE_PROPERTY, impl)
            || !(impl & NCRYPT_IMPL_HARDWARE_FLAG)) return 0;
        if (operation != 3 && !consent(reinterpret_cast<HWND>(handle), operation == 0, approval != 0)) return 0;
        if (operation == 0) return 1;

        std::wstring name(L"REZICS-Vault-");
        while (*identifier) name.push_back(*identifier++);
        if (operation == 1) {
            DWORD length = 2048;
            if (NCryptCreatePersistedKey(provider.value, &key.value, NCRYPT_RSA_ALGORITHM, name.c_str(), 0, 0)
                || NCryptSetProperty(key.value, NCRYPT_LENGTH_PROPERTY, reinterpret_cast<PBYTE>(&length), sizeof(length), 0)
                || NCryptFinalizeKey(key.value, 0)) return 0;
        } else if (NCryptOpenKey(provider.value, &key.value, name.c_str(), 0, 0)) {
            return 0;
        }
        if (operation == 3) {
            if (NCryptDeleteKey(key.value, 0)) return 0;
            key.value = 0;
            return 1;
        }
        DWORD policy = 0;
        if (!property(key.value, NCRYPT_EXPORT_POLICY_PROPERTY, policy) || policy != 0) return 0;
        BCRYPT_OAEP_PADDING_INFO padding{ BCRYPT_SHA256_ALGORITHM, nullptr, 0 };
        DWORD size = 0;
        if (operation == 1) {
            if (BCryptGenRandom(nullptr, output, 32, BCRYPT_USE_SYSTEM_PREFERRED_RNG)) return 0;
            return !NCryptEncrypt(key.value, output, 32, &padding, sealed, 256, &size, NCRYPT_PAD_OAEP_FLAG)
                   && size == 256;
        }
        BYTE plaintext[256] = {};
        bool ok = !NCryptDecrypt(key.value, sealed, 256, &padding, plaintext, sizeof(plaintext),
                                 &size, NCRYPT_PAD_OAEP_FLAG) && size == 32;
        if (ok) CopyMemory(output, plaintext, 32);
        SecureZeroMemory(plaintext, sizeof(plaintext));
        return ok;
    } catch (...) {
        return 0;
    }
}
#else
extern "C" int vault_platform_key(uintptr_t, int, const char *, int, BYTE *, BYTE *) noexcept {
    return 0;
}
#endif

#include <wtsapi32.h>
#include <commctrl.h>

static LRESULT CALLBACK watch(HWND window, UINT message, WPARAM param, LPARAM value,
                              UINT_PTR id, DWORD_PTR callback) {
    if (message == WM_WTSSESSION_CHANGE && param == WTS_SESSION_LOCK) {
        reinterpret_cast<void (*)()>(callback)();
    } else if (message == WM_NCDESTROY) {
        WTSUnRegisterSessionNotification(window);
        RemoveWindowSubclass(window, watch, id);
    }
    return DefSubclassProc(window, message, param, value);
}

extern "C" void vault_watch_lock(uintptr_t handle, void (*locked)()) {
    HWND window = reinterpret_cast<HWND>(handle);
    if (SetWindowSubclass(window, watch, 1, reinterpret_cast<DWORD_PTR>(locked))) {
        WTSRegisterSessionNotification(window, NOTIFY_FOR_THIS_SESSION);
    }
}
