"""Copy only public site files into the GitHub Pages artifact."""
from pathlib import Path
import hashlib
import shutil

ROOT = Path(__file__).resolve().parents[1]
SWARM_PATH = Path("swarm-cursors/swarm-rebuild/swarm.js")
VERSIONED_ASSETS = (
    "assets/css/style.css",
    "assets/js/catalog.js",
    "assets/js/script.js",
    SWARM_PATH.as_posix(),
)


def build(root=None):
    """Build the static site artifact under ``root / '_site'`` and return its path."""
    source_root = Path(root) if root is not None else ROOT
    output = source_root / "_site"
    output.mkdir(parents=True, exist_ok=True)
    for name in ("index.html", "CNAME", "CV.pdf"):
        src = source_root / name
        if src.exists() or name == "index.html":
            shutil.copy2(src, output / name)
    for name in ("assets", "anh", "icon"):
        src = source_root / name
        if src.exists():
            shutil.copytree(src, output / name, dirs_exist_ok=True)
    swarm_src = source_root / SWARM_PATH
    if swarm_src.exists():
        (output / SWARM_PATH.parent).mkdir(parents=True, exist_ok=True)
        shutil.copy2(swarm_src, output / SWARM_PATH)

    # A returning visitor must load CSS/JS matching the newly deployed HTML.
    html = (output / "index.html").read_text(encoding="utf-8")
    for asset in VERSIONED_ASSETS:
        target = output / asset
        if target.is_file():
            version = hashlib.sha256(target.read_bytes()).hexdigest()[:12]
            html = html.replace(f'"{asset}"', f'"{asset}?v={version}"')
    (output / "index.html").write_text(html, encoding="utf-8", newline="\n")
    (output / ".nojekyll").touch()
    print(f"Static website ready: {output}")
    return output


if __name__ == "__main__":
    build()
