/** DM-D30 の画面サイズ（ドット）。8×16 ドットのセルが 20 桁 × 2 行並ぶ。 */
export const SCREEN_WIDTH = 160;
export const SCREEN_HEIGHT = 32;
export const CELL_WIDTH = 8;
export const CELL_HEIGHT = 16;
/** 半角文字での桁数と行数。 */
export const COLUMNS = SCREEN_WIDTH / CELL_WIDTH;
export const ROWS = SCREEN_HEIGHT / CELL_HEIGHT;

/** 1 ドット 1 ビット（0/1）のモノクロ描画バッファ。 */
export class Canvas {
  readonly pixels: Uint8Array;

  constructor(readonly width = SCREEN_WIDTH, readonly height = SCREEN_HEIGHT) {
    this.pixels = new Uint8Array(width * height);
  }

  /**
   * RGBA 画像（`ImageData` 相当）から作る。輝度が `threshold` 以上のドットを点灯にする。
   * 画像は左上を基準にそのまま切り出す（拡大縮小はしない）。
   */
  static fromRGBA(
    data: ArrayLike<number>,
    width: number,
    height: number,
    options: { threshold?: number; invert?: boolean } = {},
  ): Canvas {
    const canvas = new Canvas();
    const threshold = options.threshold ?? 128;
    for (let y = 0; y < Math.min(height, canvas.height); y++) {
      for (let x = 0; x < Math.min(width, canvas.width); x++) {
        const i = (y * width + x) * 4;
        const alpha = (data[i + 3] ?? 255) / 255;
        const luma = (0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!) * alpha;
        canvas.set(x, y, luma >= threshold !== !!options.invert);
      }
    }
    return canvas;
  }

  get(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height && this.pixels[y * this.width + x] === 1;
  }

  /** 範囲外は無視する。 */
  set(x: number, y: number, on = true): this {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && y >= 0 && x < this.width && y < this.height) this.pixels[y * this.width + x] = on ? 1 : 0;
    return this;
  }

  clear(on = false): this {
    this.pixels.fill(on ? 1 : 0);
    return this;
  }

  invert(): this {
    for (let i = 0; i < this.pixels.length; i++) this.pixels[i] = this.pixels[i] ? 0 : 1;
    return this;
  }

  line(x0: number, y0: number, x1: number, y1: number, on = true): this {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, on);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
    return this;
  }

  rect(x: number, y: number, w: number, h: number, on = true): this {
    if (w <= 0 || h <= 0) return this;
    return this.line(x, y, x + w - 1, y, on)
      .line(x, y + h - 1, x + w - 1, y + h - 1, on)
      .line(x, y, x, y + h - 1, on)
      .line(x + w - 1, y, x + w - 1, y + h - 1, on);
  }

  fillRect(x: number, y: number, w: number, h: number, on = true): this {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, on);
    return this;
  }

  circle(cx: number, cy: number, r: number, on = true): this {
    let x = Math.round(r);
    let y = 0;
    let err = 1 - x;
    while (x >= y) {
      for (const [a, b] of [[x, y], [y, x], [-x, y], [-y, x], [x, -y], [y, -x], [-x, -y], [-y, -x]] as const) {
        this.set(cx + a, cy + b, on);
      }
      y++;
      if (err < 0) err += 2 * y + 1;
      else { x--; err += 2 * (y - x) + 1; }
    }
    return this;
  }

  fillCircle(cx: number, cy: number, r: number, on = true): this {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) this.set(cx + x, cy + y, on);
    return this;
  }

  /** 別のキャンバスを (x, y) に貼る。`transparent` なら消灯ドットは上書きしない。 */
  blit(source: Canvas, x = 0, y = 0, transparent = false): this {
    for (let j = 0; j < source.height; j++) {
      for (let i = 0; i < source.width; i++) {
        const on = source.pixels[j * source.width + i] === 1;
        if (on || !transparent) this.set(x + i, y + j, on);
      }
    }
    return this;
  }

  /** セル (column, row)（0 始まり）の 8×16 ドットを外字グリフ（16 バイト）にする。 */
  cellGlyph(column: number, row: number): Uint8Array {
    const out = new Uint8Array(16);
    for (let x = 0; x < CELL_WIDTH; x++) {
      for (let y = 0; y < CELL_HEIGHT; y++) {
        if (this.get(column * CELL_WIDTH + x, row * CELL_HEIGHT + y)) out[x * 2 + (y >> 3)]! |= 0x80 >> (y & 7);
      }
    }
    return out;
  }
}
