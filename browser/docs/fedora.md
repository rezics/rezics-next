# Fedora preview

Use a dedicated Fedora builder and disposable profiles. This workflow prepares a local
installation and update rehearsal. It does not enable a public channel or change the
[Chromium pin](updates.md). Keep personal profiles and production credentials off the builder.

## Package a trusted build

Build the [Linux archive](../README.md) in a clean checkout on the target architecture.
Use Fedora's Python with tar extraction filters, RPM build tools and desktop-file-utils.
The recipe supports the Fedora lib64 layout on x86_64 and aarch64. Qualify each
architecture independently.

```sh
python3 browser/tools/linux_rpm.py "$RECEIPT" --release 1
```

Use the archive's `build.json` for `RECEIPT`. The RPM summary identifies the Browser
release from `version`. For package ordering, RPM `Version` remains the Chromium tag.
Increment `Release` on **every** product or packaging change within that tag.
The tool checks the archive and notice digests, confines extraction to ordinary files,
checks the launcher and compares every packaged file digest with its staged source.
It writes one unsigned RPM under `$REZICS_BROWSER_WORK/packages` and refuses replacement.
Inspect the package identity, dependencies, contents, scripts and digest on a trusted host.

```sh
rpm -qip "$RPM"
rpm -qp --requires "$RPM"
rpm -qpl "$RPM"
rpm -qp --scripts "$RPM"
sha256sum "$RPM"
```

The browser needs an unprivileged user namespace sandbox. The package has no setuid helper,
registration script or default-browser override. The system launcher shares the product's
desktop ID with the per-user development launcher. Remove a registered per-user launcher
before evaluating desktop integration. Install optional [remote clients](remote.md) separately.

## Sign a local snapshot

Keep signing separate from build and GitHub automation. On the isolated signer, use GnuPG,
[RPM 6 signing tools](https://rpm.org/docs/6.1.x/man/rpmsign.1) and
[createrepo_c](https://manpages.debian.org/unstable/createrepo-c/createrepo_c.8.en.html).
Select a disposable test certificate by full primary fingerprint. Supply the independently
reviewed unsigned digest. Keep the private key in the signer's agent or protected key store.

```sh
python3 browser/tools/rpm_repository.py "$RPM" --sha256 "$REVIEWED_SHA256" \
  --fingerprint "$FINGERPRINT" --directory "$NEW_SNAPSHOT"
```

Each new directory holds one architecture and release. The tool signs a copy of the RPM,
verifies it in a temporary RPM keyring, then generates and signs the metadata. Only a
verified snapshot moves into place. Keep the public certificate separate. Provision it
on the qualification host as an armored public key through a trusted channel and check
its fingerprint independently. Never place the private key on that host.

## Rehearse an update

Use a Fedora 45 builder with the package dependencies already installed, no installed
preview, [DNF5](https://dnf5.readthedocs.io/en/latest/dnf5.conf.5.html), bubblewrap
with writable overlay support, Node.js and the Vault workspace dependencies.
Run without elevated privileges. Use only snapshots and an armored public key from
trusted sources. The installed browser runs as your user.

```sh
python3 browser/tools/fedora_upgrade.py --upgrade-from "$PREVIOUS_SNAPSHOT" \
  "$NEW_SNAPSHOT" --key "$TRUSTED_PUBLIC_KEY"
```

The tool snapshots the installed RPM database. DNF runs without network access in
a disposable mount namespace with a writable overlay, both signature checks and
only the preview repository enabled. The browser runs separately from the installed
files with its sandbox on. The [profile check](updates.md) closes the baseline
before the upgrade and also checks both built-in credits pages. RPM verifies each
installation. The installed [MCP check](../tools/agent_profiles.mjs) starts two
additional offline profiles with a shared temporary runtime directory. It checks
exclusive connection, concurrent requests, cancellation, explicit link approval,
disconnection with a pending call and transfer of control to the second profile.
It rejects delivery by any server started before connection or on the previous
profile. No test page can access the network.

Removal must preserve every profile file and remove the installed
program, native hosts, notices, launcher and icon. The tool discards the entire
temporary directory afterward. A desktop session and clean-machine dependency
resolution require separate checks.

Also exercise two failed transactions in isolation. Modify a copy of the signed
metadata, then try an unsigned RPM under valid signed metadata. Each transaction
must fail and leave the previous version installed.

## Report a confirmed regression

Add `--report` to the rehearsal on a trusted qualification host with the
[GitHub CLI configured for native reports](updates.md#dedicated-builders).
The tool reads the product identities from both verified installations.
Only the architecture, Chromium and product revisions, RPM release numbers
and typed outcome go to the workflow. Baseline failures, signature errors,
missing dependencies and inconclusive transactions stop locally.

Failures in Workspace, Account, Vault, credits, agent isolation or removal update an issue
for this architecture, baseline and target Chromium version. A successful
Fedora rehearsal of the same or a newer package release closes it. A
desktop archive check cannot clear a Fedora failure. Keep signing material
off this host and use a separate release number for every rebuild.

## Release requirements

Public distribution still needs a release decision, dependency license and corresponding
source review, a protected signing service, key rotation and revocation procedures, and
a monitored repository with freshness and rollback controls. The recipe's license field
identifies the product and Chromium licenses. It is not a complete dependency inventory.
