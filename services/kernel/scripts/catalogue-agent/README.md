# Catalogue citation review

A trusted operator and a different editor can review a short list of Global Subject properties.
The agent flags visible, non-deprecated value statements with zero visible references.
A flag asks someone to check for a citation. It establishes neither an error nor the absence of
a source elsewhere. The job handles the embedded public preview only. It skips document values,
unknown values and no-value statements. An empty page can have a continuation.

The operator host uses no model or paid inference. It has no listener and belongs outside Website,
the Account image and everyday agent tools. It changes no grants, moderation decisions or catalogue data.
Only Auth sign-in, token issuance and sign-out use the human session.

## Install only for an approved pair

1. Verify the current Platform primary used by [Account](../../../auth/production.md#optional-catalogue-review).
   Record the [installation and current writer generation](../../src/access/catalogue-review-installation.sql)
   from the trusted release environment. Use these same two UUIDs at Account and the private host. A
   Main, Auth or Vault store, standby or different installation cannot supply this proof.
2. Have a Platform governor grant both distinct human accounts the direct Global
   `semantic.context.moderator` role and direct `gate:platform_agent` through native
   [grant commands](../../src/access/grant-commands.ts) on Platform. The role resolves to
   `context:accept`. Assign it only to actual editors. Main grants, inherited groups,
   `gate:any`, governance and ordinary Website sign-in do not qualify.
3. Install this checkout and its pinned dependencies on a private operator host with its own
   read-only Platform login. Use a verified TLS PostgreSQL URL with only `sslmode=verify-full` as
   a query parameter in `CATALOGUE_REVIEW_DATABASE_URL`. Set the login's
   `default_transaction_read_only` to `on`. Restrict reads to the installation and writer
   tables, account, partition and direct grant lookups in [the reader](authority.ts) and
   native bearer authentication. Do not issue this login to Main, end users or a model.
4. Install a dedicated random 32-byte base64url key without padding in
   `CATALOGUE_REVIEW_KEY`. Never reuse a session or API key. Configure `CATALOGUE_REVIEW_HOST`
   as private JSON with exactly the fields below. Use the same manifest for both halves of
   the review. Select 1–32 unique ordered pairs. All IDs except the property are canonical UUIDs.

```json
{
  "client": "rezics-catalogue-review",
  "installation": "<Platform installation>",
  "generation": "<current writer generation>",
  "operator": "<operator account>",
  "editor": "<independent editor account>",
  "targets": [{ "subject": "<public Subject>", "property": "schema:author" }]
}
```

Keep configuration, process environment, key, login input and packet transport under the private
host's control. Give each person a restricted invocation for their stage. Never grant an interactive
shell or process inspection on the host through this workflow. Reject automated or unapproved jobs.

## One decision at a time

Run `bun services/kernel/scripts/catalogue-agent/cli.ts <operation>` from the checkout through
the host. Pass one JSON object of up to 16 KiB on a private pipe. Each operation takes the
designated person's `password` and optional current six-digit TOTP `code`. Never pass either on
the command line, in a prompt, in logs or with the other person's packet. The host selects the
account and client, signs in at `https://auth.rezics.com` and attempts sign-out even on failure.
Revoke the session in Account if sign-out is unconfirmed.

| Operation | Human | Additional input | Output |
| --- | --- | --- | --- |
| `prepare` | Operator | Omit `resume` for the first page. For another page use the previous decision's `resume` string. | An `awaiting_editor` packet with `evidence`, sealed `ticket` and expiry in Unix milliseconds. |
| `follow-up` | Editor | Supply the entire unchanged packet under `packet` after checking it. | A reviewed list for manual follow-up and a continuation. |
| `dismiss` | Editor | Supply the entire unchanged packet under `packet` after checking it. | A dismissed page and a continuation. |

Inspect the Subject at the specified Global context, property, revision, release and statement IDs.
Give an assisting agent only the `evidence` object. Ask it to identify statements needing a citation
check by ID. Never infer a source from an empty list. The editor decides on the entire page.
Use ordinary editorial review for any subsequent correction and recheck the public source first.

Each invocation reads one guest `subject.get` at `https://api.rezics.com`, capped at 1 MiB and
eight seconds. No Auth credential or viewer session accompanies that request. Each page examines
at most eight statements. The editor re-reads the selected preview, including changes beyond the
current offset. Context, revisions, release, grants, human state and account epoch must still be
current. Raw values, URLs, documents, account IDs and credentials stay out of the packet.

A null `resume` ends the selection. Keep packets private. Tickets and continuations expire after
15 minutes and are replayable for read-only retries. They provide no permission or durable record of
acceptance. Restart after a stale preview, changed deployment, expiry or account change. A denied,
unavailable or oversized read yields no findings and never advances the selection. Deleting packets
ends local retention. To withdraw access, revoke the direct gate, stop the operator host, rotate its
key and retire its login. Disable the old client and drain its sessions when changing deployments.
After a restore verify the new generation independently before enabling a new client.
