#!/usr/bin/env python3
"""Generate 1200x630 share cards for every project case study."""

import json
import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "og" / "work"
PAPER = (242, 241, 236)
INK = (28, 28, 26)
MUTED = (95, 94, 88)
ACCENT = (244, 71, 29)
LINE = (217, 214, 204)

BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
REGULAR = "/System/Library/Fonts/Supplemental/Arial.ttf"


def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default(size=size)


def wrap(draw, text, face, max_width):
    words = text.split()
    lines = []
    current = ""
    for word in words:
        candidate = f"{current} {word}".strip()
        if draw.textlength(candidate, font=face) <= max_width:
            current = candidate
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def fit_title(draw, text):
    for size in range(64, 44, -2):
        face = font(BOLD, size)
        lines = wrap(draw, text, face, 640)
        if len(lines) <= 3 and all(draw.textlength(line, font=face) <= 640 for line in lines):
            return face, lines, size
    face = font(BOLD, 44)
    return face, wrap(draw, text, face, 640)[:4], 44


def star(draw, cx, cy, radius):
    for dx, dy in ((0, 1), (1, 0), (1, 1), (1, -1)):
        draw.line(
            (cx - dx * radius, cy - dy * radius, cx + dx * radius, cy + dy * radius),
            fill=ACCENT,
            width=4,
        )


def make_card(project):
    slug = str(project.get("slug") or project.get("cover") or project.get("title") or "project")
    title = str(project.get("title") or "Proyek")
    category = str(project.get("category") or "Studi kasus")
    summary = re.sub(r"<[^>]+>", " ", str(project.get("line") or ""))
    summary = re.sub(r"\s+", " ", summary).strip()

    image = Image.new("RGB", (1200, 630), PAPER)
    draw = ImageDraw.Draw(image)

    draw.rectangle((0, 0, 12, 630), fill=ACCENT)
    star(draw, 84, 84, 14)

    cat_face = font(REGULAR, 22)
    draw.text((112, 72), category.upper(), font=cat_face, fill=MUTED)

    title_face, lines, title_size = fit_title(draw, title)
    line_height = int(title_size * 1.12)
    y = 150
    for line in lines:
        draw.text((72, y), line, font=title_face, fill=INK)
        y += line_height

    if summary:
        summary_face = font(REGULAR, 24)
        summary_lines = wrap(draw, summary, summary_face, 620)[:3]
        y += 18
        for line in summary_lines:
            draw.text((72, y), line, font=summary_face, fill=MUTED)
            y += 34

    draw.text((72, 470), "Studi kasus", font=font(REGULAR, 22), fill=MUTED)
    draw.line((72, 512, 152, 512), fill=ACCENT, width=6)
    draw.text((72, 534), "Arif Setyaji", font=font(BOLD, 28), fill=INK)
    draw.text((72, 576), "Web Developer · personafolio.com", font=font(REGULAR, 21), fill=MUTED)

    source = str(project.get("image") or "").split("?")[0]
    shot_path = ROOT / source
    if source and shot_path.exists():
        shot = Image.open(shot_path).convert("RGB")
        shot = shot.resize((384, 267), Image.Resampling.LANCZOS)
        x, y0 = 744, 194
        draw.rounded_rectangle((x + 8, y0 + 10, x + 392, y0 + 277), 6, fill=LINE)
        draw.rounded_rectangle((x - 2, y0 - 2, x + 386, y0 + 269), 4, outline=INK, width=2)
        image.paste(shot, (x, y0))
        draw.rounded_rectangle((x - 2, y0 - 2, x + 386, y0 + 269), 4, outline=INK, width=2)

    OUT.mkdir(parents=True, exist_ok=True)
    target = OUT / f"{slug}.jpg"
    image.save(target, "JPEG", quality=92, optimize=True, progressive=True)
    return target


def main():
    content = json.loads((ROOT / "content.json").read_text())
    projects = content.get("work", {}).get("projects", [])
    for project in projects:
        target = make_card(project)
        print(f"{target.relative_to(ROOT)}  {target.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
