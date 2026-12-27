//! The native process and the browser worker each keep one in-memory profile session.
//! A request can return decrypted content or a sealed key, never a profile or revision secret key.

mod custody;

use custody::{Profile, Recipient, Session};
use serde::Deserialize;
use serde_json::json;
use totp_rs::{Algorithm, Builder, Secret};
use zeroize::Zeroizing;

type Result<T> = std::result::Result<T, &'static str>;
type Sensitive = Zeroizing<String>;

#[derive(Deserialize)]
#[serde(
    tag = "action",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum Request {
    Managed {
        owner: Recipient,
        content: Sensitive,
        authority: Sensitive,
    },
    Create {
        protection_id: String,
        password: Option<Sensitive>,
    },
    WrapLocal {
        installation: String,
        key: Sensitive,
    },
    OpenLocal {
        owner: Recipient,
        installation: String,
        key: Sensitive,
        sealed: String,
        confirm: bool,
    },
    Unlock {
        profile: Profile,
        password: Sensitive,
        recovery: bool,
    },
    Confirm {
        profile: Profile,
        password: Sensitive,
        recovery: bool,
    },
    Rewrap {
        password: Sensitive,
    },
    Enroll {
        device: String,
        id: String,
        password: Sensitive,
    },
    UnlockDevice {
        owner: Recipient,
        device: String,
        id: String,
        password: Sensitive,
        protected: String,
        unlock: String,
    },
    Approve {
        device: String,
        id: String,
        password: Sensitive,
        protected: String,
        context: String,
        recipient: Recipient,
    },
    BeginTransfer {
        id: String,
    },
    EndTransfer,
    AcceptTransfer {
        context: String,
        envelope: String,
        owner: Recipient,
    },
    Delegate {
        context: String,
        recipient: Recipient,
    },
    TakeOver {
        protection_id: String,
        context: String,
        envelope: String,
        profile: Profile,
        password: Sensitive,
    },
    Lock,
    Seal {
        context: String,
        plaintext: Sensitive,
        recipients: Vec<Recipient>,
    },
    Open {
        context: String,
        ciphertext: String,
        envelope: String,
    },
    Rebox {
        context: String,
        envelope: String,
        recipient: Recipient,
    },
    LocalIndex {
        rows: Vec<(String, Sensitive)>,
        read: bool,
    },
    SigningKey,
    Attest {
        message: String,
    },
    Verify {
        public_key: String,
        message: String,
        signature: String,
    },
    Destruction,
    Sign {
        code: Sensitive,
        message: String,
        public_key: String,
    },
    AuthenticateArchive {
        digest: String,
    },
    VerifyArchive {
        digest: String,
        mac: String,
    },
    Otp {
        seed: Sensitive,
        time_ms: u64,
        algorithm: String,
        digits: usize,
        period: u64,
    },
}

fn otp(seed: &str, time_ms: u64, algorithm: &str, digits: usize, period: u64) -> Result<String> {
    let invalid = "Check the authenticator seed, algorithm, digits and period.";
    let algorithm = match algorithm {
        "SHA1" => Algorithm::SHA1,
        "SHA256" => Algorithm::SHA256,
        "SHA512" => Algorithm::SHA512,
        _ => return Err(invalid),
    };
    if !matches!(digits, 6 | 8) || period == 0 {
        return Err(invalid);
    }
    let normalized = seed
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .map(|c| c.to_ascii_uppercase())
        .collect::<String>();
    let secret = Secret::try_from_base32(normalized.trim_end_matches('=')).map_err(|_| invalid)?;
    if secret.as_bytes().is_empty() {
        return Err(invalid);
    }
    // Imported accounts can already have seeds shorter than the RFC recommendation.
    let token = Builder::new()
        .with_algorithm(algorithm)
        .with_digits(digits as u8)
        .with_skew(0)
        .with_step_duration(period)
        .with_secret(secret)
        .build_noncompliant();
    Ok(token.generate(time_ms / 1000).to_string())
}

#[derive(Default)]
pub struct Vault {
    session: Option<Session>,
    transfer: Option<Session>,
}

impl Vault {
    pub fn lock(&mut self) {
        self.session = None;
        self.transfer = None;
    }

    fn active(&self) -> Result<&Session> {
        self.session.as_ref().ok_or("Unlock the vault first.")
    }

