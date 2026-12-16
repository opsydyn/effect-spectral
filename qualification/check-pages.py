"""Check the public export as a closed set of static files."""
import json
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

site = Path("reports/pages")


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.links = []
        self.ids = set()
        self.feed(path.read_text())
        self.close()

    def handle_starttag(self, tag, attrs):
        assert tag not in {"script", "form", "button", "input", "iframe", "base"}, tag
        for key, value in attrs:
            if key == "id":
                self.ids.add(value)
            if key in {"href", "src"}:
                self.links.append(urlsplit(value))


pages = {p.name: Page(p) for p in site.glob("*.html")}
reachable = {"index.html"}
pending = ["index.html"]
while pending:
    name = pending.pop()
    for link in pages[name].links:
        if link.scheme == "https" and link.hostname == "github.com":
            continue
        assert not (link.scheme or link.netloc or link.query), (name, link)
        target = link.path or name
        assert target == Path(target).name and (site / target).is_file(), (name, target)
        if link.fragment:
            assert link.fragment in pages[target].ids, (name, link)
        if target in pages and target not in reachable:
            pending.append(target)
        reachable.add(target)

files = {p.name for p in site.iterdir()}
assert files == reachable, files ^ reachable
assert all(not p.is_symlink() for p in site.iterdir())
data = {p.stem: json.loads(p.read_text()) for p in site.glob("*.json")}
assert len(data["quality"]["report"]["findings"]) == 5
assert data["compatibility"]["passed"]
assert data["preview-1"]["changes"][0]["code"] == "request-parameter-required"
assert data["preview-2"]["changes"][0]["code"] == "operation-removed"
runtime = data["evidence"]["runtime"]
assert runtime["state"] == "ready" and runtime["evidence"]["checks"]
assert runtime["evidence"]["consumer"]["after"]["survivors"]
print(f"Verified {len(files)} files, including {len(pages)} pages and {len(data)} JSON documents")
