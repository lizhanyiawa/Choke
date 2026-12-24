"""把品牌横版标识（深底版）转成终端用的半块字符画，写到 scripts/dev-logo.mjs。

用法：
    python make-terminal-logo.py [列数]            默认 90 列
    python make-terminal-logo.py 90 --preview x.png 同时导出一张放大的预览图

原理：PyMuPDF 把 SVG 渲染成带透明度的位图 -> 8 倍超采样缩到「列数 x 2 倍行数」的像素格 ->
每个字符格用 ▀ / ▄ / █ 表示上下两个像素，前景色 / 背景色用 24 位真彩色。
边缘像素按覆盖率与深底基准色做伽马校正混合并量化到有限档位，避免硬二值截断造成的锯齿与凹坑；
低覆盖率像素保持透明（空格），多色交界像素按子像素面积加权平均，保持色彩过渡自然。
"""

import json
import pathlib
import sys

import fitz  # PyMuPDF
from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE / "choke-lockup-horizontal-light.svg"
OUT = HERE.parent.parent / "scripts" / "dev-logo.mjs"

SUPERSAMPLE = 8
# 深底终端基准色（与 Windows Terminal / 常见深色主题接近）
BG_BASE = (12, 12, 14)
# 覆盖率低于此值视为完全透明（输出空格，不铺底色）
TRANSPARENT_CUTOFF = 0.12
# 覆盖率高于此值直接输出纯品牌色
SOLID_CUTOFF = 0.92
# 中间过渡覆盖率量化档数（控制 ANSI 序列长度同时消除锯齿）
COV_LEVELS = 6


def srgb_to_linear(c: float) -> float:
    x = c / 255.0
    return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4


def linear_to_srgb(x: float) -> int:
    x = max(0.0, min(1.0, x))
    s = 12.92 * x if x <= 0.0031308 else 1.055 * (x ** (1.0 / 2.4)) - 0.055
    return int(round(s * 255.0))


def blend_over_bg(fg_lin: tuple[float, float, float], cov: float) -> tuple[int, int, int]:
    """在线性光空间按覆盖率 cov 把前景色混合到 BG_BASE 上。"""
    return tuple(
        linear_to_srgb(fg_lin[i] * cov + srgb_to_linear(BG_BASE[i]) * (1.0 - cov))
        for i in range(3)
    )


def quantize_cov(cov: float) -> float:
    if cov >= SOLID_CUTOFF:
        return 1.0
    t = (cov - TRANSPARENT_CUTOFF) / (SOLID_CUTOFF - TRANSPARENT_CUTOFF)
    step = round(t * COV_LEVELS)
    if step <= 0:
        return 0.0
    if step >= COV_LEVELS:
        return 1.0
    return TRANSPARENT_CUTOFF + (step / COV_LEVELS) * (SOLID_CUTOFF - TRANSPARENT_CUTOFF)


def render(cols: int):
    doc = fitz.open(str(SRC))
    page = doc[0]
    zoom = cols * SUPERSAMPLE / page.rect.width
    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=True)
    return Image.frombytes("RGBA", (pix.width, pix.height), pix.samples)


def find_best_vshift(image: Image.Image) -> int:
    """微调垂直偏移（0..SUPERSAMPLE-1），让水平主笔画尽量对齐字符行边界，减少半块截断不均。"""
    alpha = image.split()[3]
    w, h = alpha.size
    px = alpha.load()
    row_cov = []
    for y in range(h):
        total = 0
        for x in range(w):
            total += px[x, y]
        row_cov.append(total / (255.0 * w))

    best_shift = 0
    best_score = -1.0
    # 边界处相邻像素行覆盖率变化越剧烈，说明边界越锐利、对齐越好
    cell_h = SUPERSAMPLE * 2
    for shift in range(SUPERSAMPLE):
        score = 0.0
        for y in range(shift, h - 1, cell_h):
            if y > 0:
                score += abs(row_cov[y] - row_cov[y - 1])
            mid = y + SUPERSAMPLE
            if 0 < mid < h:
                score += abs(row_cov[mid] - row_cov[mid - 1])
        if score > best_score:
            best_score = score
            best_shift = shift
    return best_shift


