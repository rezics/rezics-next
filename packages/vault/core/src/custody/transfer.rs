//! Pairing authority and password recovery are independent. The requester owns an
//! ephemeral key, and an enrolled peer signs the delivery with a device-only key.
//! A designated emergency contact can rewrap a delegated profile without replacing
//! its own open session. No private key or recovery code crosses the bridge.
use super::*;

const REFUSED: &str = "This recovery does not match the selected profile or device.";

fn signature(key: &SigningKey, message: String) -> String {
    STANDARD.encode(key.sign(message.as_bytes()).to_bytes())
}

impl Session {
    pub fn temporary(id: String) -> Self {
        let key = random_key();
        Self {
            owner: Recipient {
                id,
                public_key: public_key(&key),
            },
            key,
        }
    }

    pub fn address(&self) -> &Recipient {
        &self.owner
    }

    pub fn enroll(&self, device: &str, id: &str, password: &str) -> Result<(String, String)> {
        let seed = random_key();
        let signer = SigningKey::from_bytes(&seed);
        let mut salt = [0u8; 16];
        OsRng.fill_bytes(&mut salt);
        let binding = self.owner.binding(&format!("approval:{device}:{id}"));
        let protected = encrypt(&password_key(password, &salt)?, &binding, seed.as_slice())?;
        Ok((
            STANDARD.encode(signer.verifying_key().as_bytes()),
            STANDARD.encode([salt.as_slice(), &protected].concat()),
        ))
    }

    pub fn approve(
        &self,
        device: &str,
        id: &str,
        password: &str,
        protected: &str,
        context: &str,
        recipient: Recipient,
    ) -> Result<(String, String)> {
        if !context.starts_with("[\"rezics-vault-device-v1\",") {
            return Err(REFUSED);
        }
        let record = STANDARD.decode(protected).map_err(|_| REFUSED)?;
        let (salt, data) = record.split_at_checked(16).ok_or(REFUSED)?;
        let binding = self.owner.binding(&format!("approval:{device}:{id}"));
        let seed = Zeroizing::new(
            decrypt(&password_key(password, salt)?, &binding, data)
                .map_err(|_| "Check this device’s approval passphrase.")?,
        );
        let signing = SigningKey::from_bytes(seed.as_slice().try_into().map_err(|_| REFUSED)?);
        let sealed = recipient.envelope(context, &self.key)?.sealed;
        let message = serde_json::to_string(&("rezics-vault-approval-v1", context, &sealed))
            .map_err(|_| REFUSED)?;
        Ok((sealed, signature(&signing, message)))
    }

    pub fn delegate(&self, context: &str, recipient: Recipient) -> Result<(String, String)> {
        if !context.starts_with("[\"rezics-vault-takeover-v1\",") {
            return Err(REFUSED);
        }
        let sealed = recipient.envelope(context, &self.key)?.sealed;
        let message = serde_json::to_string(&("rezics-vault-delegation-v1", context, &sealed))
            .map_err(|_| REFUSED)?;
        Ok((sealed, signature(&self.signing_key()?, message)))
    }

    fn received(&self, context: &str, sealed: &str, owner: Recipient) -> Result<Self> {
        let key = self.revision_key(context, sealed)?;
        if public_key(&key) != owner.public_key {
            return Err(REFUSED);
        }
        Ok(Self { owner, key })
    }

    pub fn accept(&self, context: &str, sealed: &str, owner: Recipient) -> Result<Self> {
        if !context.starts_with("[\"rezics-vault-device-v1\",") {
            return Err(REFUSED);
        }
        self.received(context, sealed, owner)
    }

    pub fn take_over(
        &self,
        context: &str,
        sealed: &str,
        profile: Profile,
        password: &str,
    ) -> Result<(String, String)> {
        if !context.starts_with("[\"rezics-vault-takeover-v1\",") {
            return Err(REFUSED);
        }
        let delegated = self.received(context, sealed, profile.owner)?;
        let next = delegated.rewrap(password)?;
        let message = serde_json::to_string(&(
            "rezics-vault-replace-v1",
            context,
            &profile.wrapped_key,
            &next,
        ))
        .map_err(|_| REFUSED)?;
        Ok((next, signature(&delegated.signing_key()?, message)))
    }
}
