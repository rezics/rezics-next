"""Write the browser's private native messaging registration for the agent."""

import argparse
from pathlib import Path
import json

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("--directory", required=True, type=Path)
p.add_argument("--binary", required=True, type=Path)
args = p.parse_args()
host = "org.rezics.browser.agent"
args.directory.mkdir(exist_ok=True, parents=True)
(args.directory / f"{host}.json").write_text(json.dumps({
    "name": host,
    "description": "REZICS Browser local agent",
    "path": str(args.binary.resolve(strict=True)),
    "type": "stdio",
    "allowed_origins": ["chrome-extension://ahdcelmknnjdmlmajacngngdgonjggde/"],
}, indent=2) + "\n")
