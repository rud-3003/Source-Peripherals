"""Local static preview with the same clean catalogue routes as Vercel."""
import re
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]

class CatalogueHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_head(self):
        path = urlsplit(self.path).path
        target = Path(self.translate_path(path))
        if path in ("/products", "/products/") or (not target.exists() and re.fullmatch(r"/[a-z0-9][a-z0-9-]*/?", path)):
            self.path = "/products/index.html"
        return super().send_head()

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), CatalogueHandler)
    print(f"Catalogue preview: http://127.0.0.1:{args.port}", flush=True)
    server.serve_forever()
