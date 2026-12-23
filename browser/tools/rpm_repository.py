"""Sign one reviewed Fedora preview and its local DNF repository snapshot."""

import argparse
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

from artifacts import digest
from linux_rpm import FILENAME


def run(*args):
    subprocess.run(args, check=True)


def snapshot(package, sha256, fingerprint, destination):
    if os.geteuid() == 0 or not re.fullmatch(r"[0-9a-fA-F]{40}|[0-9a-fA-F]{64}", fingerprint):
        raise ValueError("Use a full OpenPGP fingerprint as an unprivileged user")
    if package.is_symlink() or not package.is_file() or not FILENAME.fullmatch(package.name):
        raise ValueError("Select a native REZICS Browser preview RPM")
    if os.path.lexists(destination):
        raise FileExistsError(destination)
    with tempfile.TemporaryDirectory(dir=destination.absolute().parent) as directory:
        private = Path(directory)
        repo = private / "repository"
        repo.mkdir()
        rpm = repo / package.name
        shutil.copyfile(package, rpm)
        if digest(rpm) != sha256:
            raise ValueError("RPM differs from the reviewed SHA-256")
        identity = subprocess.check_output(["rpm", "-qp", "--queryformat",
                                            "%{NAME}-%{VERSION}-%{RELEASE}.%{ARCH}.rpm", rpm], text=True)
        if identity != rpm.name:
            raise ValueError("Package identity differs from filename")

        # Trust only the selected certificate, independently of the host RPM database.
        key = private / "signer.gpg"
        public = private / "signer.asc"
        run("gpg", "--batch", "--output", key, "--export", fingerprint)
        run("gpg", "--batch", "--armor", "--output", public, "--export", fingerprint)
        db = private / "keys"
        db.mkdir()
        keys = ["rpmkeys", "--define", "_keyring rpmdb", "--dbpath", db]
        run(*keys, "--import", public)
        run("rpmsign", "--define", "_openpgp_sign gpg", "--define",
            f"_openpgp_sign_id {fingerprint}", "--resign", rpm)
        run(*keys, "--define", "_pkgverify_level all", "--checksig", rpm)

        run("createrepo_c", "--checksum", "sha256", "--unique-md-filenames", repo)
        index = repo / "repodata/repomd.xml"
        run("gpg", "--batch", "--local-user", fingerprint, "--armor", "--detach-sign", index)
        run("gpgv", "--keyring", key, index.with_suffix(".xml.asc"), index)
        repo.rename(destination)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path)
    parser.add_argument("--sha256", required=True, help="Previously reviewed unsigned RPM digest")
    parser.add_argument("--fingerprint", required=True, help="Full GnuPG primary key fingerprint")
    parser.add_argument("--directory", required=True, type=Path, help="New local snapshot directory")
    args = parser.parse_args()
    snapshot(args.package, args.sha256, args.fingerprint, args.directory)
