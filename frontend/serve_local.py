"""Serve the built V-Fit frontend with React Router fallback for LAN testing."""

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit, urlunsplit


BUILD_DIR = Path(__file__).resolve().parent / "build"


class SpaHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BUILD_DIR), **kwargs)

    def end_headers(self):
        if urlsplit(self.path).path == "/vfit-gym-debug.apk":
            self.send_header(
                "Content-Disposition",
                'attachment; filename="vfit-gym-debug.apk"',
            )
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def _use_spa_fallback(self):
        parsed = urlsplit(self.path)
        requested = unquote(parsed.path.lstrip("/"))
        candidate = (BUILD_DIR / requested).resolve()
        try:
            candidate.relative_to(BUILD_DIR.resolve())
        except ValueError:
            return
        if not candidate.exists() and not Path(requested).suffix:
            self.path = urlunsplit(("", "", "/index.html", parsed.query, ""))

    def do_GET(self):
        self._use_spa_fallback()
        super().do_GET()

    def do_HEAD(self):
        self._use_spa_fallback()
        super().do_HEAD()


if __name__ == "__main__":
    if not (BUILD_DIR / "index.html").is_file():
        raise SystemExit("Frontend build is missing. Run npm.cmd run build first.")
    address = ("0.0.0.0", 3000)
    print(f"Serving the built V-Fit frontend at http://localhost:{address[1]}")
    ThreadingHTTPServer(address, SpaHandler).serve_forever()