def to_grid(image: Image.Image):
    """超采样图 -> 抗锯齿像素格：每格为 None（透明）或混合后的 24 位 RGB。"""
    shift = find_best_vshift(image)
    if shift > 0:
        padded = Image.new("RGBA", (image.width, image.height + shift), (0, 0, 0, 0))
        padded.paste(image, (0, shift))
        image = padded

    cols = image.width // SUPERSAMPLE
    rows = -(-image.height // SUPERSAMPLE)
    if rows % 2:
        rows += 1  # 两个像素行合成一个字符行，补成偶数

    pixels = image.load()
    grid = []
    for gy in range(rows):
        row = []
        for gx in range(cols):
            weight_sum = 0.0
            lin_sum = [0.0, 0.0, 0.0]
            sample_count = 0
            for dy in range(SUPERSAMPLE):
                y = gy * SUPERSAMPLE + dy
                for dx in range(SUPERSAMPLE):
                    x = gx * SUPERSAMPLE + dx
                    sample_count += 1
                    if x >= image.width or y >= image.height:
                        continue
                    r, g, b, a = pixels[x, y]
                    if a == 0:
                        continue
                    w = a / 255.0
                    weight_sum += w
                    # 按不透明子像素面积在线性光空间加权平均
                    lin_sum[0] += srgb_to_linear(r) * w
                    lin_sum[1] += srgb_to_linear(g) * w
                    lin_sum[2] += srgb_to_linear(b) * w

            cov = weight_sum / sample_count if sample_count else 0.0
            if cov < TRANSPARENT_CUTOFF or weight_sum <= 0:
                row.append(None)
                continue

            qcov = quantize_cov(cov)
            if qcov <= 0.0:
                row.append(None)
                continue

            fg_lin = (
                lin_sum[0] / weight_sum,
                lin_sum[1] / weight_sum,
                lin_sum[2] / weight_sum,
            )
            if qcov >= 1.0:
                row.append(tuple(linear_to_srgb(v) for v in fg_lin))
            else:
                row.append(blend_over_bg(fg_lin, qcov))
        grid.append(row)
    return grid


def encode(grid):
    lines = []
    for y in range(0, len(grid), 2):
        out, fg, bg = [], None, None

        def set_color(new_fg, new_bg):
            nonlocal fg, bg
            if new_fg != fg:
                out.append("\x1b[39m" if new_fg is None else "\x1b[38;2;%d;%d;%dm" % new_fg)
                fg = new_fg
            if new_bg != bg:
                out.append("\x1b[49m" if new_bg is None else "\x1b[48;2;%d;%d;%dm" % new_bg)
                bg = new_bg

        for x in range(len(grid[y])):
            top, bottom = grid[y][x], grid[y + 1][x]
            if top is None and bottom is None:
                set_color(None, None)
                out.append(" ")
            elif bottom is None:
                set_color(top, None)
                out.append("\u2580")
            elif top is None:
                set_color(bottom, None)
                out.append("\u2584")
            elif top == bottom:
                set_color(top, None)
                out.append("\u2588")
            else:
                set_color(top, bottom)
                out.append("\u2580")
        out.append("\x1b[0m")
        lines.append("".join(out))
    return lines


def preview(grid, path: str, scale: int = 10):
    height, width = len(grid), len(grid[0])
    img = Image.new("RGB", (width * scale, height * scale), BG_BASE)
    for y, row in enumerate(grid):
        for x, color in enumerate(row):
            if color:
                img.paste(color, (x * scale, y * scale, (x + 1) * scale, (y + 1) * scale))
    img.save(path)


def main():
    args = list(sys.argv[1:])
    preview_path = None
    if "--preview" in args:
        index = args.index("--preview")
        preview_path = args[index + 1]
        del args[index : index + 2]
    cols = int(args[0]) if args else 90

    grid = to_grid(render(cols))
    rows = encode(grid)

    header = (
        "// 由 Design/brand/make-terminal-logo.py 生成，不要手改。\n"
        "// 品牌横版标识（深底版）的 24 位真彩色半块字符画。\n"
    )
    body = "export const LOGO_WIDTH = %d\nexport const LOGO_ROWS = %s\n" % (
        cols,
        json.dumps(rows, indent=2),
    )
    OUT.write_text(header + body, encoding="utf-8")
    print("grid: %d cols x %d px rows -> %d text rows" % (cols, len(grid), len(rows)))
    print("wrote", OUT)
    if preview_path:
        preview(grid, preview_path)
        print("preview", preview_path)


main()
