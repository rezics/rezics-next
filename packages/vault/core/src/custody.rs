use argon2::{Algorithm, Argon2, Block, Params, Version};
use base64::Engine;
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use chacha20poly1305::{
    XChaCha20Poly1305, XNonce,
    aead::{Aead, KeyInit, Payload},
};
use crypto_box::{
    PublicKey, SecretKey,
    aead::{OsRng, rand_core::RngCore},
};
use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};
use hkdf::Hkdf;
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

use super::Result;
mod transfer;

type Key = Zeroizing<[u8; 32]>;

const INVALID: &str = "The encrypted record could not be authenticated.";
const UNLOCK: &str =
    "Check your vault password or recovery code and the integrity of your profile.";
const RECIPIENT: &str = "Invalid recipient key.";

fn random_key() -> Key {
    let mut key = Key::default();
    OsRng.fill_bytes(key.as_mut());
    key
}

fn code(prefix: &str, key: &Key) -> String {
    format!("{prefix}-{}", URL_SAFE_NO_PAD.encode(key.as_slice()))
}

fn read_code(prefix: &str, value: &str) -> Result<Key> {
    let error = "Invalid vault code.";
    let encoded = value
        .trim()
        .strip_prefix(prefix)
        .and_then(|s| s.strip_prefix('-'))
        .ok_or(error)?;
    let mut key = Key::default();
    if URL_SAFE_NO_PAD
        .decode_slice(encoded, key.as_mut())
        .map_err(|_| error)?
        != 32
    {
        return Err(error);
    }
    Ok(key)
}

fn local_key(encoded: &str) -> Result<Key> {
    let mut key = Key::default();
    if STANDARD
        .decode_slice(encoded, key.as_mut())
        .map_err(|_| UNLOCK)?
        != 32
    {
        return Err(UNLOCK);
    }
    Ok(key)
}

fn password_key(password: &str, salt: &[u8]) -> Result<Key> {
    if password.is_empty() {
        return Err("Enter a vault password.");
    }
    // RFC 9106, section 7.4, memory-constrained profile. Parameters are part of v1.
    let params = Params::new(64 * 1024, 3, 4, Some(32)).map_err(|_| UNLOCK)?;
    let mut blocks = Zeroizing::new(vec![Block::default(); params.block_count()]);
    let mut key = Key::default();
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into_with_memory(
            password.as_bytes(),
            salt,
            key.as_mut(),
            blocks.as_mut_slice(),
        )
        .map_err(|_| UNLOCK)?;
    Ok(key)
}

// Encoded records carry a 24-byte nonce followed by ciphertext and the 16-byte tag.
fn encrypt(key: &Key, aad: &[u8], msg: &[u8]) -> Result<Vec<u8>> {
    let mut nonce = XNonce::default();
    OsRng.fill_bytes(&mut nonce);
    let ciphertext = XChaCha20Poly1305::new((&**key).into())
        .encrypt(&nonce, Payload { msg, aad })
        .map_err(|_| INVALID)?;
    Ok([nonce.as_slice(), &ciphertext].concat())
}

