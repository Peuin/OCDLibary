import json
import os
import shutil
import signal
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

FORMATS = {"epub", "kepub", "mobi", "azw", "azw3", "fb2", "cbz", "cbr", "cb7", "docx", "doc"}
OUTPUTS = {
    "pdf": "application/pdf",
    "epub": "application/epub+zip",
}
# Formats LibreOffice pre-converts to DOCX before ebook-convert runs.
SOFFICE_INPUTS = {"doc"}
PORT = int(os.environ.get("PORT", "8090"))
MAX_SOURCE_BYTES = int(os.environ.get("MAX_SOURCE_BYTES", str(1024 * 1024 * 1024)))
TIMEOUT_SECONDS = int(os.environ.get("CONVERT_TIMEOUT_SECONDS", "600"))
SOFFICE_TIMEOUT_SECONDS = int(os.environ.get("SOFFICE_TIMEOUT_SECONDS", "300"))
SLOTS = threading.BoundedSemaphore(int(os.environ.get("MAX_CONCURRENT", "1")))
CHUNK = 1024 * 1024


class Handler(BaseHTTPRequestHandler):
    timeout = 120

    def do_GET(self):
        if self.path == "/health":
            return self.send_json(200, {"status": "ok"})
        self.send_json(404, {"error": "not_found"})

    def do_POST(self):
        url = urlparse(self.path)
        if url.path != "/convert":
            return self.reject(404, "not_found")
        query = parse_qs(url.query)
        source_format = query.get("format", [""])[0]
        if source_format not in FORMATS:
            return self.reject(400, "unsupported_format")
        output_format = query.get("output", ["pdf"])[0]
        if output_format not in OUTPUTS:
            return self.reject(400, "unsupported_output")
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            return self.reject(411, "length_required")
        if length <= 0:
            return self.reject(400, "empty_source")
        if length > MAX_SOURCE_BYTES:
            return self.reject(413, "too_large")
        if not SLOTS.acquire(blocking=False):
            return self.reject(503, "busy")
        try:
            with tempfile.TemporaryDirectory(prefix="convert-") as workdir:
                self.convert(workdir, source_format, output_format, length)
        finally:
            SLOTS.release()

    def convert(self, workdir, source_format, output_format, length):
        # KEPUB is an EPUB container; Calibre picks its input plugin from the extension.
        extension = "epub" if source_format == "kepub" else source_format
        source = os.path.join(workdir, f"source.{extension}")
        output = os.path.join(workdir, f"output.{output_format}")
        remaining = length
        with open(source, "wb") as handle:
            while remaining > 0:
                chunk = self.rfile.read(min(CHUNK, remaining))
                if not chunk:
                    return
                handle.write(chunk)
                remaining -= len(chunk)

        env = {**os.environ, "HOME": workdir, "CALIBRE_CONFIG_DIRECTORY": os.path.join(workdir, "config"), "TMPDIR": workdir}

        if source_format in SOFFICE_INPUTS:
            docx = os.path.join(workdir, "source.docx")
            if not self.soffice_to_docx(source, workdir, env):
                return
            source = docx

        log_path = os.path.join(workdir, "convert.log")
        with open(log_path, "wb") as log:
            process = subprocess.Popen(
                ["ebook-convert", source, output],
                cwd=workdir,
                env=env,
                stdout=log,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
            try:
                code = process.wait(timeout=TIMEOUT_SECONDS)
            except subprocess.TimeoutExpired:
                return self.send_json(504, {"error": "timeout"})
            finally:
                # Calibre spawns renderer processes that outlive a killed parent.
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                process.wait()

        if code != 0 or not os.path.isfile(output):
            tail = read_tail(log_path)
            error = "drm" if "DRMError" in tail else "conversion_failed"
            self.log_message("conversion failed code=%s error=%s tail=%r", code, error, tail[-500:])
            return self.send_json(422, {"error": error})

        self.send_response(200)
        self.send_header("Content-Type", OUTPUTS[output_format])
        self.send_header("Content-Length", str(os.path.getsize(output)))
        self.end_headers()
        with open(output, "rb") as handle:
            shutil.copyfileobj(handle, self.wfile, CHUNK)

    def soffice_to_docx(self, source, workdir, env):
        log_path = os.path.join(workdir, "soffice.log")
        with open(log_path, "wb") as log:
            process = subprocess.Popen(
                ["soffice", "--headless", "--norestore", "--convert-to", "docx", "--outdir", workdir, source],
                cwd=workdir,
                env=env,
                stdout=log,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
            try:
                code = process.wait(timeout=SOFFICE_TIMEOUT_SECONDS)
            except subprocess.TimeoutExpired:
                self.send_json(504, {"error": "timeout"})
                return False
            finally:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                process.wait()

        docx = os.path.join(workdir, "source.docx")
        if code != 0 or not os.path.isfile(docx):
            tail = read_tail(log_path)
            self.log_message("soffice conversion failed code=%s tail=%r", code, tail[-500:])
            self.send_json(422, {"error": "conversion_failed"})
            return False
        return True

    def reject(self, status, error):
        # Closing with the upload unread resets the connection before the client sees the answer.
        self.drain()
        self.close_connection = True
        self.send_json(status, {"error": error})

    def drain(self):
        try:
            remaining = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return
        while remaining > 0:
            chunk = self.rfile.read(min(CHUNK, remaining))
            if not chunk:
                return
            remaining -= len(chunk)

    def send_json(self, status, payload):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def read_tail(path, size=8192):
    with open(path, "rb") as handle:
        handle.seek(0, os.SEEK_END)
        handle.seek(max(0, handle.tell() - size))
        return handle.read().decode("utf-8", "replace")


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
