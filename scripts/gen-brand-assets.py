"""무드 신스 브랜드 자산(OG 이미지·매니페스트 스크린샷)을 만듭니다. (PIL 필요, 로컬 1회)

사용법:
  python3 scripts/gen-brand-assets.py                      # og-image.png 생성
  python3 scripts/gen-brand-assets.py <wide_src> <narrow_src>   # + 스크린샷 리사이즈
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
OUT = PUBLIC / "screenshots"
OUT.mkdir(parents=True, exist_ok=True)

FONT_SANS = "/System/Library/Fonts/AppleSDGothicNeo.ttc"
FONT_SERIF = "/System/Library/Fonts/Supplemental/AppleMyungjo.ttf"
FONT_SERIF_ALT = "/System/Library/Fonts/AppleMyungjo.ttf"


def load_font(path: str, size: int, index: int = 0) -> ImageFont.FreeTypeFont:
    for candidate in (path, FONT_SERIF_ALT, FONT_SANS):
        try:
            return ImageFont.truetype(candidate, size, index=index)
        except Exception:
            continue
    return ImageFont.load_default()


def make_og_image() -> None:
    W, H = 1200, 630
    img = Image.new("RGB", (W, H), (10, 13, 26))
    px = img.load()
    # 세로 그라데이션 배경
    top = (12, 16, 38)
    bottom = (30, 34, 78)
    for y in range(H):
        t = y / (H - 1)
        col = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
        for x in range(W):
            px[x, y] = col

    # 따뜻한 글로우
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for step in range(30, 0, -1):
        r = 130 + step * 18
        a = int(3 + (30 - step) * 0.9)
        gd.ellipse([930 - r, 330 - r, 930 + r, 330 + r], fill=(255, 170, 120, a))
    for step in range(24, 0, -1):
        r = 150 + step * 20
        gd.ellipse([260 - r, 40 - r, 260 + r, 40 + r], fill=(110, 170, 255, 2))
    glow = glow.filter(ImageFilter.GaussianBlur(40))
    img = Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB")
    draw = ImageDraw.Draw(img)

    # 별 장식
    for sx, sy, sr in [(1040, 90, 3), (1120, 150, 2), (720, 70, 2), (980, 520, 2), (640, 520, 3), (1100, 460, 2)]:
        draw.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=(255, 250, 235))

    # 오른쪽 앱 아이콘
    icon_path = PUBLIC / "icons" / "icon-512.png"
    if icon_path.exists():
        icon = Image.open(icon_path).convert("RGBA").resize((360, 360), Image.LANCZOS)
        shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        sd = ImageDraw.Draw(shadow)
        sd.rounded_rectangle([752, 132, 1112, 492], radius=84, fill=(0, 0, 0, 150))
        shadow = shadow.filter(ImageFilter.GaussianBlur(26))
        img = Image.alpha_composite(img.convert("RGBA"), shadow).convert("RGB")
        img.paste(icon, (750, 135), icon)
        draw = ImageDraw.Draw(img)

    # 텍스트
    kicker = load_font(FONT_SANS, 24, index=6)
    title = load_font(FONT_SERIF, 96, index=0)
    lead = load_font(FONT_SANS, 30, index=4)
    small = load_font(FONT_SANS, 24, index=4)
    draw.text((72, 112), "MOOD SYNTH · 기분 합성기", font=kicker, fill=(255, 212, 121))
    draw.text((68, 162), "무드 신스", font=title, fill=(255, 255, 255))
    draw.text((76, 306), "슬라이더 4개로 오늘의 기분을", font=lead, fill=(226, 231, 246))
    draw.text((76, 350), "소리와 하늘·날씨로 그리는 감각 놀이터", font=lead, fill=(226, 231, 246))
    draw.text((76, 520), "wbmaker2.github.io/mood-synth", font=small, fill=(255, 212, 121))
    draw.text((76, 556), "재미와 표현을 위한 기분 놀이 · 오프라인 PWA · 외부 에셋 0", font=load_font(FONT_SANS, 21, index=4), fill=(154, 163, 188))

    # 아래 물결 장식
    for k, (base, amp, width, col) in enumerate([(598, 8, 4, (143, 227, 208)), (616, 8, 4, (255, 157, 122))]):
        pts = [(x, base + math.sin(x / 90 + k * 1.4) * amp) for x in range(0, 1201, 8)]
        draw.line(pts, fill=col, width=width, joint="curve")

    img.save(PUBLIC / "og-image.png", optimize=True)
    print("wrote", PUBLIC / "og-image.png")


def resize_shot(src: str, dst: Path, size: tuple[int, int]) -> None:
    im = Image.open(src).convert("RGB")
    tw, th = size
    # 비율 유지하며 가로를 꽉 채우고 세로를 중앙 크롭
    scale = max(tw / im.width, th / im.height)
    nw, nh = int(round(im.width * scale)), int(round(im.height * scale))
    im = im.resize((nw, nh), Image.LANCZOS)
    left = (nw - tw) // 2
    top = 0 if nh <= th else (nh - th) // 3
    im = im.crop((left, top, left + tw, top + th))
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, optimize=True)
    print("wrote", dst, im.size)


if __name__ == "__main__":
    make_og_image()
    if len(sys.argv) >= 3:
        resize_shot(sys.argv[1], OUT / "wide.png", (1280, 800))
        resize_shot(sys.argv[2], OUT / "narrow.png", (780, 1688))
