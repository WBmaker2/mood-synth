"""무드 신스 PWA 아이콘을 생성합니다. (PIL 필요, 로컬 1회 실행)

사용법: python3 scripts/gen-icons.py
출력: public/icons/*.png, public/favicon.svg
"""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

S = 1024  # 작업 해상도(512로 축소)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def lerp_color(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return tuple(int(round(lerp(c1[i], c2[i], t))) for i in range(3))  # type: ignore[return-value]


def make_art(size: int, rounded: bool) -> Image.Image:
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # 세로 그라데이션 배경: 깊은 남색 → 보랏빛 → 따뜻한 노을
    stops = [
        (0.0, (11, 16, 48)),
        (0.45, (35, 40, 104)),
        (0.74, (112, 66, 122)),
        (1.0, (228, 126, 104)),
    ]

    def bg_at(t: float) -> tuple[int, int, int]:
        for i in range(len(stops) - 1):
            t0, c0 = stops[i]
            t1, c1 = stops[i + 1]
            if t0 <= t <= t1:
                return lerp_color(c0, c1, (t - t0) / (t1 - t0))
        return stops[-1][1]

    for y in range(S):
        draw.line([(0, y), (S, y)], fill=bg_at(y / (S - 1)))

    # 은은한 별
    stars = [(170, 180, 5), (760, 120, 7), (820, 260, 4), (120, 360, 4), (700, 360, 3), (320, 120, 3)]
    for x, y, r in stars:
        draw.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255, 190))

    # 해/달 글로우
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    cx, cy, radius = 470, 430, 190
    for step in range(26, 0, -1):
        rr = radius + step * 14
        alpha = int(4 + (26 - step) * 1.15)
        gd.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=(255, 208, 140, alpha))
    glow = glow.filter(ImageFilter.GaussianBlur(28))
    img = Image.alpha_composite(img, glow)
    draw = ImageDraw.Draw(img)

    # 해/달 원 (따뜻한 그라데이션)
    disc = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    dd = ImageDraw.Draw(disc)
    dd.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], fill=(255, 236, 178, 255))
    disc_mask = disc.split()[3]
    disc_grad = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    dgd = ImageDraw.Draw(disc_grad)
    for y in range(cy - radius, cy + radius + 1):
        t = (y - (cy - radius)) / (2 * radius)
        col = lerp_color((255, 244, 200), (255, 139, 116), t)
        dgd.line([(cx - radius, y), (cx + radius, y)], fill=col + (255,))
    disc_grad.putalpha(disc_mask)
    img = Image.alpha_composite(img, disc_grad)
    draw = ImageDraw.Draw(img)

    # 반짝임(4갈래 별) — 해 오른쪽 위
    def sparkle(sx: float, sy: float, r: float, color: tuple[int, int, int, int]) -> None:
        pts = [
            (sx, sy - r), (sx + r * 0.24, sy - r * 0.24),
            (sx + r, sy), (sx + r * 0.24, sy + r * 0.24),
            (sx, sy + r), (sx - r * 0.24, sy + r * 0.24),
            (sx - r, sy), (sx - r * 0.24, sy - r * 0.24),
        ]
        draw.polygon(pts, fill=color)

    sparkle(760, 250, 92, (255, 250, 236, 245))
    sparkle(236, 250, 40, (255, 236, 190, 210))

    # 물결 3겹
    wave_colors = [
        (125, 196, 236, 150),
        (175, 225, 250, 200),
        (255, 255, 255, 235),
    ]
    for i, (base_y, amp, thick, col) in enumerate(
        [(690, 46, 30, wave_colors[0]), (790, 52, 34, wave_colors[1]), (890, 46, 36, wave_colors[2])]
    ):
        pts = []
        for x in range(-20, S + 21, 16):
            y = base_y + math.sin((x / S) * math.tau * (1.25 + i * 0.18) + i * 0.9) * amp
            pts.append((x, y))
        draw.line(pts, fill=col, width=thick, joint="curve")

    # 모서리 둥글기
    if rounded:
        mask = Image.new("L", (S, S), 0)
        md = ImageDraw.Draw(mask)
        md.rounded_rectangle([0, 0, S - 1, S - 1], radius=232, fill=255)
        img.putalpha(mask)
    else:
        img.putalpha(255)

    return img.resize((size, size), Image.LANCZOS)


def save_optimized(img: Image.Image, path: Path) -> None:
    """그라데이션 아이콘을 256색 팔레트로 줄여 파일 크기를 낮춘다(디더링 유지)."""
    q = img.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG)
    q.save(path, optimize=True)


def main() -> None:
    save_optimized(make_art(512, True), OUT / "icon-512.png")
    save_optimized(make_art(192, True), OUT / "icon-192.png")
    # maskable: 가장자리까지 배경을 채우고 핵심 요소는 안전 영역(중앙 80%)에 유지
    maskable = Image.new("RGBA", (512, 512), (14, 18, 52, 255))
    art = make_art(512, False)
    inner = art.crop((52, 52, 460, 460)).resize((410, 410), Image.LANCZOS)
    maskable.alpha_composite(inner, (51, 51))
    save_optimized(maskable.convert("RGB"), OUT / "icon-maskable-512.png")
    save_optimized(make_art(180, False).convert("RGB"), OUT / "apple-touch-icon.png")

    favicon = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#101840"/><stop offset="0.55" stop-color="#5b3f86"/><stop offset="1" stop-color="#e88a70"/>
    </linearGradient>
    <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff4c8"/><stop offset="1" stop-color="#ff8b74"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="15" fill="url(#bg)"/>
  <circle cx="30" cy="27" r="12" fill="url(#sun)"/>
  <path d="M49 9l2.2 6.3L57.5 17.5l-6.3 2.2L49 26l-2.2-6.3L40.5 17.5l6.3-2.2z" fill="#fffaf0"/>
  <path d="M8 44c7-6 13 6 20 0s13 6 20 0 13 6 20 0" fill="none" stroke="#a9e0fa" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M8 54c7-5 13 5 20 0s13 5 20 0 13 5 20 0" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" opacity=".9"/>
</svg>
"""
    (ROOT / "public" / "favicon.svg").write_text(favicon, encoding="utf-8")
    print("icons written to", OUT)


if __name__ == "__main__":
    main()
