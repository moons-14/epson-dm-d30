/**
 * DM-D30 向け ESC/POS（カスタマーディスプレイ系）コマンドのバイト列ビルダー。
 * どれも副作用のない純粋関数で、`Uint8Array` を返す。
 */

const ESC = 0x1b;
const US = 0x1f;

function bytes(...values: number[]): Uint8Array {
  return Uint8Array.from(values);
}

function range(name: string, value: number, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} は ${min}〜${max} の整数で指定してください（指定値: ${value}）`);
  }
  return value;
}

/** 複数のバイト列を 1 つに連結する。 */
export function concat(...parts: (Uint8Array | readonly number[])[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

export type DisplayMode = "overwrite" | "vertical-scroll" | "horizontal-scroll";
export type Annunciator = "on" | "off";

export const cmd = {
  // ── 初期化 ───────────────────────────────────────────
  /** ESC @: 初期化（表示消去・設定を既定値へ）。 */
  initialize: () => bytes(ESC, 0x40),
  /** US @: セルフテストを実行。 */
  selfTest: () => bytes(US, 0x40),

  // ── カーソル移動 ─────────────────────────────────────
  /** BS: 1 桁左へ。 */
  cursorLeft: () => bytes(0x08),
  /** HT: 1 桁右へ。 */
  cursorRight: () => bytes(0x09),
  /** US LF: 1 行上へ。 */
  cursorUp: () => bytes(US, 0x0a),
  /** LF: 1 行下へ。 */
  cursorDown: () => bytes(0x0a),
  /** CR: 行の左端へ。 */
  lineStart: () => bytes(0x0d),
  /** US CR: 行の右端へ。 */
  lineEnd: () => bytes(US, 0x0d),
  /** HOM: 左上へ。 */
  home: () => bytes(0x0b),
  /** US B: 最下行の右端へ。 */
  bottom: () => bytes(US, 0x42),
  /** US $ x y: 指定位置へ（桁・行とも 1 始まり）。 */
  moveTo: (column: number, row: number) =>
    bytes(US, 0x24, range("column", column, 1, 20), range("row", row, 1, 2)),

  // ── 消去 ─────────────────────────────────────────────
  /** CLR: 画面（現在のウィンドウ）を消去。 */
  clear: () => bytes(0x0c),
  /** CAN: カーソル行を消去。 */
  clearLine: () => bytes(0x18),

  // ── 表示制御 ─────────────────────────────────────────
  /** US MD1/MD2/MD3: 上書き / 縦スクロール / 横スクロール。 */
  displayMode: (mode: DisplayMode) =>
    bytes(US, mode === "overwrite" ? 0x01 : mode === "vertical-scroll" ? 0x02 : 0x03),
  /** US X n: 輝度（1=20%, 2=40%, 3=60%, 4=100%）。 */
  brightness: (level: 1 | 2 | 3 | 4) => bytes(US, 0x58, range("level", level, 1, 4)),
  /** US E n: 画面点滅。n×50ms 間隔、0 で点滅解除（点灯）、255 で消灯。 */
  blink: (interval: number) => bytes(US, 0x45, range("interval", interval, 0, 255)),
  /** US C n: カーソル表示の ON/OFF。 */
  cursor: (visible: boolean) => bytes(US, 0x43, visible ? 1 : 0),
  /** US r n: 以降の文字の反転表示 ON/OFF。 */
  reverse: (enabled: boolean) => bytes(US, 0x72, enabled ? 1 : 0),

  // ── 時計 ─────────────────────────────────────────────
  /** US T h m: 時刻を設定して最下行に表示。 */
  setTime: (hour: number, minute: number) =>
    bytes(US, 0x54, range("hour", hour, 0, 23), range("minute", minute, 0, 59)),
  /** US U: 設定済みの時刻を表示。 */
  showTime: () => bytes(US, 0x55),

  // ── 文字セット ───────────────────────────────────────
  /** ESC t n: 文字コードテーブル（0=PC437, 1=カタカナ, 2=PC850, 16=WPC1252 など。0〜5, 11〜19, 30〜53）。 */
  codeTable: (n: number) => bytes(ESC, 0x74, range("n", n, 0, 255)),
  /** ESC R n: 国際文字セット（0=アメリカ, 8=日本 など。0〜17）。 */
  internationalCharset: (n: number) => bytes(ESC, 0x52, range("n", n, 0, 255)),

  // ── ウィンドウ ───────────────────────────────────────
  /** ESC W n 1 x1 y1 x2 y2: ウィンドウ n(1〜4) を定義して選択。 */
  defineWindow: (n: number, x1: number, y1: number, x2: number, y2: number) =>
    bytes(
      ESC, 0x57, range("n", n, 1, 4), 1,
      range("x1", x1, 1, 20), range("y1", y1, 1, 2),
      range("x2", x2, x1, 20), range("y2", y2, y1, 2),
    ),
  /** ESC W n 0: ウィンドウ n を解除。 */
  releaseWindow: (n: number) => bytes(ESC, 0x57, range("n", n, 1, 4), 0),

  // ── 外字 ─────────────────────────────────────────────
  /** ESC % n: 外字の使用 ON/OFF。 */
  userDefinedChars: (enabled: boolean) => bytes(ESC, 0x25, enabled ? 1 : 0),
  /**
   * ESC & 2 c1 c2 [8 d1…d16]…: `firstCode` から連続する文字コードに 8×16 ドットの外字を定義する。
   * 各グリフは 16 バイト: 左の列から順に 1 列 2 バイト（上 8 ドット・下 8 ドット、MSB が上）。
   * 定義は表示済みの画面には影響せず、以降に書いた文字にだけ使われる。
   */
  defineChars: (firstCode: number, glyphs: readonly Uint8Array[]) => {
    range("firstCode", firstCode, 0x20, 0x7e);
    if (glyphs.length === 0) throw new RangeError("glyphs が空です");
    const last = range("最後の文字コード", firstCode + glyphs.length - 1, 0x20, 0x7e);
    const out = new Uint8Array(5 + glyphs.length * 17);
    out.set([ESC, 0x26, 2, firstCode, last]);
    glyphs.forEach((g, i) => {
      if (g.length !== 16) throw new RangeError("グリフは 16 バイトで指定してください");
      out[5 + i * 17] = 8;
      out.set(g, 6 + i * 17);
    });
    return out;
  },
  /** ESC ? n: 外字の定義を取り消す。 */
  cancelChar: (code: number) => bytes(ESC, 0x3f, range("code", code, 0x20, 0x7e)),

  // ── マクロ ───────────────────────────────────────────
  /** US :: マクロ定義の開始／終了。 */
  macroToggle: () => bytes(US, 0x3a),
  /** US ^ n m: マクロ実行。文字間 n×20ms、繰り返し間 m×50ms の待ち。 */
  macroRun: (charInterval: number, repeatInterval: number) =>
    bytes(US, 0x5e, range("charInterval", charInterval, 0, 255), range("repeatInterval", repeatInterval, 0, 255)),

  // ── 漢字（日本語モデル） ─────────────────────────────
  /** US ( G fn96: 漢字モードの ON/OFF。 */
  kanjiMode: (enabled: boolean) => bytes(US, 0x28, 0x47, 2, 0, 0x60, enabled ? 1 : 0),
  /** US ( G fn97: 漢字コード体系（既定は JIS）。 */
  kanjiCodeSystem: (system: "jis" | "shift_jis") =>
    bytes(US, 0x28, 0x47, 2, 0, 0x61, system === "shift_jis" ? 1 : 0),

  // ── メモリースイッチ（本体設定） ──────────────────────
  /**
   * US ( E fn4: メモリースイッチ n(9〜15) の値を送信させる。
   * 応答は `57 24 [表示番号] 1F <'0'/'1' ×8（bit8→bit1）> 00`。
   */
  memorySwitchRead: (n: number) => bytes(US, 0x28, 0x45, 2, 0, 4, range("n", n, 9, 15)),
  /** US ( E fn4: メモリースイッチ n(9〜12, 14, 15) の値を画面に表示する。 */
  memorySwitchShow: (n: number) => bytes(US, 0x28, 0x45, 2, 0, 4, 100 + range("n", n, 9, 15)),

  // ── その他 ───────────────────────────────────────────
  /** US ( A: デバイス番号 `device`（0=全台）のディスプレイのコマンド受け付けを有効／無効にする。 */
  selectDevice: (enabled: boolean, device = 0) =>
    bytes(US, 0x28, 0x41, 3, 0, 0x30, enabled ? 0x31 : 0x30, range("device", device, 0, 255)),
} as const;

/**
 * 外字 1 文字ぶんのグリフを、見たままの文字列 16 行（各 8 文字）から作る。
 * 空白と `.` が消灯、それ以外が点灯。
 */
export function glyph(rows: readonly string[]): Uint8Array {
  if (rows.length !== 16) throw new RangeError("rows は 16 行で指定してください");
  const out = new Uint8Array(16);
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 16; y++) {
      const ch = rows[y]![x];
      if (ch !== undefined && ch !== " " && ch !== ".") out[x * 2 + (y >> 3)]! |= 0x80 >> (y & 7);
    }
  }
  return out;
}


/**
 * `cmd.memorySwitchRead` への応答（`57 24 [表示番号] 1F <'0'/'1' ×8> 00`）から値を取り出す。
 * まだ応答が揃っていなければ `undefined`、形式が違えば例外。
 */
export function parseMemorySwitchReply(received: ArrayLike<number>): number | undefined {
  const data = Array.from(received);
  const start = data.indexOf(0x57);
  const end = data.indexOf(0x00, start + 1);
  if (start < 0 || end < 0) return undefined;
  const separator = data.indexOf(US, start);
  const bits = String.fromCharCode(...data.slice(separator + 1, end));
  if (data[start + 1] !== 0x24 || separator < 0 || !/^[01]{8}$/.test(bits)) {
    const hex = data.map((b) => b.toString(16).padStart(2, "0")).join(" ");
    throw new Error(`メモリースイッチの応答を解釈できません: ${hex}`);
  }
  return parseInt(bits, 2);
}
