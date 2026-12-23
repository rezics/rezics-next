use super::*;
use tokio::sync::mpsc;

fn test_address() -> io::Result<Name<'static>> {
    let unique = format!("rezics-test-{}", Uuid::new_v4());
    #[cfg(windows)]
    let address = unique.to_ns_name::<interprocess::local_socket::GenericNamespaced>()?;
    #[cfg(unix)]
    let address = {
        fs::create_dir_all(".temp")?;
        format!(".temp/{unique}").to_fs_name::<interprocess::local_socket::GenericFilePath>()?
    };
    Ok(address)
}

// A replacement profile must not even receive the old client's tool arguments.
#[tokio::test]
async fn changed_connection_gets_no_request_bytes() -> io::Result<()> {
    let address = test_address()?;
    let listener = ListenerOptions::new()
        .name(address.borrow())
        .create_tokio()?;
    let previous = Uuid::new_v4();
    let current = Uuid::new_v4();
    timeout(IO_WAIT, async {
        let server = tokio::spawn(async move {
            let mut socket = listener.accept().await?;
            socket.write_all(current.as_bytes()).await?;
            let mut received = Vec::new();
            socket.read_to_end(&mut received).await?;
            Ok::<_, io::Error>(received)
        });
        let reply = request_browser(
            address,
            previous,
            "browser_read",
            &json!({"url":"https://example.org/private"}),
        )
        .await?;
        assert_eq!(reply["error"], RECONNECT);
        assert!(server.await??.is_empty());
        Ok::<_, io::Error>(())
    })
    .await?
}

// The synchronous timeout setters returned Unsupported on Windows. Exercise
// real sockets including cancellation without touching a running profile.
#[tokio::test]
async fn disconnect_withdraws_the_pending_request() -> io::Result<()> {
    let address = test_address()?;
    let connection = Uuid::new_v4();
    let listener = ListenerOptions::new()
        .name(address.borrow())
        .create_tokio()?;
    let requests = Requests::default();
    let state = requests.clone();
    let (tx, mut rx) = mpsc::unbounded_channel();
    timeout(IO_WAIT, async {
        let bridge = tokio::spawn(async move {
            handle(listener.accept().await?, connection, state, |event| {
                tx.send(event).unwrap();
                Ok(())
            })
            .await
        });
        let client = tokio::spawn(async move {
            request_browser(
                address,
                connection,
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
