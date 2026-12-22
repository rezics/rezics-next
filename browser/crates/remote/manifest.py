"""Install the remote host manifest beside the packaged browser."""

import argparse
import json
from pathlib import Path

HOST = "org.rezics.browser.remote"
ORIGIN = "chrome-extension://ahdcelmknnjdmlmajacngngdgonjggde/"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--binary", type=Path, required=True)
    parser.add_argument("--directory", type=Path, required=True)
    args = parser.parse_args()
    if not args.binary.is_file():
        parser.error("Build the remote host first.")
    manifest = {
        "name": HOST,
        "description": "REZICS Browser remote connections",
        "path": str(args.binary.resolve()),
        "type": "stdio",
        "allowed_origins": [ORIGIN],
    }
    args.directory.mkdir(parents=True, exist_ok=True)
    (args.directory / f"{HOST}.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    main()
