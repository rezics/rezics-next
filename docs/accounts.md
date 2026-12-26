# Accounts, authentication and access

Start with [REZICS Account](products/platform/accounts.md) for the steps a person takes.
Use these pages for the rules behind each decision. [Auth](../services/auth/README.md)
establishes who signed in. [Access](../services/kernel/src/access/README.md) checks the
account’s current standing and authority in Kernel. They share one immutable account ID.

## Follow a request

A reader signs in to an app and chooses to share a book’s reading status. The
[sign-in policy](accounts/sign-in.md) determines which proofs the reader needs.
[App consent](accounts/clients.md#sign-in-with-rezics) binds the exact book and reviewed
status to that client. The app can read that snapshot for up to five minutes after approval.
A later Library change stays private. A request to edit the book would need its own
[resource permission](accounts/access.md#effective-permission).

## Find the rule

| What changes for the person? | Owner rules |
| --- | --- |
| Create an account, add a passkey or recover after losing a phone | [Registration, protection levels and recovery](accounts/sign-in.md) |
| Review a session, revoke access or close an account | [Sessions, suspension and deletion](accounts/sessions.md) |
| Choose a handle, edit a profile or verify a catalogue identity | [Identity and public disclosure](accounts/identity.md) |
| Manage several accounts or transfer an automated actor | [Account directory and operators](accounts/management.md) |
| Change an organization role, leave a Realm or remove a follow | [Membership, ownership and follows](accounts/memberships.md) |
| Register an app, approve Launcher or withdraw consent | [Clients and sharing](accounts/clients.md) |
| Publish on behalf of an account, grant an action or open a product | [Permissions, gates and limits](accounts/access.md) |
| Change notifications, reset preferences or download data | [Personal settings and exports](accounts/preferences.md) |

## Check the implementation

[Account pages](../apps/auth/README.md) own the browser flows. Native Auth and Access own their
protocols, storage and cost bounds. [Deletion](deletion.md#account-erasure) owns erasure across
services. A policy here can precede the corresponding implementation.

[Area outcomes](areas/accounts.md) · [Capability acceptance and evidence](areas/accounts.capabilities.md) ·
[Design research](research/design-status-accounts.md) · [Engineering reference](reference.md)
