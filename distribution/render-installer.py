"""Create a self-contained installer from an already-tested archive."""

import argparse
import base64
import hashlib
import re
import textwrap
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("archive", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()

match = re.fullmatch(
    r"gentle-t3-bridge-([0-9][0-9A-Za-z.-]*)-(macos-arm64\.tar\.gz|windows-x64\.zip)",
    args.archive.name,
)
if not match:
    parser.error("expected a versioned bridge archive")
version, platform = match.groups()
template = "quick-install.sh" if platform == "macos-arm64.tar.gz" else "quick-install.ps1"
source = Path(__file__).with_name(template).read_text(encoding="ascii")
archive = args.archive.read_bytes()
payload = "\n".join(textwrap.wrap(base64.b64encode(archive).decode("ascii"), width=76))
installer = (
    source.replace("@VERSION@", version)
    .replace("@SHA256@", hashlib.sha256(archive).hexdigest())
    .replace("@PAYLOAD@", payload)
)
args.output.write_text(installer, encoding="ascii")
