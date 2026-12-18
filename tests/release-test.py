"""Offline release checks. Synthetic signature markers are used only to test
feed generation; no test archive is distributed or treated as signed."""
from pathlib import Path
import hashlib
import json
import subprocess
import sys
import tempfile
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from release_version import public_version, version_tuple, release_label
from importlib.util import spec_from_file_location, module_from_spec
spec = spec_from_file_location("update_tools", ROOT / "tools/make-update-manifest.py")
tool = module_from_spec(spec)
spec.loader.exec_module(tool)

manifest = json.loads((ROOT / "src/manifest.json").read_text())
cases = {
    "2.0.0.1": "2.0.0b1", "2.0.0.9": "2.0.0b2",
    "2.0.0.17": "2.0.0b3a8", "2.0.0.399": "2.0.0b3",
    "2.0.0.401": "2.0.0b4a1", "2.0.0.402": "2.0.0b4a2",
    "2.0.0.499": "2.0.0b4", "2.0.0.10000": "2.0.0", "2.0.1": "2.0.1"
}
assert [public_version(v) for v in cases] == list(cases.values())
assert list(cases) == sorted(cases, key=version_tuple)
assert release_label(manifest) == "2.0.0b3"
js = "require('./src/version.js'); console.log(JSON.stringify(" + json.dumps(list(cases)) + ".map(DrobbekVersion.publicVersion)));"
assert json.loads(subprocess.check_output(["node","-e",js],cwd=ROOT)) == list(cases.values())
print("PASS public numbering and numeric ordering, JavaScript and Python agree")

for invalid in ["2.0.0b3", "2.0.0.0399", "2.0.0.10.1", "2.0.0.1000000000"]:
    try:
        version_tuple(invalid)
    except ValueError:
        pass
    else:
        raise AssertionError(invalid)
print("PASS Firefox numeric format validation")

with tempfile.TemporaryDirectory() as td:
    dest = Path(td)
    unsigned = dest / "Drobbek-2.0.0b3-MOD-Firefox142-Mozilla-signing-unsigned.xpi"
    subprocess.run([sys.executable, str(ROOT / "tools/build.py"), str(unsigned)], check=True)
    with ZipFile(unsigned) as z:
        assert z.testzip() is None
        assert not any(n.startswith("META-INF/") or n.startswith("tests/") for n in z.namelist())
        assert json.loads(z.read("manifest.json")) == manifest
        assert "version.js" in z.namelist()
    wrong = dest / "Drobbek-2.0.0b2-MOD-Firefox142-unsigned.xpi"
    assert subprocess.run([sys.executable,str(ROOT/"tools/build.py"),str(wrong)],capture_output=True).returncode != 0
    assert not wrong.exists()
    print("PASS clean package and mismatched filename rejected")
    feed = dest / "updates.json"
    published = (ROOT / "updates.json").read_bytes()
    # Test the b2 -> b3 transition without modifying the already-published feed.
    baseline = json.loads(published)
    updates = baseline["addons"]["drobbek@warforum.xyz"]["updates"]
    baseline["addons"]["drobbek@warforum.xyz"]["updates"] = [
        u for u in updates if u["version"] == "2.0.0.9"
    ]
    assert len(baseline["addons"]["drobbek@warforum.xyz"]["updates"]) == 1
    previous = (json.dumps(baseline, indent=2) + "\n").encode()
    feed.write_bytes(previous)
    signed_name = dest / "Drobbek-2.0.0b3-MOD-Firefox142-signed.xpi"
    # This intentionally unsigned copy renamed to the expected filename must be rejected.
    signed_name.write_bytes(unsigned.read_bytes())
    try:
        tool.make_update(signed_name,"v2.0.0b3",feed)
    except ValueError:
        pass
    else:
        raise AssertionError("unsigned accepted")
    assert feed.read_bytes() == previous
    print("PASS no update for a renamed unsigned XPI")
    # Mock signature filenames test the metadata generation logic only.
    with ZipFile(signed_name,"a") as z:
        for name in ["manifest.mf","mozilla.sf","mozilla.rsa"]:
            z.writestr("META-INF/"+name,"SYNTHETIC TEST MARKER (NOT a real signature)")
    try:
        tool.make_update(signed_name,"v2.0.0b2",feed)
    except ValueError:
        pass
    else:
        raise AssertionError("wrong release tag accepted")
    assert feed.read_bytes() == previous
    tool.make_update(signed_name,"v2.0.0b3",feed)
    after = json.loads(feed.read_bytes())["addons"]["drobbek@warforum.xyz"]["updates"]
    assert after[0]["version"] == "2.0.0.9" and after[1]["version"] == manifest["version"]
    assert after[1]["update_hash"] == "sha256:"+hashlib.sha256(signed_name.read_bytes()).hexdigest()
    assert after[1]["update_link"].endswith("/v2.0.0b3/"+signed_name.name)
    before = feed.read_bytes()
    tool.make_update(signed_name,"v2.0.0b3",feed)
    assert feed.read_bytes() == before
    assert (ROOT/"updates.json").read_bytes() == published
    print("PASS release tag and update feed with synthetic signature metadata, previous b2 retained")
print("5 release checks passed")
