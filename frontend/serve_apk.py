"""Serve the current debug APK over the gym's private Wi-Fi for tablet installs."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


APK_PATH = Path(__file__).resolve().parent / "android" / "app" / "build" / "outputs" / "apk" / "debug" / "app-debug.apk"
# The root URL also downloads the APK, so a bare host:port link works on phones.
DOWNLOAD_PATHS = {"/", "/app-debug.apk", "/vfit-gym-debug.apk"}


class ApkHandler(BaseHTTPRequestHandler):
    def do_HEAD(self):
        self._serve_apk(send_body=False)

    def do_GET(self):
        self._serve_apk(send_body=True)

    def _serve_apk(self, send_body):
        if urlsplit(self.path).path not in DOWNLOAD_PATHS:
            self.send_error(404, "APK not found")
            return
        if not APK_PATH.is_file():
            self.send_error(503, "APK has not been built")
            return

        self.send_response(200)
        self.send_header("Content-Type", "application/vnd.android.package-archive")
        self.send_header("Content-Disposition", 'attachment; filename="vfit-gym-debug.apk"')
        self.send_header("Content-Length", str(APK_PATH.stat().st_size))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

        if send_body:
            with APK_PATH.open("rb") as apk:
                while chunk := apk.read(1024 * 1024):
                    self.wfile.write(chunk)

    def log_message(self, fmt, *args):
        print(f"{self.client_address[0]} - {fmt % args}", flush=True)


if __name__ == "__main__":
    if not APK_PATH.is_file():
        raise SystemExit(f"APK not found: {APK_PATH}")
    server = ThreadingHTTPServer(("0.0.0.0", 8765), ApkHandler)
    print(f"Serving APK from {APK_PATH} ({APK_PATH.stat().st_size} bytes) on port 8765", flush=True)
    server.serve_forever()
