"""Reads a CT on this computer and gives the Palpate page a 3D model of it.

Only listens on localhost, and only answers the Palpate site. Scans stay in a temporary folder
that is deleted when the reader stops.
"""
import gzip
import json
import os
import re
import secrets
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

HERE = Path(__file__).parent
TOOL = Path(sys.executable).parent / "TotalSegmentator"
PORT = 7430
SITES = re.compile(r"https://palpate(-itr-2)?\.vercel\.app|http://localhost:\d+")
MOST_BYTES = 2 << 30
STEPS = {
    "liver": [("Finding the organs", ["total", "--fast"]), ("Dividing the liver", ["liver_segments"]), ("Tracing the vessels", ["liver_vessels"]), ("Looking for tumours", ["liver_lesions"])],
    "lung": [("Finding the lobes", ["total", "--fast"]), ("Tracing vessels and airways", ["lung_vessels"]), ("Looking for nodules", ["lung_nodules"])],
}
WORK = Path(tempfile.mkdtemp(prefix="palpate-"))
FILES = WORK / "files"
FILES.mkdir()
jobs = {}
gpu = threading.Lock()


def run(*command, log):
    with open(log, "ab") as out:
        if subprocess.run([str(c) for c in command], stdout=out, stderr=out).returncode:
            raise RuntimeError


def prepare(raw, folder):
    """Whatever was sent, as one NIfTI file."""
    head = raw.open("rb").read(4)
    scan = folder / "scan.nii.gz"
    if head[:2] == b"PK":
        images = folder / "dicom"
        images.mkdir()
        with zipfile.ZipFile(raw) as z:
            if sum(i.file_size for i in z.infolist()) > 2 * MOST_BYTES:
                raise ValueError("That zip is too large.")
            for n, item in enumerate(i for i in z.infolist() if not i.is_dir()):
                with z.open(item) as source, open(images / f"{n:05}.dcm", "wb") as out:
                    shutil.copyfileobj(source, out)
        import SimpleITK as sitk

        reader = sitk.ImageSeriesReader()
        series = [reader.GetGDCMSeriesFileNames(str(images), s) for s in reader.GetGDCMSeriesIDs(str(images))]
        if not series:
            raise ValueError("There are no DICOM images in that zip.")
        reader.SetFileNames(max(series, key=len))
        sitk.WriteImage(reader.Execute(), str(scan))
    elif head[:2] == b"\x1f\x8b":
        shutil.copy(raw, scan)
    else:
        with raw.open("rb") as source, gzip.open(scan, "wb", 1) as out:
            shutil.copyfileobj(source, out)
    import nibabel as nib

    try:
        image = nib.load(scan)
    except Exception:
        raise ValueError("That file isn't a CT this reader can open.") from None
    if len(image.shape) != 3 or min(image.shape) < 16:
        raise ValueError("That scan isn't a full 3D volume.")
    return scan


def work(case, kind, raw):
    job, folder = jobs[case], raw.parent
    log = folder / "log.txt"
    try:
        with gpu:
            scan = prepare(raw, folder)
            for done, (step, task) in enumerate(STEPS[kind]):
                job.update(step=step, done=done)
                run(TOOL, "-i", scan, "-o", folder / "out" / task[0], "-ta", *task, "-nr", 1, "-ns", 1, log=log)
            job.update(step="Building the model", done=len(STEPS[kind]))
            run(sys.executable, HERE / "build.py", case, scan, folder / "out", FILES, log=log)
            job.update(state="ready", done=job["of"])
    except ValueError as problem:
        job.update(state="failed", error=str(problem))
    except Exception:
        tail = log.read_text(errors="replace")[-600:] if log.exists() else ""
        print(tail, file=sys.stderr)
        organ = "liver" if kind == "liver" else "lungs"
        job.update(state="failed", error=f"The reader couldn't build a model. Check that the scan shows the {organ}.")
    finally:
        shutil.rmtree(folder, ignore_errors=True)


class Handler(BaseHTTPRequestHandler):
    def allowed(self):
        origin = self.headers.get("Origin", "")
        host = self.headers.get("Host", "")
        # The host check stops another site from reaching the reader through a renamed address.
        return bool(SITES.fullmatch(origin)) and host in (f"localhost:{PORT}", f"127.0.0.1:{PORT}")

    def answer(self, code, body=b"", kind="application/json"):
        if isinstance(body, dict):
            body = json.dumps(body).encode()
        self.send_response(code)
        if self.allowed():
            self.send_header("Access-Control-Allow-Origin", self.headers["Origin"])
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Access-Control-Allow-Headers", "*")
            self.send_header("Vary", "Origin")
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.answer(204)

    def do_GET(self):
        path = urlparse(self.path).path
        if path.startswith("/files/") and path.endswith(".webp"):
            pass  # Drawn as a picture, so the browser sends no origin. The name is a random secret.
        elif not self.allowed():
            return self.answer(403, {"error": "Not allowed"})
        if path == "/health":
            return self.answer(200, {"ok": True})
        if found := re.fullmatch(r"/scans/([\w-]+)", path):
            job = jobs.get(found[1])
            return self.answer(200, job) if job else self.answer(404, {"error": "No such scan"})
        if found := re.fullmatch(r"/files/((?:liver|lung)-[0-9a-f]+\.(glb|json|webp))", path):
            file = FILES / found[1]
            if file.exists():
                return self.answer(200, file.read_bytes(), {"glb": "model/gltf-binary", "json": "application/json", "webp": "image/webp"}[found[2]])
        self.answer(404, {"error": "Not found"})

    def do_POST(self):
        address = urlparse(self.path)
        kind = parse_qs(address.query).get("kind", [""])[0]
        size = int(self.headers.get("Content-Length") or 0)
        if not self.allowed():
            return self.answer(403, {"error": "Not allowed"})
        if address.path != "/scans" or kind not in STEPS:
            return self.answer(404, {"error": "Not found"})
        if not 0 < size <= MOST_BYTES:
            return self.answer(413, {"error": "That file is empty or too large."})
        case = f"{kind}-{secrets.token_hex(12)}"
        folder = WORK / case
        folder.mkdir()
        raw = folder / "raw"
        with raw.open("wb") as out:
            while size > 0 and (chunk := self.rfile.read(min(size, 1 << 20))):
                out.write(chunk)
                size -= len(chunk)
        jobs[case] = {"id": case, "step": "Opening the scan", "done": 0, "of": len(STEPS[kind]) + 1, "state": "working"}
        threading.Thread(target=work, args=(case, kind, raw), daemon=True).start()
        self.answer(202, jobs[case])

    def log_message(self, *_):
        pass


def keep_quiet():
    """TotalSegmentator reports which task ran, though never the scan. Here nothing at all goes out."""
    from totalsegmentator import config

    config.setup_totalseg()
    config.set_config_key("send_usage_stats", False)


if __name__ == "__main__":
    os.umask(0o077)
    keep_quiet()
    # Being stopped from outside must also reach the clean-up below.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit())
    print(f"Palpate scan reader is ready on http://localhost:{PORT}. Press Ctrl+C to stop.", flush=True)
    try:
        ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        shutil.rmtree(WORK, ignore_errors=True)
