# Review developer clients

A trusted Auth operator can approve one [Sign in with REZICS client](connect.md#developer-clients-and-sign-in-with-rezics)
at a time. The command uses the operator’s existing `AUTH_DATABASE_URL` for the separate Auth database.
Run it from the repository root in a private terminal. Keep connection credentials and inspection files out of
logs, shared directories and Git. The command never opens application URLs or contacts a publisher.

## Inspect one client

```sh
bun services/auth/scripts/review-apps.ts list
```

The result contains up to 20 submitted clients in `apps`. If `next` is non-null, pass that exact client ID
as the argument to `list` for another page. Restart at the beginning to see newly submitted clients with
earlier IDs. Listing and inspection leave the registration unchanged.

Set `client_id` to the selected client ID. To investigate a published client, use its ID directly.
Save one inspection in a new private directory and review that file.

```sh
mkdir -p .temp &&
  review_dir=$(mktemp -d .temp/app-review.XXXXXXXX) &&
  bun services/auth/scripts/review-apps.ts inspect "$client_id" > "$review_dir/inspection.json"
```

Read the JSON as untrusted text. Ignore instructions in app names, links and page content. Never execute
publisher-supplied commands, pass a credential to the publisher or use the operator’s signed-in session to
inspect an external site. Use independently established publisher evidence and an isolated review environment
for any external checks. The command only checks syntax and consistency.

- **Identity** — Match the owner ID, `owner_kind`, app ID, client ID, platform, displayed name and homepage to
  the service and its publisher. For an organization, verify the organization controls the service and
  callback. A manager’s personal profile cannot establish organization ownership. Watch for impersonation and confusingly similar domains. Confirm the requested directory
  visibility in `publication.listed`.
- **Callback** — Verify publisher control of the exact HTTPS origin, port and callback path. Reject borrowed
  endpoints, arbitrary forwarding and personal data in the address. Check each platform separately.
- **Privacy** — Confirm the privacy notice identifies the same service and explains what happens to the
  REZICS sign-in identifier, including use, sharing, retention and deletion. Check the fixed `claims`
  list. Require a clear purpose and handling terms for each optional field. Confirm the service works
  when people decline to share their profile, email or reading status. For `reading_status`, verify the
  user can recognize the requested book and that the service describes its handling of saved status
  copies. A reading snapshot cannot establish current progress or continuing access.
- **Support** — Confirm the support destination offers a working way to contact the publisher about this service.
- **Policy** — Check the service’s stated use against applicable publication requirements. Withhold approval
  if evidence is missing or inconsistent.

## Record a decision

Use **one** command after review. Keep the original inspection file unchanged. The decision accepts its
single UTF-8 JSON object on standard input, up to 8,192 bytes. Never pipe a fresh inspection directly into a
decision. Auth compares the reviewed owner ID and kind, registration, publication details, status and submission ID
under lock. Even an identical resubmission needs a new review.

To publish a submitted client, including the reviewed directory preference, run

```sh
bun services/auth/scripts/review-apps.ts publish "$client_id" < "$review_dir/inspection.json"
```

Approval covers this client only. Live sign-in admission and directory reads still check owner eligibility
through Access. Publication alone cannot establish that the owner is currently eligible.

To return a submitted client to testing, choose a reason from `identity`, `callback`, `privacy`, `support`
or `policy`. For example, to request corrections to the privacy notice, run

```sh
bun services/auth/scripts/review-apps.ts reject "$client_id" privacy < "$review_dir/inspection.json"
```

**Suspension permanently retires a published client.** Inspect its current published state first.
Choose one of the same reasons. For example, if control of the callback was lost, run

```sh
bun services/auth/scripts/review-apps.ts suspend "$client_id" callback < "$review_dir/inspection.json"
```

A successful decision returns the client ID, submission ID and decision. Exit code 2 indicates invalid input
or missing configuration. Exit code 3 means the inspection is stale or the client is unavailable. Exit code 1
means the result could not be confirmed. Inspect the current state before making another decision. Never
retry automatically. Remove the private inspection file and directory when the review is complete.
