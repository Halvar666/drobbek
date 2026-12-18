#!/usr/bin/env python3
"""Generate Firefox's update feed from the exact Mozilla-signed release XPI.

Checks archive structure and manifest consistency; Firefox verifies the
cryptographic signature. Run only on an XPI returned by Mozilla.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import quote
from zipfile import ZipFile
from release_version import release_label, version_tuple

ROOT = Path(__file__).resolve().parents[1]
ADDON_ID = "drobbek@warforum.xyz"
UPDATE_URL = "https://raw.githubusercontent.com/Halvar666/drobbek/main/updates.json"
RELEASE_BASE = "https://github.com/Halvar666/drobbek/releases/download/"


def make_update(xpi, tag, output):
    if not re.fullmatch(r"v[0-9]+(?:\.[0-9]+){2}(?:[a-z][0-9]+)*", tag):
        raise ValueError("Use a release tag, e.g. v2.0.0b2")
    if not xpi.name.endswith("-signed.xpi"):
        raise ValueError("Rename the Mozilla-returned XPI to the final *-signed.xpi asset name.")
    with ZipFile(xpi) as z:
        names = z.namelist()
        if z.testzip() is not None or len(names) != len(set(names)):
            raise ValueError("Broken or ambiguous XPI archive")
        if not {"META-INF/manifest.mf", "META-INF/mozilla.sf", "META-INF/mozilla.rsa"}.issubset(names):
            raise ValueError("Mozilla signature files absent; do not generate an update for an unsigned XPI")
        m = json.loads(z.read("manifest.json"))
    expected = json.loads((ROOT / "src/manifest.json").read_text(encoding="utf-8"))
    label = release_label(expected)
    if tag != "v" + label:
        raise ValueError("Release tag must be v" + label)
    major = expected["browser_specific_settings"]["gecko"]["strict_min_version"].split(".")[0]
    if xpi.name != f"Drobbek-{label}-MOD-Firefox{major}-signed.xpi":
        raise ValueError("Signed release asset name does not match the manifest")
    g = m["browser_specific_settings"]["gecko"]
    eg = expected["browser_specific_settings"]["gecko"]
    if g["id"] != ADDON_ID or g["update_url"] != UPDATE_URL or g["strict_min_version"] != eg["strict_min_version"] or m["version"] != expected["version"]:
        raise ValueError("XPI ID, update URL, minimum Firefox version or version differs from the release source")
    version = m["version"]
    entry = {
        "version": version,
        "update_link": RELEASE_BASE + quote(tag, safe="") + "/" + quote(xpi.name, safe=""),
        "update_hash": "sha256:" + hashlib.sha256(xpi.read_bytes()).hexdigest(),
        "applications": {"gecko": {"strict_min_version": g["strict_min_version"]}}
    }
    feed = json.loads(output.read_text(encoding="utf-8")) if output.exists() else {"addons": {ADDON_ID: {"updates": []}}}
    updates = feed["addons"][ADDON_ID]["updates"]
    if any(version_tuple(u["version"]) > version_tuple(version) for u in updates):
        raise ValueError("Refusing to publish an older version than the current feed")
    same = [u for u in updates if version_tuple(u["version"]) == version_tuple(version)]
    if same and same != [entry]:
        raise ValueError("This version already exists with different release metadata")
    if not same:
        updates.append(entry)
    tmp = output.with_suffix(output.suffix + ".tmp")
    tmp.write_text(json.dumps(feed, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp.replace(output)
    print(f"{output}: {version}, {entry['update_hash']}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("xpi", type=Path)
    parser.add_argument("--tag", required=True)
    parser.add_argument("--output", type=Path, default=ROOT / "updates.json")
    args = parser.parse_args()
    make_update(args.xpi, args.tag, args.output)


if __name__ == "__main__":
    main()
