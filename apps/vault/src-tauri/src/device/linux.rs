// Linux desktops vary in their screen-lock and keyring policies. Require a
// dedicated FIDO2 credential with built-in UV and hmac-secret, and keep an
// independent installation secret in Secret Service. No PIN goes through JS.
use super::{Response, UNAVAILABLE};
use base64::{Engine, engine::general_purpose::STANDARD};
use hmac::{Hmac, KeyInit, Mac};
use sha2::{Digest, Sha256};
use std::{
    fs::File,
    io::{Read, Write},
    path::Path,
    process::{Command, Stdio},
};
use tauri::AppHandle;
use zeroize::Zeroizing;

const TOKEN: &str = "/usr/bin/fido2-token";
const CREATE: &str = "/usr/bin/fido2-cred";
const ASSERT: &str = "/usr/bin/fido2-assert";
const SECRET: &str = "/usr/bin/secret-tool";
const APP: &str = "app.rezics.vault";
const RP: &str = "vault.rezics.local";

fn run(program: &str, args: &[&str], input: &str) -> Response<Zeroizing<String>> {
    // Do not put key material into arguments, logs or the filesystem.
    let mut child = Command::new(program)
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| UNAVAILABLE)?;
    let sent = child
        .stdin
        .take()
        .ok_or(UNAVAILABLE)?
        .write_all(input.as_bytes());
    let output = child.wait_with_output().map_err(|_| UNAVAILABLE)?;
    if !output.status.success() || sent.is_err() {
        return Err(UNAVAILABLE);
    }
    Ok(Zeroizing::new(
        String::from_utf8(output.stdout).map_err(|_| UNAVAILABLE)?,
    ))
}

fn random() -> Response<Zeroizing<String>> {
    let mut data = Zeroizing::new([0u8; 32]);
    File::open("/dev/urandom")
        .and_then(|mut f| f.read_exact(&mut data[..]))
        .map_err(|_| UNAVAILABLE)?;
    Ok(Zeroizing::new(STANDARD.encode(&data[..])))
}

fn device() -> Response<String> {
    if ![CREATE, ASSERT, SECRET]
        .iter()
        .all(|path| Path::new(path).is_file())
    {
        return Err(UNAVAILABLE);
    }
    let list = run(TOKEN, &["-L"], "")?;
    let mut found = None;
    for path in list
        .lines()
        .filter_map(|row| row.split_once(':').map(|(path, _)| path))
    {
        if !path
            .strip_prefix("/dev/hidraw")
            .is_some_and(|n| n.parse::<u32>().is_ok())
        {
            continue;
        }
        let Ok(info) = run(TOKEN, &["-I", path], "") else {
            continue;
        };
        let has = |flag: &str| {
            info.split(|c: char| c.is_whitespace() || c == ',')
                .any(|word| word == flag)
        };
        if has("uv") && has("hmac-secret") {
            if found.is_some() {
                return Err(UNAVAILABLE);
            }
            found = Some(path.to_owned());
        }
    }
    found.ok_or(UNAVAILABLE)
}

pub(super) fn process(
    _app: &AppHandle,
    action: &str,
    id: &str,
    scope: &str,
    output: &mut [u8; 32],
) -> Response<()> {
    if action == "remove" {
        run(
            SECRET,
            &["clear", "application", APP, "installation", id],
            "",
        )?;
        return Ok(());
    }
    let path = device()?;
    if action == "supported" {
        return Ok(());
    }
    if action == "create" {
        let request = format!(
            "{}\n{RP}\nREZICS Vault\n{}\n",
            random()?.as_str(),
            random()?.as_str()
        );
        let attestation = run(
            CREATE,
            &["-M", "-h", "-v", "-q", "-c", "3", &path],
            &request,
        )?;
        let credential = run(CREATE, &["-V", "-h", "-v", "-c", "3"], &attestation)?;
        let local = Zeroizing::new(format!("{}\n{}", random()?.as_str(), credential.as_str()));
        run(
            SECRET,
            &[
                "store",
                "--label=REZICS Vault device lock",
                "application",
                APP,
                "installation",
                id,
            ],
            &local,
        )?;
    }
    let stored = run(
        SECRET,
        &["lookup", "application", APP, "installation", id],
        "",
    )?;
    let (secret, credential) = stored.split_once('\n').ok_or(UNAVAILABLE)?;
    let (credential_id, public) = credential.split_once('\n').ok_or(UNAVAILABLE)?;
    let secret = Zeroizing::new(STANDARD.decode(secret).map_err(|_| UNAVAILABLE)?);
    if secret.len() != 32
        || credential_id.is_empty()
        || !public.starts_with("-----BEGIN PUBLIC KEY-----")
    {
        return Err(UNAVAILABLE);
    }
    let salt = STANDARD.encode(Sha256::digest(format!(
        "rezics-vault-local-v1/{id}/{scope}"
    )));
    let challenge = random()?;
    let request = format!("{}\n{RP}\n{credential_id}\n{salt}\n", challenge.as_str());
    let result = run(
        ASSERT,
        &["-G", "-h", "-p", "-t", "uv=true", &path],
        &request,
    )?;
    let lines = result.lines().collect::<Vec<_>>();
    if lines.len() != 5 || lines[0] != challenge.as_str() || lines[1] != RP {
        return Err(UNAVAILABLE);
    }
    // Check both flags on the signed assertion. Only the public verification
    // key is ever handed to the verifier as a file.
    let mut key = tempfile::NamedTempFile::new().map_err(|_| UNAVAILABLE)?;
    key.write_all(public.as_bytes()).map_err(|_| UNAVAILABLE)?;
    run(
        ASSERT,
        &[
            "-V",
            "-p",
            "-v",
            "-h",
            key.path().to_str().ok_or(UNAVAILABLE)?,
        ],
        &(lines[..4].join("\n") + "\n"),
    )?;
    let prf = Zeroizing::new(STANDARD.decode(lines[4]).map_err(|_| UNAVAILABLE)?);
    if prf.len() != 32 {
        return Err(UNAVAILABLE);
    }
    let mut mac = Hmac::<Sha256>::new_from_slice(&secret).map_err(|_| UNAVAILABLE)?;
    mac.update(&prf);
    output.copy_from_slice(&mac.finalize().into_bytes());
    Ok(())
}

pub(super) fn watch(lock: extern "C" fn()) {
    std::thread::spawn(move || {
        use std::io::{BufRead, BufReader};
        let Ok(mut monitor) = Command::new("/usr/bin/dbus-monitor")
            .args([
                "--session",
                "type='signal',interface='org.freedesktop.ScreenSaver',member='ActiveChanged'",
                "type='signal',interface='org.gnome.ScreenSaver',member='ActiveChanged'",
            ])
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
        else {
            return;
        };
        if let Some(pipe) = monitor.stdout.take() {
            for line in BufReader::new(pipe).lines().map_while(Result::ok) {
                if line.trim() == "boolean true" {
                    lock();
                }
            }
        }
        let _ = monitor.wait();
    });
}
