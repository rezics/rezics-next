use super::*;
use tokio::sync::mpsc;

// The synchronous timeout setters returned Unsupported on Windows. Exercise
// real sockets including cancellation without touching a running profile.
#[tokio::test]
async fn disconnect_withdraws_the_pending_request() -> io::Result<()> {
    let unique = format!("rezics-test-{}", Uuid::new_v4());
    #[cfg(windows)]
    let address = unique.to_ns_name::<interprocess::local_socket::GenericNamespaced>()?;
    #[cfg(unix)]
    let address = {
        fs::create_dir_all(".temp")?;
        format!(".temp/{unique}").to_fs_name::<interprocess::local_socket::GenericFilePath>()?
    };
    let listener = ListenerOptions::new()
        .name(address.borrow())
        .create_tokio()?;
    let requests = Requests::default();
    let state = requests.clone();
    let (tx, mut rx) = mpsc::unbounded_channel();
    timeout(IO_WAIT, async {
        let bridge = tokio::spawn(async move {
            handle(listener.accept().await?, state, |event| {
                tx.send(event).unwrap();
                Ok(())
            })
            .await
        });
        let client = tokio::spawn(async move {
            request_browser(
                address,
                "browser_save_sources",
                &json!({"urls":["https://example.org/"]}),
            )
            .await
        });
        let proposal = rx.recv().await.unwrap();
        assert_eq!(proposal["type"], "save_sources");
        client.abort();
        assert_eq!(
            rx.recv().await.unwrap(),
            json!({"type":"cancel","id":proposal["id"]})
        );
        bridge.await??;
        assert!(requests.lock().unwrap().is_empty());
        Ok::<_, io::Error>(())
    })
    .await?
}
