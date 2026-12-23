use rezics_vault_core::Vault;
use serde_json::{Value, json};

fn call(vault: &mut Vault, request: Value) -> Value {
    serde_json::from_str(&vault.execute(request.to_string()).unwrap()).unwrap()
}

#[test]
fn granting_one_revision_neither_opens_another_nor_exposes_the_unlocked_session() {
    let mut owner = Vault::default();
    let mut reader = Vault::default();
    let mut a = call(
        &mut owner,
        json!({"action":"create","protectionId":"first","id":"a","password":"fixture owner"}),
    );
    a["profile"]["signingKey"] = call(&mut owner, json!({"action":"signingKey"}));
    let b = call(
        &mut reader,
        json!({"action":"create","protectionId":"first","id":"b","password":"fixture reader"}),
    );
    let summaries = call(
        &mut owner,
        json!({"action":"localIndex","read":false,"rows":[["vault-a/1","title"],["vault-a/2","other"]]}),
    );
    let read = |slot: &str| json!({"action":"localIndex","read":true,"rows":[[slot,summaries[0]]]});
    assert_eq!(call(&mut owner, read("vault-a/1")), json!(["title"]));
    assert!(owner.execute(read("vault-a/2").to_string()).is_err());
    assert!(reader.execute(read("vault-a/1").to_string()).is_err());
    let seal = |context: &str| json!({"action":"seal","context":context,"plaintext":"fixture","recipients":[a["profile"]]});
    let old = call(&mut owner, seal("older"));
    let current = call(&mut owner, seal("current"));
    let granted = call(
        &mut owner,
        json!({"action":"rebox","context":"current","envelope":current["keys"][0]["box"],"recipient":b["profile"]}),
    );
    let open = |context: &str, record: &Value| json!({"action":"open","context":context,"ciphertext":record["ciphertext"],"envelope":granted});
    assert_eq!(call(&mut reader, open("current", &current)), "fixture");
    assert!(reader.execute(open("older", &old).to_string()).is_err());
    assert!(reader.execute(open("current", &old).to_string()).is_err());
    call(&mut reader, json!({"action":"lock"}));
    assert!(
        reader
            .execute(open("current", &current).to_string())
            .is_err()
    );
    let archive = call(
        &mut owner,
        json!({"action":"authenticateArchive","digest":"original"}),
    );
    call(&mut owner, json!({"action":"lock"}));
    call(
        &mut owner,
        json!({"action":"unlock","profile":a["profile"],"password":a["recoveryCode"],"recovery":true}),
    );
    call(
        &mut owner,
        json!({"action":"verifyArchive","digest":"original","mac":archive}),
    );
    assert!(
        owner
            .execute(json!({"action":"verifyArchive","digest":"changed","mac":archive}).to_string())
            .is_err()
    );
    assert!(owner.execute(seal("after failure").to_string()).is_err());
}
