# /// script
# requires-python = ">=3.12"
# dependencies = [
#   "numpy==2.5.5",
#   "pillow==13.0.0",
#   "scipy==1.18.1",
# ]
# ///
"""Letters three OpenMantra pages in Chinese and three in Korean, for the playground.

The Chinese text is the dataset's own translation, set in vertical columns as Taiwanese editions
set it. The Korean text is Yomi's translation, set in horizontal lines as Korean editions set it.
Each Japanese text box is painted over, and a closed bubble is cleared whole.

Writes the pages to apps/web/public/samples/other and their reference text to
apps/web/src/playground/lettered-text.json.

Usage: uv run apps/web/scripts/letter-samples.py <download directory>
"""

import json
import math
import sys
import urllib.request
from collections.abc import Sequence
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from PIL.ImageFont import FreeTypeFont
from scipy import ndimage

OPEN_MANTRA = "https://raw.githubusercontent.com/mantra-inc/open-mantra-dataset/59341ad922284a8be219b7784feb5a79779a1447"
NOTO_CJK = "https://github.com/notofonts/noto-cjk/raw/f8d157532fbfaeda587e826d4cd5b21a49186f7c/Sans/OTF"
FONTS = {
    "zh": f"{NOTO_CJK}/TraditionalChinese/NotoSansCJKtc-Bold.otf",
    "ko": f"{NOTO_CJK}/Korean/NotoSansCJKkr-Bold.otf",
}
PAGES = [
    ("tojime_no_siora", "006", "zh"),
    ("tojime_no_siora", "007", "zh"),
    ("tojime_no_siora", "008", "zh"),
    ("balloon_dream", "007", "ko"),
    ("balloon_dream", "008", "ko"),
    ("balloon_dream", "009", "ko"),
]

KOREAN = {
    "balloon_dream/007": [
        "다시 소개할게요!", "부장 소노야마 미즈키예요!", "선생님께 들었어요. 아이카와 씨 맞죠?",
        "이번에 잘 부탁드려요", "아, 아뇨", "저야말로!?", "뭐야 얘...", "다른 부원은 없는 거야!?",
        "바로 본론으로 들어갈게요...", "집에 가고 싶다~", "짜잔!!", "풍선으로",
        "카메라를 우주에 올려 보내는 거예요!!", "카메라를?", "풍선으로",
    ],
    "balloon_dream/008": [
        "전에 TV에서 봤거든요!", "풍선에 매단 카메라가 둥실둥실 우주로 올라가서...",
        "풍선이 터지면 낙하산으로 떨어지고...", "카메라를 회수하면 지구 사진이 찍혀 있는 거예요!",
        "그렇죠? 엄청 두근거리지 않아요?", "뭐?", "조금 도와주라더니 이게 뭐야, 그 멍청한 선생!!",
        "귀찮은 녀석을 떠넘기다니...!!", "?", "그리고...", "그래서 풍선이 많이 필요해요!",
        "아이카와 씨도 잔뜩 불어 주세요!", "저기 말이야",
    ],
    "balloon_dream/009": [
        "그냥 공기만 넣은 풍선은 아무리 모아도 안 뜬다고!!", "읍...", "이 녀석 완전 바보네", "......?",
        "뭘 멍하니 있어!?", "헬륨을 넣어야 풍선이 뜨지!!", "애초에 왜 일회용 카메라인데!", "앗",
        "싸길래...", "우주에서 필름 감고 셔터 누를 생각이야!?", "참 나",
        "원리적으로는 가능할지도 모르지만...", "지구 사진 같은 건 인터넷에 널렸잖아",
        "굳이 직접 안 찍어도...", "아아", "그건 말이죠...",
    ],
}

# Japanese the dataset left without a text box, as x, y, width, height.
UNANNOTATED = {"tojime_no_siora/007": [(330, 25, 50, 175)]}

# Two columns of one Japanese bubble that Korean writes as one line.
JOINS = {"balloon_dream/007": [(11, 12)]}

VERTICAL_FORMS = {
    "，": "︐", "、": "︑", "。": "︒", "：": "︓", "；": "︔", "！": "︕", "？": "︖", "…": "︙",
    "—": "︱", "-": "︱", "（": "︵", "）": "︶", "「": "﹁", "」": "﹂", "·": "・",
}
WHITE = 200

