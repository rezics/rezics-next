# Clients, consent and sharing

[Account rules](README.md) · [Developer guide](../../products/platform/developers.md) ·
[Connected apps and security](../../../apps/auth/security.md#security)

An account identifies the actor. A client identifies the application making a request. The website
and importer use first-party standing consent within their registered ceilings. Each REZICS Library session
requires approval. Third-party clients require explicit, revocable consent. Every resource still needs
its own [permission](access.md#effective-permission).

## Sign in with REZICS

A person can sign in to an independent service without using any other REZICS product. Show the
account, app, callback, test status and existing access before approval. Changing the account requires
another review. Approval gives the service a pairwise subject shared across clients of that app.
Sign-in alone discloses no native account ID, membership, Library data or authority to speak as the
person.

### Optional data

Each client can declare optional requests at registration. **Profile** shares the current display name
and public handle where present. **Email** shares the sign-in address and whether it is verified. Either
can identify the person across services. Each starts unchecked on every request. Show the exact values,
including unverified status, before asking. Anyone can continue with sign-in alone.

**Reading status** shares a snapshot for one specified Book or edition. The reader can verify their
identity to preview the saved state, check the title and decide whether to share. Only the Subject ID,
type and reviewed state are sent. The title, notes, progress, history and later edits stay private. An
unavailable, missing or different item cannot be substituted. A changed preview requires a new decision.
Reading status never grants permission to browse or edit the Library.

An approval involving optional requests replaces the previous selection for that client. A sign-in
requesting nothing extra leaves earlier approvals unchanged. Declining changes nothing. A service can
read the approved snapshot and unchanged identity fields for up to five minutes from approval. At
[Manage sharing](../../../apps/auth/consent.md#manage-sharing), stop any category without signing out.
Stopping access cannot recall a service’s saved copies. Removing the connection in Security also invalidates
its outstanding code and UserInfo capability. Connect never gives apps a Kernel bearer or changes the
authentication floor. [Protocol and review](../../../services/auth/connect.md#developer-clients-and-sign-in-with-rezics)

Public identity, personal data access, Realm recommendations, installation with resource permissions and autonomous operation
are independent decisions. The developer client does not create an automated account. Future data products
must admit explicit actions, exact resources, duration and revocation before their permissions appear in
a review. No automatic conversion of a sign-in into a data grant is permitted. A reader can also choose
to [export one book’s status](../../../apps/web/src/library/records.md#export-one-books-reading-status) without
an app connection. A file alone cannot establish which REZICS account supplied it.

### Review connected apps

From the [Account home](../../../apps/auth/home.md#account-home) open Security to inspect credentials,
sessions, devices and connected applications. [Recent security activity](../../../apps/auth/home.md#recent-security-activity)
shows up to 20 recent successful events without collecting additional device identifiers. Home signals
new activity until the person marks that exact history reviewed. Review never authorizes the underlying
actions or changes access. [Exports](preferences.md#download-personal-data) separate Account
sign-in and app records from Web profile, privacy and Library data.

## Register and publish an app

An **app** is a developer product with a stable ID and one or more registered **clients**. Each client
identifies one platform and exact callback. Choose the publisher when registering the first client.
A personal app belongs to the signed-in human. An organization app stays with the organization when
owners change. A client keeps its publisher throughout its lifetime.

For a team, open the organization from **Manage accounts** and choose **Manage organization apps**.
Each current owner needs a recent personal sign-in and `account:manage` on the organization to register,
submit, unlist or retire clients. Review the latest list after another owner or the reviewer changes it.
Personal downloads exclude team registrations. The directory and sign-in review show the publishing
organization’s live public handle and profile link without identifying its managers.

Before publication, only the personal owner or current members of the publishing organization can test
the client. Leaving the organization ends test access, including outstanding exchanges and UserInfo.
Former members can still disconnect. Publishing one HTTPS client opens only that client.
The shared name is a publisher label. A name, a catalogue entry or a link to a Subject never
establishes control of a publisher or a callback. Owners must register public service endpoints and
labels only. No third-party contact or personal data belongs in either field.

For publication, supply a public homepage, privacy policy and support page on the exact HTTPS callback
origin. [Operator review](../../../services/auth/review-apps.md) checks control and the complete submission. A
rejected client returns to testing with a reason. Only a fresh submission can then be approved. Published
clients show the reviewed links during sign-in. Suspension permanently retires that client.

### Directory and Realm shortcuts

The public [app directory](../../../apps/auth/consent.md#app-directory) is opt-in for each published client.
Opening a service homepage grants no permissions. Unlisting one client leaves sign-in and existing connections
intact. The app remains visible if another eligible client is still listed.

A [Realm manager](../../../apps/web/src/community/realm-management/README.md) can select up to four listed
apps for readers. Open **Settings** to add, reorder or remove them. Home and About resolve the current
public listings. A reader opens the [app detail](../../../apps/auth/consent.md#app-directory) to check the
publisher, destination and policies before visiting. Withdrawing the last eligible listing hides the
shortcut on the next read. The manager can remove its ID even while it is unavailable.

This selection grants no member, publishing or automation rights. It sends no Realm membership,
reading history or account identity to the app. Removing a shortcut leaves individual connections
unchanged. Each person controls their own sign-in and sharing.

## Personal agent connections

[Connect a trusted personal host](../../../examples/agents/personal.md) from your terminal. Enter the
code in Auth and verify the signed-in account, **REZICS Personal Agent**, the host-supplied name and
each requested permission. Approve one request within five minutes, eight hours, one day or up to 90 days
with a 30-day idle limit. A tool that reads several pages uses several requests. Reviewing the live
operation catalogue does not spend the one-request approval.

Auth registers `rezics-personal-agent` separately from Library. Each connection is a proof-bound
session for the approving human. It confers no standing account-wide consent or access to hosted
inference. Developer Connect continues to share only the approved claims. Product gates and the
person’s current authority still apply.

Use **Security → Devices and sessions** to inspect, narrow or end access. Compare the reference with
`rezics-agent status` to distinguish hosts with the same label. Earlier broader tokens stop working
after a reduction. Revocation stops renewal and new requests immediately, including from a lost host.
Requests already admitted may finish. Other hosts stay connected.
See the [issuer contract](../../../services/auth/device-authorization.md#personal-agents).

## Library device authorization

REZICS Library and its headless CLI share the public first-party client `rezics-library`. A trusted operator
registers the [Library device permissions](../../../packages/auth-contract/src/device.ts) and separately grants the human account
`gate:device_authorization` directly on Global. The gate starts closed. Auth checks the gate at review, approval,
redemption, renewal and API use. Normal API scopes, feature gates, grants and resource visibility still apply.

Sign in to Auth in a browser, enter the ten-minute code shown on the initiating device and check the selected
account, registered application, device label if supplied, duration and exact permissions. Only approve a request
you started. The label helps identify the request and can repeat across devices. Auth binds the review to this
human browser session. Switching accounts or sessions requires another review. Automated and operator-opened
sessions cannot approve. The verification URL contains no code.

Each approval binds a new [DPoP key](https://www.rfc-editor.org/rfc/rfc9449.html) before Auth issues the code.
Library proves possession for every poll, renewal, revocation and API call. An access or refresh token alone
cannot authorize a request. Remembering a device protects its private signing key alongside the refresh token.

- The Library CLI requests only `library_entry:list` and `progress_session:list`. It holds its credential in memory for the
  command and cannot renew. Its session lasts at most five minutes.
- [Personal and team resources](../launcher/rezics-shelf.md#connect-a-device) have separate read and
  edit permissions on a named device. A shelf approval alone cannot open private projects.
  Looking up team memberships requires a separate `account:read` approval. You can enter a team ID
  directly with just the appropriate resource permissions.
- [Settings sync](../../../apps/library/host.md#native-preference-sync) with `--device` uses a named approval
  for that command and requests revocation on exit. Remove the session in Security if the process is interrupted.
- A named approval creates a separate renewable session, even for the same account, installation or label. The
  application can renew for up to 90 days. After 30 days without renewal the person approves again. The session
  retains the original authentication time, methods and account epoch. Every access token lasts at most five minutes.
- Security lists sessions with the application and expiry. Each named session shows its label and approved
  permissions. Removing a permission invalidates broader access tokens and limits the next renewal. Adding permissions
  requires fresh approval. Sign out to remove the entire grant. Signing out the approving browser cancels pending
  approvals and leaves already established sessions independent.

A device sign-out or detected refresh reuse prevents new API admissions and renewal for that session. Other
devices and the browser stay signed in. Account-wide security actions and Sign out other sessions still have
their ordinary, wider effect. A device label or local installation identifier never identifies an account or
authorizes an API request. See the [issuer protocol](../../../services/auth/device-authorization.md#device-authorization).

## Importer and account-wide consent

The platform-owned importer authenticates as its automated actor through the ordinary key/token endpoint.
Its adopted authorities are `subject:create`, `subject:batch_write`, `source_fence:read` and
`media:import_from_url` on Global. The [current credential configuration][importer-credentials] additionally
requests `statement:propose` and `media:read_reservation`, plus `source_statistic:write` for VNDB. Those scope
differences remain explicit gaps. Website-only `media:complete` is not importer authority. Ordinary Imports
requests can only propose changes. Local review acceptance and adoption each require a separate native
command bound to the exact intent.

### Reducing API authority

Issuance requires a registered ready client and readable current consent. For every account-wide
reduction of API consent or API client rights, first prevent issuance, fence each live credential owner
in Access and advance its floor. Only then apply the Auth write. Deleted owners need no new barrier.
Only an approved operator opening for the exact client and scopes can widen an automated account’s
consent. Consent endpoints and an operator-opened session may reduce it. Barrier completion clears
only its own fence. Refuse fresh sign-in while fenced. [Auth HTTP][auth-http] owns pending ceilings,
revisions, barriers and reviewed writes.

**Allow** binds the reviewed account and request to the union of existing grants and requested
registered scopes. It cannot remove grants added for the same account since review. A stale union
requires a new explicit review without automatic retry. A nonempty Security reduction also binds
reviewed intent or refuses a stale review. Explicit remove-all retains its meaning. Operated principals
and pending reductions keep their restrictions. Browser leases fence only browser work. Native
preparation and command admission remain authoritative.

[Sign-in and app acceptance](../../areas/accounts.capabilities.md#account-centre-and-developer-connections) ·
[Library device acceptance](../../areas/accounts.capabilities.md#library-device-authorization) ·
[Grant and scope evaluation](access.md#effective-permission)

[importer-credentials]: ../../../services/importer/src/api/credentials.ts
[auth-http]: ../../../services/auth/protocol.md#public-http-contract
