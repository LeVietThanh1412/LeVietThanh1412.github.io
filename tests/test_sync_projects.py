"""Behavior checks for public catalog discovery and safe static rendering."""
from copy import deepcopy
from pathlib import Path
import json
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import build_site
import sync_projects as sync


def repo(name, **extra):
    return {
        "name": name, "private": False, "language": "Python", "description": None,
        "homepage": None, "has_pages": False, "default_branch": "main",
        "html_url": f"https://github.com/example/{name}", "pushed_at": "2026-10-01T00:00:00Z",
        **extra,
    }


CONFIG = {"owner": "example", "exclude": ["profile"], "featured": [], "overrides": {}}


class CatalogTests(unittest.TestCase):
    def test_pagination_excludes_private_and_profile_but_keeps_forks(self):
        first = [repo(f"repo-{n}") for n in range(100)]
        second = [repo("private", private=True), repo("profile"), repo("a-fork", fork=True)]

        def request(url, **kwargs):
            data = first if parse_qs(urlsplit(url).query)["page"] == ["1"] else second
            return json.dumps(data).encode(), 200, url

        with patch.object(sync, "request", side_effect=request) as mocked:
            data = sync.collect(CONFIG)
        names = {p["name"] for p in data["projects"]}
        self.assertEqual(len(names), 101)
        self.assertNotIn("private", names)
        self.assertNotIn("profile", names)
        self.assertTrue(next(p for p in data["projects"] if p["name"] == "a-fork")["fork"])
        self.assertEqual(mocked.call_count, 2)

    def test_new_pages_repo_is_discovered_without_an_override(self):
        entries = [repo("New App", has_pages=True)]

        def request(url, **kwargs):
            if "api.github.com" in url:
                return json.dumps(entries).encode(), 200, url
            if "raw.githubusercontent.com" in url:
                raise HTTPError(url, 404, "Not found", None, None)
            return b"<html>New app</html>", 200, url

        with patch.object(sync, "request", side_effect=request):
            project = sync.collect(CONFIG)["projects"][0]
        self.assertEqual(project["demo_url"], "https://thanhtech.cloud/New%20App/")
        self.assertEqual(project["demo_status"], "ok")
        self.assertIn('class="live-link"', sync.render_project(project, 1))

    def test_project_custom_domain_is_respected(self):
        with patch.object(sync, "request", return_value=(b"demo.example.org\n", 200, "")):
            url = sync.pages_url(repo("demo", has_pages=True), "thanhtech.cloud", "example")
        self.assertEqual(url, "https://demo.example.org/")

    def test_failed_demo_keeps_source_but_has_no_web_button(self):
        entries = [repo("broken-demo", homepage="https://demo.example.org/")]

        def request(url, **kwargs):
            if "api.github.com" in url:
                return json.dumps(entries).encode(), 200, url
            raise HTTPError(url, 530, "Unavailable", None, None)

        with patch.object(sync, "request", side_effect=request):
            project = sync.collect(CONFIG)["projects"][0]
        self.assertEqual(project["demo_status"], "530")
        html = sync.render_project(project, 1)
        self.assertIn("github.com/example/broken-demo", html)
        self.assertNotIn('class="live-link"', html)

    def test_github_content_is_escaped_in_text_and_attributes(self):
        malicious = '<img src=x onerror="alert(1)">'
        project = {
            "name": malicious, "title": malicious, "description": malicious,
            "url": "https://github.com/example/safe", "language": "Python",
            "category": "ai", "fork": True, "archived": False, "stars": 0,
            "demo_url": "", "demo_status": "none",
        }
        html = sync.render_project(project, 1)
        self.assertNotIn("<img", html)
        self.assertIn("&lt;img", html)
        self.assertIn("FORK", html)

    def test_invalid_homepage_schemes_cannot_be_published(self):
        for value in ("javascript:alert(1)", "//example.org", "https://u:password@example.org", "https://[broken", "https://example.org/\npath", None):
            with self.subTest(value=value):
                self.assertEqual(sync.public_url(value), "")
        self.assertEqual(sync.public_url("https://example.org/app/"), "https://example.org/app/")

    def test_priority_does_not_hide_other_projects(self):
        config = deepcopy(CONFIG)
        config["featured"] = ["demo"]
        config["pinned"] = ["important"]
        entries = [repo("newest", pushed_at="2026-10-18T00:00:00Z"), repo("important"), repo("demo")]
        with patch.object(sync, "request", return_value=(json.dumps(entries).encode(), 200, "")):
            data = sync.collect(config)
        self.assertEqual([p["name"] for p in data["projects"]], ["demo", "important", "newest"])

    def test_extra_projects_are_kept_and_prioritized(self):
        config = deepcopy(CONFIG)
        config["extra_projects"] = [{
            "name": "extension",
            "title": "Extension",
            "description": "A browser extension.",
            "url": "https://github.com/example/site/tree/main/extension",
            "language": "Chrome Extension",
            "category": "web",
            "stars": 0,
            "fork": False,
            "archived": False,
            "pushed_at": "",
            "has_pages": False,
            "demo_url": "https://chromewebstore.google.com/detail/example",
            "demo_status": "ok",
            "art": "default",
            "live_label": "Cài đặt ↗",
        }]
        config["featured"] = ["extension"]
        with patch.object(sync, "request", return_value=(json.dumps([repo("newest")]).encode(), 200, "")):
            data = sync.collect(config)
        self.assertEqual([p["name"] for p in data["projects"]], ["extension", "newest"])
        self.assertIn("Cài đặt ↗", sync.render_project(data["projects"][0], 1))

    def test_render_demo_contract_and_escaping(self):
        malicious = '<script>alert("xss")</script>'
        demo = {
            "name": "demo-app",
            "title": f"Safe {malicious}",
            "description": f"Desc {malicious}",
            "url": "https://github.com/example/demo-app",
            "language": "TypeScript",
            "category": "web",
            "art": "3d",
            "demo_url": "https://thanhtech.cloud/demo-app/",
            "demo_status": "ok",
            "live_label": "Mở thử ↗",
        }
        html = sync.render_demo(demo, 2)
        self.assertIn('<article class="demo-card" data-category="web">', html)
        self.assertIn("EXPERIMENT / 02", html)
        self.assertIn('<span class="demo-lang">TypeScript</span>', html)
        self.assertIn('<span class="demo-status-badge"><span class="status-dot" aria-hidden="true"></span>LIVE</span>', html)
        self.assertIn('<div class="demo-actions">', html)
        self.assertIn('aria-label="Mở thử Safe &lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"', html)
        self.assertIn("GitHub ↗", html)
        self.assertNotIn("<script>", html)
        self.assertIn("&lt;script&gt;", html)

    def test_render_project_category_badges_and_metadata(self):
        cases = [
            ("ai", "AI &amp; Data"),
            ("systems", "Systems"),
            ("web", "Web &amp; Apps"),
            ("unknown", "Other"),
        ]
        for category, expected_badge in cases:
            with self.subTest(category=category):
                project = {
                    "name": "proj",
                    "title": 'Title "<bad>"',
                    "description": "Desc & info",
                    "url": "https://github.com/example/proj",
                    "language": "Python",
                    "category": category,
                    "stars": 13,
                    "fork": False,
                    "archived": True,
                    "pushed_at": "2026-10-18T00:00:00Z",
                    "demo_url": "",
                    "demo_status": "none",
                }
                html = sync.render_project(project, 5)
                self.assertIn(f'<span class="project-cat-badge">{expected_badge}</span>', html)
                self.assertIn('data-stars="13"', html)
                self.assertIn('data-pushed="2026-10-18T00:00:00Z"', html)
                self.assertIn("ARCHIVED", html)
                self.assertIn("Code ↗", html)
                self.assertNotIn("<bad>", html)
                self.assertIn("&lt;bad&gt;", html)

    def test_build_site_copies_and_hash_versions_assets_in_temp_dir(self):
        with tempfile.TemporaryDirectory() as tmp:
            temp_root = Path(tmp)
            (temp_root / "assets" / "css").mkdir(parents=True)
            (temp_root / "assets" / "js").mkdir(parents=True)
            (temp_root / "anh").mkdir()
            (temp_root / "icon").mkdir()
            (temp_root / "swarm-cursors" / "swarm-rebuild").mkdir(parents=True)

            (temp_root / "CNAME").write_text("thanhtech.cloud\n", encoding="utf-8")
            (temp_root / "CV.pdf").write_bytes(b"%PDF-1.4\n")
            (temp_root / "anh" / "photo.txt").write_text("img", encoding="utf-8")
            (temp_root / "icon" / "ico.txt").write_text("ico", encoding="utf-8")
            (temp_root / "assets" / "css" / "style.css").write_text("body{color:#111}", encoding="utf-8")
            (temp_root / "assets" / "js" / "catalog.js").write_text("window.ThanhTechCatalog={};", encoding="utf-8")
            (temp_root / "assets" / "js" / "script.js").write_text("console.log('ok');", encoding="utf-8")
            (temp_root / "swarm-cursors" / "swarm-rebuild" / "swarm.js").write_text("window.__swarmRebuild={};", encoding="utf-8")
            (temp_root / "index.html").write_text(
                '<!doctype html><html><head>'
                '<link rel="stylesheet" href="assets/css/style.css">'
                '<script src="assets/js/catalog.js" defer></script>'
                '<script src="assets/js/script.js" defer></script>'
                '<script src="swarm-cursors/swarm-rebuild/swarm.js" data-swarm-intro defer></script>'
                '</head><body></body></html>\n',
                encoding="utf-8",
            )

            output = build_site.build(temp_root)
            self.assertEqual(output, temp_root / "_site")
            self.assertTrue((output / ".nojekyll").is_file())
            self.assertTrue((output / "CNAME").is_file())
            self.assertTrue((output / "CV.pdf").is_file())
            built_html = (output / "index.html").read_text(encoding="utf-8")
            for asset in (
                "assets/css/style.css",
                "assets/js/catalog.js",
                "assets/js/script.js",
                "swarm-cursors/swarm-rebuild/swarm.js",
            ):
                self.assertRegex(built_html, rf'"{asset}\?v=[0-9a-f]{{12}}"')

            # Missing optional asset should not crash build().
            (temp_root / "swarm-cursors" / "swarm-rebuild" / "swarm.js").unlink()
            (output / "swarm-cursors" / "swarm-rebuild" / "swarm.js").unlink()
            output_partial = build_site.build(temp_root)
            partial_html = (output_partial / "index.html").read_text(encoding="utf-8")
            self.assertIn('"swarm-cursors/swarm-rebuild/swarm.js"', partial_html)
            self.assertRegex(partial_html, r'"assets/js/catalog\.js\?v=[0-9a-f]{12}"')


if __name__ == "__main__":
    unittest.main()
