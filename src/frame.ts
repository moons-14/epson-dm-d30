import { COLUMNS, ROWS, SCREEN_HEIGHT, SCREEN_WIDTH, type Canvas } from "./canvas.ts";
import { cmd, concat } from "./commands.ts";

/** 画面に出ている各セルのグリフ（差分検出用のキー）。左上から行優先で並ぶ。 */
export type FrameState = readonly string[];

/** 描画に使う外字コードの先頭。0x21〜0x48 の 40 個を使い回す。 */
const FIRST_CODE = 0x21;

/**
 * キャンバスを表示するためのバイト列を作る。
 * 8×16 ドットの外字を定義して並べる方式で、`previous` と同じセルは送らない。
 * 送るものが無ければ `bytes` は空になる。
 */
export function encodeFrame(canvas: Canvas, previous?: FrameState): { bytes: Uint8Array; state: FrameState } {
  if (canvas.width !== SCREEN_WIDTH || canvas.height !== SCREEN_HEIGHT) {
    throw new RangeError(`キャンバスは ${SCREEN_WIDTH}×${SCREEN_HEIGHT} で作成してください`);
  }
  const state: string[] = [];
  const changed: { column: number; row: number; glyph: Uint8Array }[] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      const glyph = canvas.cellGlyph(column, row);
      const key = String.fromCharCode(...glyph);
      state.push(key);
      if (previous?.[row * COLUMNS + column] !== key) changed.push({ column, row, glyph });
    }
  }
  if (changed.length === 0) return { bytes: new Uint8Array(0), state };

  const parts: Uint8Array[] = [
    cmd.defineChars(FIRST_CODE, changed.map((cell) => cell.glyph)),
    cmd.userDefinedChars(true),
    cmd.displayMode("overwrite"),
  ];
  changed.forEach((cell, i) => {
    const before = changed[i - 1];
    // 同じ行で隣り合うセルはカーソルが自動で進むので移動を省く
    if (!before || before.row !== cell.row || before.column + 1 !== cell.column) {
      parts.push(cmd.moveTo(cell.column + 1, cell.row + 1));
    }
    parts.push(Uint8Array.of(FIRST_CODE + i));
  });
  // 外字を解除しておかないと、以降の文字表示が絵の断片になる（表示済みのドットは変わらない）
  parts.push(cmd.userDefinedChars(false));
  return { bytes: concat(...parts), state };
}