type Box = tuple[int, int, int, int]
type Region = tuple[int, int, int, int]
type Color = tuple[int, int, int]
type Line = dict[str, str]


def download(url: str, path: Path) -> Path:
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(url, path)
    return path


def erase(gray: np.ndarray, rgb: np.ndarray, box: Box) -> int:
    x, y, w, h = box
    x1, y1, x2, y2 = max(0, x - 3), max(0, y - 3), x + w + 3, y + h + 3
    ring = np.concatenate([gray[y1, x1:x2], gray[y2 - 1, x1:x2], gray[y1:y2, x1], gray[y1:y2, x2 - 1]])
    fill = 255 if np.percentile(ring, 70) > WHITE else int(np.median(ring))
    gray[y1:y2, x1:x2] = fill
    rgb[y1:y2, x1:x2] = fill
    return fill


def bubbles(gray: np.ndarray, boxes: Sequence[Box]) -> dict[int, tuple[list[int], Region, np.ndarray]]:
    """Maps each closed bubble's label to the texts inside it; an open area is not a bubble."""
    labels, _ = ndimage.label(gray > WHITE)
    owners = {}
    for index, (x, y, w, h) in enumerate(boxes):
        owners.setdefault(labels[y + h // 2, x + w // 2], []).append(index)
    closed = {}
    for label, indices in owners.items():
        if not label:
            continue
        ys, xs = np.nonzero(labels == label)
        bounds = (xs.min(), ys.min(), xs.max(), ys.max())
        touches_edge = bounds[0] == 0 or bounds[1] == 0 or bounds[2] == gray.shape[1] - 1 or bounds[3] == gray.shape[0] - 1
        text_area = sum(boxes[i][2] * boxes[i][3] for i in indices)
        if not touches_edge and (bounds[2] - bounds[0]) * (bounds[3] - bounds[1]) < 8 * text_area:
            closed[label] = (indices, bounds, labels == label)
    return closed


def union(regions: Sequence[Sequence[float]]) -> Region:
    x1, y1, x2, y2 = (f(values) for f, values in zip((min, min, max, max), zip(*regions)))
    return (int(x1), int(y1), int(x2), int(y2))


def box_region(box: Box) -> Region:
    x, y, w, h = box
    return (x, y, x + w, y + h)


def text_groups(gray: np.ndarray, rgb: np.ndarray, boxes: Sequence[Box]) -> list[tuple[list[int], Region]]:
    """Clears each closed bubble and returns the texts to set together, with the area they use."""
    groups = []
    grouped = set()
    for indices, (bx1, by1, bx2, by2), mask in bubbles(gray, boxes).values():
        inside = ndimage.binary_fill_holes(mask)
        gray[inside] = 255
        rgb[inside] = 255
        mx, my = 0.16 * (bx2 - bx1), 0.16 * (by2 - by1)
        texts = union([box_region(boxes[i]) for i in indices])
        grown = tuple(int(v) for v in union([texts, (bx1 + mx, by1 + my, bx2 - mx, by2 - my)]))
        if (gray[grown[1]:grown[3], grown[0]:grown[2]] > WHITE).mean() >= 0.985:
            groups.append((indices, grown))
            grouped.update(indices)
    groups += [([i], box_region(box)) for i, box in enumerate(boxes) if i not in grouped]
    return sorted(groups, key=lambda group: group[0][0])


def wrap(text: str, font: FreeTypeFont, width: float, split_words: bool) -> list[str] | None:
    lines, line = [], ""
    for word in text.split(" "):
        candidate = f"{line} {word}" if line else word
        if font.getlength(candidate) <= width:
            line = candidate
            continue
        if line:
            lines.append(line)
        line = ""
        if font.getlength(word) <= width:
            line = word
            continue
        if not split_words:
            return None
        for char in word:
            if font.getlength(line + char) > width and line:
                lines.append(line)
                line = ""
            line += char
    if line:
        lines.append(line)
    return lines


def draw_horizontal(draw: ImageDraw.ImageDraw, text: str, region: Region, font_path: str, color: Color) -> None:
    x1, y1, x2, y2 = region
    width, height = x2 - x1, y2 - y1

    def largest(split_words: bool) -> tuple[int, FreeTypeFont, list[str]]:
        for size in range(40, 9, -1):
            font = ImageFont.truetype(font_path, size)
            lines = wrap(text, font, width, split_words)
            if lines and len(lines) * size * 1.2 <= height:
                return size, font, lines
        raise ValueError(f"{text} does not fit {region}")

    try:
        whole = largest(False)
    except ValueError:
        whole = None
    split = largest(True)
    size, font, lines = whole if whole and whole[0] >= 0.75 * split[0] else split
    step = size * 1.2
    top = y1 + (height - len(lines) * step) / 2
    for i, line in enumerate(lines):
        draw.text((x1 + (width - font.getlength(line)) / 2, top + i * step), line, font=font, fill=color)


def draw_vertical(draw: ImageDraw.ImageDraw, text: str, region: Region, font_path: str, color: Color) -> None:
    chars = [VERTICAL_FORMS.get(c, c) for c in text.replace("...", "…").replace(" ", "")]
    x1, y1, x2, y2 = region
    width, height = x2 - x1, y2 - y1
    for size in range(40, 9, -1):
        per_column = min(len(chars), max(1, math.floor(height / (size * 1.05))))
        columns = math.ceil(len(chars) / per_column)
        if columns * size * 1.25 <= width:
            break
    font = ImageFont.truetype(font_path, size)
    right = x1 + (width + columns * size * 1.25) / 2
    top = y1 + (height - per_column * size * 1.05) / 2
    for i, char in enumerate(chars):
        column, row = divmod(i, per_column)
        x = right - (column + 1) * size * 1.25 + size * 0.125
        draw.text((x, top + row * size * 1.05), char, font=font, fill=color)


def letter(downloads: Path, annotation: dict, book: str, number: str, language: str) -> tuple[Image.Image, list[Line]]:
    key = f"{book}/{number}"
    page = next(p for p in annotation[book]["pages"] if p["image_paths"]["ja"] == f"images/{book}/ja/{number}.jpg")
    texts = page["text"]
    lines = KOREAN[key] if language == "ko" else [text["text_zh"] for text in texts]
    if len(lines) != len(texts):
        raise ValueError(f"{key} has {len(texts)} texts and {len(lines)} translations")
    image = Image.open(download(f"{OPEN_MANTRA}/images/{book}/ja/{number}.jpg", downloads / f"{book}-{number}.jpg"))
    rgb = np.array(image.convert("RGB"))
    gray = np.array(image.convert("L"))
    boxes = [(text["x"], text["y"], text["w"], text["h"]) for text in texts]
    fills = [erase(gray, rgb, box) for box in boxes + UNANNOTATED.get(key, [])]
    groups = text_groups(gray, rgb, boxes)
    for first, second in JOINS.get(key, []):
        a = next(group for group in groups if group[0] == [first])
        b = next(group for group in groups if group[0] == [second])
        groups.remove(b)
        groups[groups.index(a)] = ([first, second], union([a[1], b[1]]))

    result = Image.fromarray(rgb)
    draw = ImageDraw.Draw(result)
    font = str(download(FONTS[language], downloads / Path(FONTS[language]).name))
    reference = []
    for indices, region in groups:
        together = language == "ko" or len(indices) == 1
        for members, area in [(indices, region)] if together else [([i], box_region(boxes[i])) for i in indices]:
            line = " ".join(lines[i] for i in members)
            color = (0, 0, 0) if fills[members[0]] > 128 else (255, 255, 255)
            (draw_horizontal if language == "ko" else draw_vertical)(draw, line, area, font, color)
            reference.append({"source": line, "en": " ".join(texts[i]["text_en"].strip() for i in members)})
    return result, reference


def main() -> None:
    downloads = Path(sys.argv[1])
    web = Path(__file__).resolve().parent.parent
    annotation = {
        book["book_title"]: book
        for book in json.loads(download(f"{OPEN_MANTRA}/annotation.json", downloads / "annotation.json").read_text())
    }
    references = {}
    for book, number, language in PAGES:
        image, reference = letter(downloads, annotation, book, number, language)
        sample = f"openmantra-{book}-{number}-{language}"
        image.save(web / "public/samples/other" / f"{sample}.jpg", quality=90)
        references[sample] = reference
    path = web / "src/playground/lettered-text.json"
    path.write_text(json.dumps(references, ensure_ascii=False, indent="\t") + "\n")


main()
