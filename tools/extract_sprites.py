"""확정 아트 시트(docs/assets/concept-sects.png)에서 5대 문파 치비 도트를 잘라 낸다.

- 크림색 배경과 바닥 그림자를 지우고 배경 투명 PNG로 저장한다.
- 캐릭터 경계가 잘리지 않도록 문파별 x 구간을 넉넉히 잡고,
  실제 실루엣(어두운 외곽선) 기준으로만 잘라 낸다.

실행: python3 tools/extract_sprites.py
결과: public/sprites/sect-{id}.png (128x128, 투명 배경)
"""

from __future__ import annotations

import os

import cv2
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SOURCE = os.path.join(ROOT, "docs", "assets", "concept-sects.png")
OUT_DIR = os.path.join(ROOT, "public", "sprites")

# 시트에서 캐릭터 사이 간격의 한가운데를 잘라 낸다(겹치는 머리카락·소매는 실루엣 판정에서 걸러진다).
SECTS = [
    ("hwasan", 0, 344),
    ("sorim", 350, 634),
    ("dangmun", 632, 902),
    ("magyo", 900, 1196),
    ("mudang", 1194, 1536),
]

CROP_TOP = 250
CROP_BOTTOM = 792
CANVAS = 128
# 캐릭터가 캔버스에서 차지하는 최대 높이(px). 발밑 여백 6px를 남긴다.
TARGET_HEIGHT = 118


def background_color(pixels: np.ndarray) -> np.ndarray:
    """가장자리 픽셀의 중앙값을 배경색으로 쓴다."""
    border = np.concatenate(
        [
            pixels[0:6].reshape(-1, 3),
            pixels[-6:].reshape(-1, 3),
            pixels[:, 0:6].reshape(-1, 3),
            pixels[:, -6:].reshape(-1, 3),
        ]
    )
    return np.median(border, axis=0)


def extract(pixels: np.ndarray, x0: int, x1: int) -> tuple[np.ndarray, np.ndarray]:
    """한 캐릭터의 (RGB, 알파) 를 잘라 낸다."""
    crop = pixels[CROP_TOP:CROP_BOTTOM, x0:x1].astype(np.float32)
    bg = background_color(crop)
    dist = np.abs(crop - bg).max(axis=2)

    # 1) 확실한 캐릭터 픽셀(외곽선·색면)만 잡는다. 그림자(dist≈80)는 여기 들어오지 않는다.
    strong = (dist > 100).astype(np.uint8)
    strong = cv2.morphologyEx(strong, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))

    # 2) 캐릭터 안쪽의 밝은 살색·흰 옷(배경색과 비슷함)은 외곽선에 둘러싸인 구멍이므로 채운다.
    #    단, 테두리에 닿는 배경(그림자 아래 빈 곳 포함)은 바깥으로 보고, 배경색 그대로인 구멍도 비워 둔다.
    h, w = strong.shape
    bgmask = cv2.copyMakeBorder((1 - strong), 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=1)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(bgmask, 4)
    touching = set(np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]])))
    filled = strong.copy()
    inner = labels[1:-1, 1:-1]
    for comp in range(1, n):
        if comp in touching:
            continue
        hole = inner == comp
        if not hole.any():
            continue
        if float(dist[hole].mean()) > 12.0:  # 배경색 그대로면 구멍이 아니라 뚫린 틈이다.
            filled[hole] = 1
    body = filled.astype(np.uint8)

    # 3) 문 구간 밖에서 들어온 이웃 캐릭터 조각은 가장 큰 덩어리만 남겨 버린다.
    count, labels2, stats2, _ = cv2.connectedComponentsWithStats(body, 8)
    if count <= 1:
        raise RuntimeError("캐릭터 실루엣을 찾지 못했습니다.")
    big = 1 + int(np.argmax(stats2[1:, cv2.CC_STAT_AREA]))
    body = (labels2 == big).astype(np.uint8)

    # 4) 세로 구간마다 캐릭터의 맨 아래(발)까지만 남긴다 → 발밑 타원 그림자 제거.
    for col in range(w):
        rows = np.where(body[:, col] > 0)[0]
        if rows.size == 0:
            continue
        body[int(rows.max()) + 1 :, col] = 0

    # 5) 실루엣 경계가 배경색과 섞여 있으므로, 투명 영역을 안쪽 색으로 메워 테두리 때를 없앤다.
    rgb = cv2.inpaint(
        cv2.cvtColor(crop.astype(np.uint8), cv2.COLOR_RGB2BGR), (1 - body) * 255, 3,
        cv2.INPAINT_TELEA,
    )
    rgb = cv2.cvtColor(rgb, cv2.COLOR_BGR2RGB).astype(np.float32)

    alpha = body.astype(np.float32)
    ys, xs = np.where(alpha > 0.5)
    if ys.size == 0:
        raise RuntimeError("빈 스프라이트")
    top, bottom = int(ys.min()), int(ys.max()) + 1
    left, right = int(xs.min()), int(xs.max()) + 1
    return rgb[top:bottom, left:right], alpha[top:bottom, left:right]


def fit(rgb: np.ndarray, alpha: np.ndarray) -> Image.Image:
    """128x128 캔버스에 비율을 지켜 앉힌다(가로 가운데, 발밑 정렬)."""
    h, w = alpha.shape
    scale = TARGET_HEIGHT / h
    new_w = max(1, int(round(w * scale)))
    new_h = max(1, int(round(h * scale)))
    if new_w > CANVAS - 4:  # 가로가 넘치면 가로 기준으로 다시 맞춘다.
        scale = (CANVAS - 4) / w
        new_w = CANVAS - 4
        new_h = max(1, int(round(h * scale)))

    # 반투명 픽셀의 색이 어두워지지 않도록 알파를 곱한 상태로 줄인다.
    premultiplied = np.dstack([rgb * alpha[:, :, None], alpha * 255.0])
    small = np.array(
        Image.fromarray(premultiplied.clip(0, 255).astype(np.uint8), "RGBA").resize(
            (new_w, new_h), Image.LANCZOS
        )
    ).astype(np.float32)
    a = small[:, :, 3:4] / 255.0
    small[:, :, :3] = np.where(a > 0.02, small[:, :, :3] / np.maximum(a, 1e-3), 0)
    small = small.clip(0, 255)

    # 도트 느낌을 위해 가장자리 알파를 정리한다(반투명 테두리 = 계단).
    a = small[:, :, 3]
    a = np.where(a >= 110, 255.0, np.where(a <= 40, 0.0, a))
    small[:, :, 3] = a

    canvas = np.zeros((CANVAS, CANVAS, 4), np.float32)
    x = (CANVAS - new_w) // 2
    y = CANVAS - 4 - new_h
    canvas[y : y + new_h, x : x + new_w] = small
    return Image.fromarray(canvas.astype(np.uint8), "RGBA")


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    sheet = np.array(Image.open(SOURCE).convert("RGB"))
    for sect, x0, x1 in SECTS:
        rgb, alpha = extract(sheet, x0, x1)
        sprite = fit(rgb, alpha)
        path = os.path.join(OUT_DIR, f"sect-{sect}.png")
        sprite.save(path)
        print(f"{sect:8s} {alpha.shape[1]}x{alpha.shape[0]} → {path}")


if __name__ == "__main__":
    main()