    pub fn execute(&mut self, request: String) -> Result<String> {
        let request = Zeroizing::new(request);
        let command = serde_json::from_str(&request).map_err(|_| "Invalid vault request.")?;
        let value = match command {
            Request::Managed {
                owner,
                content,
                authority,
            } => {
                self.lock();
                self.session = Some(Session::managed(owner, &content, &authority)?);
                json!(null)
            }
            Request::Create {
                protection_id,
                password,
            } => {
                self.lock();
                let (session, profile, recovery_code) =
                    Session::create(protection_id, password.as_ref().map(|p| p.as_str()))?;
                self.session = Some(session);
                json!({ "profile": profile, "recoveryCode": recovery_code })
            }
            Request::WrapLocal { installation, key } => {
                json!(self.active()?.wrap_local(&installation, &key)?)
            }
            Request::OpenLocal {
                owner,
                installation,
                key,
                sealed,
                confirm,
            } => {
                if !confirm {
                    self.lock();
                }
                let candidate = Session::open_local(owner, &installation, &key, &sealed)?;
                if confirm {
                    if candidate.public_signing_key()? != self.active()?.public_signing_key()? {
                        return Err("The device key does not match this profile.");
                    }
                } else {
                    self.session = Some(candidate);
                }
                json!(null)
            }
            Request::Unlock {
                profile,
                password,
                recovery,
            } => {
                self.lock();
                self.session = Some(Session::unlock(profile, &password, recovery)?);
                json!(null)
            }
            Request::Confirm {
                profile,
                password,
                recovery,
            } => {
                // A mistyped confirmation must leave the open vault and its drafts intact.
                self.active()?.confirm(profile, &password, recovery)?;
                json!(null)
            }
            Request::Lock => {
                self.lock();
                json!(null)
            }
            Request::Rewrap { password } => json!(self.active()?.rewrap(&password)?),
            Request::Enroll {
                device,
                id,
                password,
            } => {
                let (verifier, protected, unlock) =
                    self.active()?.enroll(&device, &id, &password)?;
                json!({ "verifier":verifier, "protected":protected,"unlock":unlock })
            }
            Request::UnlockDevice {
                owner,
                device,
                id,
                password,
                protected,
                unlock,
            } => {
                self.lock();
                self.session = Some(Session::unlock_device(
                    owner, &device, &id, &password, &protected, &unlock,
                )?);
                json!(null)
            }
            Request::Approve {
                device,
                id,
                password,
                protected,
                context,
                recipient,
            } => {
                let (sealed, proof) = self
                    .active()?
                    .approve(&device, &id, &password, &protected, &context, recipient)?;
                json!({"box":sealed,"proof":proof})
            }
            Request::BeginTransfer { id } => {
                if self.session.is_some() {
                    return Err("Lock before requesting assistance.");
                }
                let transfer = Session::temporary(id);
                let address = json!(transfer.address());
                self.transfer = Some(transfer);
                address
            }
            Request::EndTransfer => {
                self.transfer = None;
                json!(null)
            }
            Request::AcceptTransfer {
                context,
                envelope,
                owner,
            } => {
                let transfer = self.transfer.take().ok_or("Start recovery again.")?;
                if self.session.is_some() {
                    return Err("This profile is already open.");
                }
                self.session = Some(transfer.accept(&context, &envelope, owner)?);
                json!(null)
            }
            Request::Delegate { context, recipient } => {
                let (sealed, proof) = self.active()?.delegate(&context, recipient)?;
                json!({"box":sealed,"proof":proof})
            }
            Request::TakeOver {
                protection_id,
                context,
                envelope,
                profile,
                password,
            } => {
                let (wrapped, proof) = self.active()?.take_over(
                    &context,
                    &envelope,
                    profile,
                    &protection_id,
                    &password,
                )?;
                json!({"wrappedKey":wrapped,"proof":proof})
            }
            Request::Seal {
                context,
                plaintext,
                recipients,
            } => {
                let (ciphertext, keys) = self.active()?.seal(&context, &plaintext, &recipients)?;
                json!({ "ciphertext": ciphertext, "keys": keys })
            }
            Request::Open {
                context,
                ciphertext,
                envelope,
            } => {
                json!(self.active()?.open(&context, &ciphertext, &envelope)?)
            }
            Request::Rebox {
                context,
                envelope,
                recipient,
            } => {
                json!(self.active()?.rebox(&context, &envelope, recipient)?)
            }
            Request::LocalIndex { rows, read } => {
                json!(self.active()?.local_index(rows, read)?)
            }
            Request::SigningKey => json!(self.active()?.public_signing_key()?),
            Request::Attest { message } => json!(self.active()?.attest(&message)?),
            Request::Verify {
                public_key,
                message,
                signature,
            } => {
                custody::verify(&public_key, &message, &signature)?;
                json!(null)
            }
            Request::Destruction => {
                let (public_key, code) = custody::destruction();
                json!({ "publicKey": public_key, "code": code })
            }
            Request::Sign {
                code,
                message,
                public_key,
            } => {
                self.active()?;
                json!(custody::sign(&code, &message, &public_key)?)
            }
            Request::AuthenticateArchive { digest } => {
                json!(self.active()?.authenticate_archive(&digest)?)
            }
            Request::VerifyArchive { digest, mac } => {
                if let Err(error) = self.active()?.verify_archive(&digest, &mac) {
                    self.lock();
                    return Err(error);
                }
                json!(null)
            }
            Request::Otp {
                seed,
                time_ms,
                algorithm,
                digits,
                period,
            } => {
                self.active()?;
                json!(otp(&seed, time_ms, &algorithm, digits, period)?)
            }
        };
        Ok(value.to_string())
    }
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen]
pub fn vault_request(request: String) -> std::result::Result<String, wasm_bindgen::JsValue> {
    use std::cell::RefCell;
    thread_local! { static VAULT: RefCell<Vault> = RefCell::default(); }
    VAULT
        .with(|vault| vault.borrow_mut().execute(request))
        .map_err(wasm_bindgen::JsValue::from_str)
}
