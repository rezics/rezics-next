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

Use the archive's build.json for `RECEIPT`. The RPM version is the Chromium tag.
Increment the release on **every** product or packaging change within that tag.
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

Use [DNF5](https://dnf5.readthedocs.io/en/latest/dnf5.conf.5.html) with
`pkg_gpgcheck=1`, `repo_gpgcheck=1`, `skip_if_unavailable=0` and
`includepkgs=rezics-browser-preview`. Test a modified metadata file and an unsigned
RPM under valid signed metadata. Each transaction must fail and leave the previous
version installed. Close the browser before upgrading. Check that removal preserves
the profile and removes the launcher and both native hosts.

Public distribution still needs a release decision, dependency license and corresponding
source review, a protected signing service, key rotation and revocation procedures, and
a monitored repository with freshness and rollback controls. The recipe's license field
identifies the product and Chromium licenses. It is not a complete dependency inventory.
