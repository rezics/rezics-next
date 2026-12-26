// The Apple extension links only the Vault core and SQLite, without the app
// runtime. The serial Swift worker owns the handle for one OS invocation.
#[path = "../../src/provider.rs"]
mod provider;
#[path = "../../src/storage.rs"]
mod storage;
use provider::Session;
use std::ffi::{CStr, CString, c_char};
use std::ptr::null_mut;

#[unsafe(no_mangle)]
unsafe extern "C" fn vault_provider_open(root: *const c_char) -> *mut Session {
    let Ok(root) = unsafe { CStr::from_ptr(root) }.to_str() else {
        return null_mut();
    };
    Session::open(root.into())
        .map(|s| Box::into_raw(Box::new(s)))
        .unwrap_or(null_mut())
}
#[unsafe(no_mangle)]
unsafe extern "C" fn vault_provider_call(
    session: *mut Session,
    input: *const c_char,
) -> *mut c_char {
    let Ok(input) = unsafe { CStr::from_ptr(input) }.to_str() else {
        return null_mut();
    };
    unsafe { &mut *session }
        .call(input)
        .and_then(|s| CString::new(s).ok())
        .map(CString::into_raw)
        .unwrap_or(null_mut())
}
#[unsafe(no_mangle)]
unsafe extern "C" fn vault_provider_release(text: *mut c_char) {
    drop(unsafe { CString::from_raw(text) });
}
#[unsafe(no_mangle)]
unsafe extern "C" fn vault_provider_close(session: *mut Session) {
    drop(unsafe { Box::from_raw(session) });
}
