"""Make the web copies of the guide's photos.

The PDF uses the original photos; the web page uses smaller WebP copies made
here, in docs/img/. Each copy's name carries a hash of its original, so a
photo that has not changed keeps its address between builds and the offline
copy (service-worker.js) does not download it again.

It also writes web-images.lua, read by filters/web-images.lua, which points
each image of the page at its copy and gives it its width and height.

Usage: python3 scripts/web_images.py OUTPUT_DIR LUA_FILE FOLDER...
"""

import hashlib
import re
import shutil
import sys
from pathlib import Path

from PIL import Image

MAX_WIDTH = 1600  # The text column is at most about 750 px, twice that on dense screens.
QUALITY = 80      # Route lines and numbers stay sharp at 2x zoom.
SETTINGS = f"webp-{MAX_WIDTH}-{QUALITY}"


# The images a folder's Markdown shows: ...](name.jpg ...). Captions may hold
# links of their own, so only the target is matched; a target that is not a
# file in the folder is simply never found there.
IMAGE_REFERENCE = re.compile(r"\]\(([^()]+?\.(?:jpe?g|png))\b", re.IGNORECASE)


def referenced_images(folder):
    names = set()
    for markdown in Path(folder).glob("*.md"):
        for reference in IMAGE_REFERENCE.findall(markdown.read_text(encoding="utf-8")):
            names.add(Path(reference.replace("%20", " ")).name)
    return names


def lua_string(text):
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"'


def main():
    output_dir, lua_file, *folders = sys.argv[1:]
    output = Path(output_dir)
    shutil.rmtree(output, ignore_errors=True)
    output.mkdir(parents=True)

    entries = {}
    for folder in folders:
        used = referenced_images(folder)
        for source in sorted(Path(folder).glob("*")):
            # Only the photos the guide shows: a folder may also keep sources
            # or older versions.
            if source.suffix.lower() not in (".jpg", ".jpeg", ".png") or source.name not in used:
                continue
            if source.name in entries:
                sys.exit(f"Two photos are named {source.name}; rename one.")
            data = source.read_bytes()
            digest = hashlib.sha1(data + SETTINGS.encode()).hexdigest()[:10]
            name = f"{source.stem.replace(' ', '-')}-{digest}.webp"

            with Image.open(source) as image:
                image.load()
                if image.mode not in ("RGB", "RGBA"):
                    image = image.convert("RGB")
                if image.width > MAX_WIDTH:
                    height = round(image.height * MAX_WIDTH / image.width)
                    image = image.resize((MAX_WIDTH, height), Image.LANCZOS)
                image.save(output / name, "WEBP", quality=QUALITY, method=6)
                width, height = image.size

            entries[source.name] = (f"{output.name}/{name}", width, height)

    lines = ["-- Written by scripts/web_images.py; do not edit.", "return {"]
    for original, (src, width, height) in sorted(entries.items()):
        lines.append(f"  [{lua_string(original)}] = {{ src = {lua_string(src)}, width = {width}, height = {height} }},")
    lines.append("}")
    Path(lua_file).write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{len(entries)} photos written to {output}")


if __name__ == "__main__":
    main()
