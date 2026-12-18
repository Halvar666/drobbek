#!/usr/bin/env python3
"""Build a clean unsigned WebExtension XPI from src/."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import argparse
import hashlib
import json
from release_version import release_label

root = Path(__file__).resolve().parents[1]
src = root / "src"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path, help="Name ending in -unsigned.xpi")
args = parser.parse_args()
out = args.output.resolve()
if not out.name.endswith("-unsigned.xpi") or out.is_relative_to(src):
    parser.error("Output must be an -unsigned.xpi outside src/")
manifest = json.loads((src / "manifest.json").read_text(encoding="utf-8"))
label = release_label(manifest)
if not out.name.startswith("Drobbek-" + label + "-"):
    parser.error("Output filename must begin with Drobbek-" + label + "-")
out.parent.mkdir(parents=True, exist_ok=True)
with ZipFile(out, "w", ZIP_DEFLATED, compresslevel=9) as z:
    for p in sorted(src.rglob("*")):
        if p.is_file() and not any(part.startswith(".") or part == "META-INF" for part in p.relative_to(src).parts):
            z.write(p, p.relative_to(src).as_posix())
with ZipFile(out) as z:
    assert z.testzip() is None and "manifest.json" in z.namelist()
print(f"{out}: sha256:{hashlib.sha256(out.read_bytes()).hexdigest()}")