fn decrypt(key: &Key, aad: &[u8], record: &[u8]) -> Result<Vec<u8>> {
    let (nonce, msg) = record.split_at_checked(24).ok_or(INVALID)?;
    let nonce: &XNonce = nonce.try_into().map_err(|_| INVALID)?;
    XChaCha20Poly1305::new((&**key).into())
        .decrypt(nonce, Payload { msg, aad })
        .map_err(|_| INVALID)
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Recipient {
    id: String,
    public_key: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    #[serde(flatten)]
    owner: Recipient,
    protection_id: String,
    wrapped_key: Option<String>,
    recovery: Option<String>,
    recovery_verifier: Option<String>,
}

impl Recipient {
    fn binding(&self, purpose: &str) -> Vec<u8> {
        serde_json::to_vec(&(
            "rezics-vault-profile-v1",
            purpose,
            &self.id,
            &self.public_key,
        ))
        .expect("string tuple")
    }

    fn envelope(&self, context: &str, key: &Key) -> Result<Envelope> {
        let public_key =
            PublicKey::from_slice(&STANDARD.decode(&self.public_key).map_err(|_| RECIPIENT)?)
                .map_err(|_| RECIPIENT)?;
        // crypto_box accepts any 32 bytes. Reject non-contributory public keys before sealing.
        let peer = x25519_dalek::PublicKey::from(public_key.to_bytes());
        if !x25519_dalek::EphemeralSecret::random()
            .diffie_hellman(&peer)
            .was_contributory()
        {
            return Err(RECIPIENT);
        }
        let mut payload = Zeroizing::new([0u8; 64]);
        payload[..32].copy_from_slice(key.as_slice());
        payload[32..].copy_from_slice(&Sha256::digest(context.as_bytes()));
        let sealed = public_key
            .seal(&mut OsRng, &payload[..])
            .map_err(|_| RECIPIENT)?;
        Ok(Envelope {
            recipient: self.id.clone(),
            sealed: STANDARD.encode(sealed),
        })
    }
}

#[derive(Serialize)]
pub struct Envelope {
    recipient: String,
    #[serde(rename = "box")]
    sealed: String,
}

pub struct Session {
    owner: Recipient,
    key: Key,
    // Independent profiles derive their own signer. Managed recovery receives
    // the content secret under different custody from this writer secret.
    authority: Option<Key>,
}

fn public_key(key: &Key) -> String {
    STANDARD.encode(SecretKey::from_bytes(**key).public_key().as_bytes())
}

impl Session {
    fn address_id(&self) -> Result<String> {
        let managed = self.authority.is_some();
        let domain = if managed { "managed" } else { "independent" };
        let data = serde_json::to_vec(&(
            "rezics-vault-address-v1",
            domain,
            &self.owner.public_key,
            self.public_signing_key()?,
        ))
        .map_err(|_| INVALID)?;
        let mut bytes = Sha256::digest(data);
        bytes[6] = (bytes[6] & 15) | if managed { 128 } else { 64 };
        bytes[8] = (bytes[8] & 63) | 128;
        let hex = format!(
            "{:032x}",
            u128::from_be_bytes(bytes[..16].try_into().map_err(|_| INVALID)?)
        );
        Ok(format!(
            "{}-{}-{}-{}-{}",
            &hex[..8],
            &hex[8..12],
            &hex[12..16],
            &hex[16..20],
            &hex[20..]
        ))
    }

    fn checked(owner: Recipient, key: Key, authority: Option<Key>) -> Result<Self> {
        let candidate = Self {
            owner,
            key,
            authority,
        };
        if public_key(&candidate.key) != candidate.owner.public_key
            || candidate.address_id()? != candidate.owner.id
        {
            return Err(UNLOCK);
        }
        Ok(candidate)
    }

    pub fn managed(owner: Recipient, content: &str, authority: &str) -> Result<Self> {
        Self::checked(owner, local_key(content)?, Some(local_key(authority)?))
    }

    fn material(&self) -> Zeroizing<Vec<u8>> {
        let mut keys = Zeroizing::new(self.key.to_vec());
        if let Some(authority) = &self.authority {
            keys.extend_from_slice(authority.as_slice());
        }
        keys
    }

    fn from_material(owner: Recipient, bytes: &[u8]) -> Result<Self> {
        let (content, rest) = bytes.split_at_checked(32).ok_or(UNLOCK)?;
        let key = Zeroizing::new(content.try_into().map_err(|_| UNLOCK)?);
        let authority = if rest.is_empty() {
            None
        } else {
            Some(Zeroizing::new(rest.try_into().map_err(|_| UNLOCK)?))
        };
        Self::checked(owner, key, authority)
    }

    pub fn create(
        protection_id: String,
        password: Option<&str>,
    ) -> Result<(Self, Profile, String)> {
        let key = random_key();
        let owner = Recipient {
            id: String::new(),
            public_key: public_key(&key),
        };
        let mut session = Self {
            owner,
            key,
            authority: None,
        };
        session.owner.id = session.address_id()?;
        let rescue = random_key();
        let profile = Profile {
            owner: session.owner.clone(),
            protection_id,
            wrapped_key: password.map(|value| session.rewrap(value)).transpose()?,
            recovery_verifier: Some(
                STANDARD.encode(recovery_signer(&rescue)?.verifying_key().as_bytes()),
            ),
            recovery: Some(STANDARD.encode(encrypt(
                &rescue,
                &session.owner.binding("recovery"),
                session.key.as_slice(),
            )?)),
        };
        Ok((session, profile, code("RV1", &rescue)))
    }

    pub fn unlock(profile: Profile, password: &str, recovery: bool) -> Result<Self> {
        let owner = profile.owner;
        let bytes = if recovery {
            let rescue = read_code("RV1", password)?;
            let record = STANDARD
                .decode(profile.recovery.ok_or(UNLOCK)?)
                .map_err(|_| UNLOCK)?;
            decrypt(&rescue, &owner.binding("recovery"), &record)
        } else {
            let wrapped = STANDARD
                .decode(profile.wrapped_key.ok_or(UNLOCK)?)
                .map_err(|_| UNLOCK)?;
            let (salt, record) = wrapped.split_at_checked(16).ok_or(UNLOCK)?;
            decrypt(
                &password_key(password, salt)?,
                &owner.binding("password"),
                record,
            )
        }
        .map_err(|_| UNLOCK)?;
        let bytes = Zeroizing::new(bytes);
        if recovery && bytes.len() != 32 {
            return Err(UNLOCK);
        }
        Self::from_material(owner, &bytes)
    }

    pub fn confirm(&self, profile: Profile, password: &str, recovery: bool) -> Result<()> {
        if self.owner.id != profile.owner.id || self.owner.public_key != profile.owner.public_key {
            return Err(UNLOCK);
        }
        let candidate = Self::unlock(profile, password, recovery)?;
        if candidate.public_signing_key()? != self.public_signing_key()? {
            return Err(UNLOCK);
        }
        Ok(())
    }

    pub fn wrap_local(&self, installation: &str, key: &str) -> Result<String> {
        let binding = self.owner.binding(&format!("local:{installation}"));
        Ok(STANDARD.encode(encrypt(&local_key(key)?, &binding, &self.material())?))
    }

    pub fn open_local(
        owner: Recipient,
        installation: &str,
        key: &str,
        sealed: &str,
    ) -> Result<Self> {
        let binding = owner.binding(&format!("local:{installation}"));
        let data = STANDARD.decode(sealed).map_err(|_| UNLOCK)?;
        let raw = Zeroizing::new(decrypt(&local_key(key)?, &binding, &data)?);
        Self::from_material(owner, &raw)
    }

    pub fn rewrap(&self, password: &str) -> Result<String> {
        let mut salt = [0u8; 16];
        OsRng.fill_bytes(&mut salt);
        let record = encrypt(
            &password_key(password, &salt)?,
            &self.owner.binding("password"),
            &self.material(),
        )?;
        Ok(STANDARD.encode([salt.as_slice(), &record].concat()))
    }

    fn derive(&self, purpose: &[u8]) -> Result<Key> {
        let mut key = Key::default();
        Hkdf::<Sha256>::new(None, self.key.as_slice())
            .expand(purpose, key.as_mut())
            .map_err(|_| INVALID)?;
        Ok(key)
    }

    fn signing_key(&self) -> Result<SigningKey> {
        if let Some(seed) = &self.authority {
            return Ok(SigningKey::from_bytes(seed));
        }
        let seed = self.derive(b"rezics-vault-signing-v1")?;
        Ok(SigningKey::from_bytes(&seed))
    }

    pub fn public_signing_key(&self) -> Result<String> {
        Ok(STANDARD.encode(self.signing_key()?.verifying_key().as_bytes()))
    }

    pub fn attest(&self, message: &str) -> Result<String> {
        if !message.starts_with("[\"rezics-vault-grant-v1\",")
            && !message.starts_with("[\"rezics-vault-emergency-grant-v1\",")
            && !message.starts_with("[\"rezics-vault-commit-v1\",")
        {
            return Err("Expected a vault grant or commit.");
        }
        Ok(STANDARD.encode(self.signing_key()?.sign(message.as_bytes()).to_bytes()))
    }

    // Local summaries are never transferable revision envelopes. One IPC request
    // processes a page and authenticates each row against its own log and address.
    pub fn local_index(
        &self,
        rows: Vec<(String, super::Sensitive)>,
        read: bool,
    ) -> Result<Vec<String>> {
        let key = self.derive(b"rezics-vault-local-index-v1")?;
        rows.into_iter()
            .map(|(context, value)| {
                let aad = context.as_bytes();
                if read {
                    let record = STANDARD.decode(value.as_bytes()).map_err(|_| INVALID)?;
                    String::from_utf8(decrypt(&key, aad, &record)?).map_err(|_| INVALID)
                } else {
                    Ok(STANDARD.encode(encrypt(&key, aad, value.as_bytes())?))
                }
            })
            .collect()
    }

    fn archive_mac(&self, digest: &str) -> Result<Hmac<Sha256>> {
        let mut key = Key::default();
        Hkdf::<Sha256>::new(None, &self.material())
            .expand(b"rezics-vault-archive-v1", key.as_mut())
            .map_err(|_| INVALID)?;
        let mut tag = Hmac::<Sha256>::new_from_slice(key.as_slice()).map_err(|_| INVALID)?;
        tag.update(digest.as_bytes());
        Ok(tag)
    }

    pub fn authenticate_archive(&self, digest: &str) -> Result<String> {
        Ok(STANDARD.encode(self.archive_mac(digest)?.finalize().into_bytes()))
    }

    pub fn verify_archive(&self, digest: &str, mac: &str) -> Result<()> {
        let bytes = STANDARD.decode(mac).map_err(|_| INVALID)?;
        self.archive_mac(digest)?
            .verify_slice(&bytes)
            .map_err(|_| INVALID)
    }

    pub fn seal(
        &self,
        context: &str,
        plaintext: &str,
        recipients: &[Recipient],
    ) -> Result<(String, Vec<Envelope>)> {
        if recipients.is_empty() || context.is_empty() {
            return Err("A revision needs a context and at least one recipient.");
        }
        let key = random_key();
        let keys = recipients
            .iter()
            .map(|recipient| recipient.envelope(context, &key))
            .collect::<Result<Vec<_>>>()?;
        let ciphertext = encrypt(&key, context.as_bytes(), plaintext.as_bytes())?;
        Ok((STANDARD.encode(ciphertext), keys))
    }

    fn revision_key(&self, context: &str, sealed: &str) -> Result<Key> {
        let envelope = STANDARD.decode(sealed).map_err(|_| INVALID)?;
        if envelope.len() != 112 {
            return Err(INVALID);
        }
        let secret = SecretKey::from_bytes(*self.key);
        let bytes = Zeroizing::new(secret.unseal(&envelope).map_err(|_| INVALID)?);
        let (key, digest) = bytes.split_at_checked(32).ok_or(INVALID)?;
        if digest != Sha256::digest(context.as_bytes()).as_slice() {
            return Err(INVALID);
        }
        Ok(Zeroizing::new(key.try_into().map_err(|_| INVALID)?))
    }

    pub fn open(&self, context: &str, ciphertext: &str, sealed: &str) -> Result<String> {
        let key = self.revision_key(context, sealed)?;
        let record = STANDARD.decode(ciphertext).map_err(|_| INVALID)?;
        String::from_utf8(decrypt(&key, context.as_bytes(), &record)?).map_err(|_| INVALID)
    }

    pub fn rebox(&self, context: &str, sealed: &str, recipient: Recipient) -> Result<String> {
        let key = self.revision_key(context, sealed)?;
        Ok(recipient.envelope(context, &key)?.sealed)
    }
}

pub fn destruction() -> (String, String) {
    let seed = random_key();
    let public = SigningKey::from_bytes(&seed).verifying_key();
    (STANDARD.encode(public.as_bytes()), code("DV1", &seed))
}

fn recovery_signer(rescue: &Key) -> Result<SigningKey> {
    let mut seed = Key::default();
    Hkdf::<Sha256>::new(None, rescue.as_slice())
        .expand(b"rezics-vault-recovery-approval-v1", seed.as_mut())
        .map_err(|_| INVALID)?;
    Ok(SigningKey::from_bytes(&seed))
}

pub fn sign(value: &str, message: &str, public_key: &str) -> Result<String> {
    if message.starts_with("[\"rezics-vault-recovery-approval-v1\",") {
        let signing = recovery_signer(&read_code("RV1", value)?)?;
        if STANDARD.encode(signing.verifying_key().as_bytes()) != public_key {
            return Err(UNLOCK);
        }
        return Ok(STANDARD.encode(signing.sign(message.as_bytes()).to_bytes()));
    }
    if !message.starts_with("[\"rezics-vault-destroy-v1\",") {
        return Err("Expected a destruction authorization.");
    }
    let seed = read_code("DV1", value)?;
    let signing_key = SigningKey::from_bytes(&seed);
    if STANDARD.encode(signing_key.verifying_key().as_bytes()) != public_key {
        return Err("The destruction code does not match this vault.");
    }
    let signature = signing_key.sign(message.as_bytes());
    Ok(STANDARD.encode(signature.to_bytes()))
}

pub fn verify(public_key: &str, message: &str, signature: &str) -> Result<()> {
    let invalid = "Invalid vault signature.";
    let bytes = STANDARD.decode(public_key).map_err(|_| invalid)?;
    let key =
        VerifyingKey::from_bytes(&bytes.try_into().map_err(|_| invalid)?).map_err(|_| invalid)?;
    let signature = Signature::from_slice(&STANDARD.decode(signature).map_err(|_| invalid)?)
        .map_err(|_| invalid)?;
    key.verify_strict(message.as_bytes(), &signature)
        .map_err(|_| invalid)
}
