"""Open named containers in a local Brave Nightly profile on macOS."""

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import secrets
import subprocess

BRAVE = Path("/Applications/Brave Browser Nightly.app/Contents/MacOS/Brave Browser Nightly")
DEFAULT_ROOT = Path.home() / "Library/Application Support/BraveSoftware/Brave-Browser-Nightly"
TAB_PATH = re.compile(r"/tab/[0-9a-f-]{36}\Z")


def containers(preferences):
    try:
        prefs = json.loads(preferences.read_text())["brave"]["containers"]
    except (FileNotFoundError, KeyError):
        raise ValueError("Open Brave’s Containers settings for this profile first.") from None
    if prefs.get("enabled") is False:
        raise ValueError("Enable Containers in Brave first.")
    available = {}
    # Brave resolves saved container names before locally used names.
    for item in [*prefs.get("list", []), *prefs.get("used", {}).values()]:
        name, identity = item.get("name"), item.get("id")
        if name and identity:
            available.setdefault(name, {"name": name, "id": identity})
    return list(available.values())


def launch(request, root, profile, address):
    available = containers(root / profile / "Preferences")
    if request.get("type") == "list":
        return {"containers": available}
    if request.get("type") != "open":
        raise ValueError("Unknown container operation.")
    path = request.get("path", "")
    if not TAB_PATH.fullmatch(path):
        raise ValueError("Invalid blank-tab address.")
    selected = next((item for item in available if item["id"] == request.get("id")), None)
    if not selected:
        raise ValueError("That container is no longer available.")
    args = [str(BRAVE), f"--user-data-dir={root}", f"--profile-directory={profile}",
            f"--container={selected['name']}", address + path]
    result = subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL, timeout=8, check=False)
    if result.returncode:
        raise ValueError("Brave did not accept the container launch.")
    return {"opened": True}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("extension_id", help="Spot Tab ID shown at brave://extensions")
    parser.add_argument("--profile", default="Default", help="Profile directory shown at brave://version")
    parser.add_argument("--user-data-dir", type=Path, default=DEFAULT_ROOT)
    args = parser.parse_args()
    if not re.fullmatch("[a-p]{32}", args.extension_id):
        parser.error("Expected the 32-character extension ID.")
    root = args.user_data_dir.expanduser().resolve()
    if Path(args.profile).name != args.profile or args.profile in {"", ".", ".."}:
        parser.error("Use the profile directory name, such as Default or Profile 1.")
    if not BRAVE.is_file() or not (root / args.profile / "Preferences").is_file():
        parser.error("Brave Nightly or the selected profile was not found.")

    token = secrets.token_urlsafe(32)
    origin = "chrome-extension://" + args.extension_id

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def reply(self, code, data=None):
            self.send_response(code)
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
            if self.headers.get("Origin") == origin:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
                self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            if data is not None:
                self.send_header("Content-Type", "application/json")
            self.end_headers()
            if data is not None:
                self.wfile.write(json.dumps(data).encode())

        def do_GET(self):
            if not TAB_PATH.fullmatch(self.path):
                self.reply(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(b"<title>New tab</title>")

        def do_OPTIONS(self):
            self.reply(204 if self.path == "/" and self.headers.get("Origin") == origin else 403)

        def do_POST(self):
            if (self.path != "/" or self.headers.get("Host") != authority or
                    self.headers.get("Origin") not in {None, origin} or
                    not secrets.compare_digest(self.headers.get("Authorization", ""), "Bearer " + token)):
                self.reply(403)
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= 8192:
                    raise ValueError("Invalid message size.")
                request = json.loads(self.rfile.read(length))
                self.reply(200, launch(request, root, args.profile, address))
            except subprocess.TimeoutExpired:
                self.reply(502, {"error": "Brave did not respond. Check that the chosen profile is open."})
            except (ValueError, OSError) as error:
                self.reply(400, {"error": str(error)})

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        authority = f"127.0.0.1:{server.server_port}"
        address = "http://" + authority
        print(f"Spot Tab connection code: {server.server_port}:{token}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
