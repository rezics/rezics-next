# Auth pages

The Account site handles sign-in, account protection, connected apps and account
management. [Account rules](../../docs/capabilities/accounts/README.md) define what a person can do.
[Native Auth](../../services/auth/README.md) establishes the session and handles commands.
[Kernel Access](../../services/kernel/src/access/README.md) owns account state and permissions.

## Follow the person’s task

| Task | Page contract | Service boundary |
| --- | --- | --- |
| See who is signed in, review activity, export data or open platform administration | [Account home](home.md) | [Current identity and downloads](../../services/auth/private-reads.md) |
| Sign in, switch accounts, approve a device or confirm a sensitive action | [Sign-in and step-up](sign-in.md) | [Session and credential freshness](../../services/auth/sign-in.md) |
| Create an account or regain access | [Registration and recovery](registration.md) | [Registration](../../services/auth/workflows.md#register-a-passwordless-account) and [recovery proofs](../../services/auth/recovery.md) |
| Replace a password, manage passkeys, review a device or end a session | [Security](security.md) | [Credential operations](../../services/auth/effects.md) |
| Find an app, review a permission or stop sharing | [Application access](consent.md) | [Effective consent](../../services/auth/consent.md) |
| Register or submit a client | [Developer console](developers.md) | [Sign in with REZICS](../../services/auth/connect.md) |
| Create an organization, manage members or rename an account | [Organizations and rename](organizations.md) | [Management reads and commands](../../services/auth/management.md) |
| Select an operator, transfer an actor, open a session or add a key | [Automated accounts](automation.md) | [Native operator checks](../../services/auth/automation.md) |
| Delete a personal account or an organization | [Deletion review](deletion.md) | [Deletion and custody](../../services/auth/erasure.md) |

## Change a page safely

Use [the mounted page rules](page-lifetime.md) for navigation, departure and return. A tab can come
back under a different identity. Retire private content and late callbacks together. Keep the first
unresolved outcome separate from fresh advice. A current read can explain what is true now, but only
the original command’s acknowledged result settles what happened to that send.

Start in [routes](src/routes/) and identify the corresponding read or submit handler above.
Follow [private receiving](page-lifetime.md#private-review-reads) through the response body and check the
[request counts](work-bounds.md) for each deliberate action. Keep retry of a read separate from
approval and execution.

## Run or inspect the site

[Local setup](development.md) covers the issuer, locale selection and deployment bindings.
Use [Account Web Storybook](development.md#account-web-storybook) for page states and
[security headers](development.md#security-headers) for the production response policy.
