"""Check package contents and, optionally, a particular deployed build."""
import hashlib
import json
import re
import sys
import urllib.request
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
site = root / "dist/site"
version = json.loads((root / "package.json").read_text())["version"]
downloads = site / "downloads"
for line in (downloads / "SHA256SUMS").read_text().splitlines():
    digest, filename = line.split()
    archive = downloads / filename
    assert hashlib.sha256(archive.read_bytes()).hexdigest() == digest
    with zipfile.ZipFile(archive) as package:
        assert not package.testzip()
        assert json.loads(package.read("manifest.json"))["version"] == version
        assert package.read("background.js") == (root / "extension/background.js").read_bytes()
        assert not any(".env" in name for name in package.namelist())
    print("PASS", filename, digest)
for name in ("index.html", "employee-portal.html", "hr-portal.html", "isro-intranet-demo.html"):
    assert (site / name).read_bytes() == (root / name).read_bytes(), name
for label in ("BUDGET_SIMULATION_DATA", "runUIDetectorInference", "hardware_attestation", "generateAuditCertificate"):
    assert label not in (site / "index.html").read_text(), label
if len(sys.argv) == 1:
    sys.exit(0)
failures = []
for path in ["demo-page.html", "index.html", "employee-portal.html", "hr-portal.html", "login.html", "isro-intranet-demo.html",
             "assets/site.js", "assets/site.css", "assets/prompt-scrubber.js", "downloads/SHA256SUMS",
             "downloads/visionvault-chromium.zip", "downloads/visionvault-firefox.zip"]:
    try:
        with urllib.request.urlopen(sys.argv[1].rstrip("/") + "/" + ("" if path == "index.html" else path), timeout=40) as response:
            data = response.read()
            assert response.status == 200
        if path.endswith(".html"):
            # Vercel preview toolbar is appended after the complete HTML document.
            data = re.sub(rb'<script async data-explicit-opt-in="true" data-deployment-id="[A-Za-z0-9_]+" src="https://vercel[.]live/_next-live/feedback/feedback.js"></script>$', b"", data)
        if data != (site / path).read_bytes():
            raise ValueError("content differs from build")
        print("PASS", path)
    except Exception as exc:
        print("FAIL", path, str(exc))
        failures.append(path)
for name in ("employee-portal", "hr-portal", "login", "isro-intranet-demo", "visionvault-extension.zip"):
    expected = "/downloads/visionvault-chromium.zip" if name.endswith(".zip") else "/" + name + ".html"
    for suffix in ([""] if name.endswith(".zip") else ["", "/"]):
        url = sys.argv[1].rstrip("/") + "/" + name + suffix
        with urllib.request.urlopen(url, timeout=40) as response:
            assert response.status == 200 and response.url == sys.argv[1].rstrip("/") + expected, url
            print("PASS", name + suffix, "redirect")
sys.exit(bool(failures))
