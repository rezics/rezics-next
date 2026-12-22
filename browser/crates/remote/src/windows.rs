//! Resolve system clients without searching PATH or trusting a caller's directory.
use crate::Result;
use std::{env, ffi::OsString, os::windows::ffi::OsStringExt, path::PathBuf};
use windows_sys::Win32::System::SystemInformation::GetSystemDirectoryW;

pub fn system_directory() -> Result<PathBuf> {
    let mut buffer = [0_u16; 32768];
    // SAFETY: The OS receives a writable buffer and its exact length in UTF-16 code units.
    let len = unsafe { GetSystemDirectoryW(buffer.as_mut_ptr(), buffer.len() as u32) } as usize;
    if len == 0 || len >= buffer.len() {
        return Err("The Windows system directory is unavailable.");
    }
    Ok(PathBuf::from(OsString::from_wide(&buffer[..len])))
}

pub fn environment() -> impl Iterator<Item = (&'static str, OsString)> {
    [
        "SystemRoot",
        "USERPROFILE",
        "ProgramData",
        "LOCALAPPDATA",
        "APPDATA",
        "TEMP",
        "TMP",
    ]
    .into_iter()
    .filter_map(|key| env::var_os(key).map(|value| (key, value)))
}
