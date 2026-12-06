import html
import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit

HERE = Path(__file__).parent
PHOTOS = HERE / "photos.json"


def load_photos():
    return json.loads(PHOTOS.read_text(encoding="utf-8"))


def gallery_page():
    rows = "\n".join(
        f"        <tr><td><a href=\"/photo?file={quote(p['file'])}\">{html.escape(p['file'])}</a></td><td>{html.escape(p['date'])}</td></tr>"
        for p in load_photos()
    )
    return (HERE / "index.html").read_text(encoding="utf-8").replace("<!-- rows -->", rows)


def photo_page(name):
    photo = next((p for p in load_photos() if p["file"] == name), None)
    if photo is None:
        return None
    page = (HERE / "photo.html").read_text(encoding="utf-8")
    for key in ("file", "title", "date"):
        page = page.replace("{" + key + "}", html.escape(photo[key]))
    return page


class GalleryHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        if url.path == "/":
            page = gallery_page()
        elif url.path == "/photo":
            page = photo_page(parse_qs(url.query).get("file", [""])[0])
        else:
            page = None
        if page is None:
            self.send_error(404)
            return
        body = page.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, message, *args):
        print(f"{self.client_address[0]} {message % args}", file=sys.stderr)


if __name__ == "__main__":
    # The studio PC serves the gallery to the laptops on the studio network.
    with ThreadingHTTPServer(("0.0.0.0", 8000), GalleryHandler) as server:
        server.serve_forever()
