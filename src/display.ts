import { COLUMNS, ROWS, type Canvas } from "./canvas.ts";
import { cmd, concat, parseMemorySwitchReply, type DisplayMode } from "./commands.ts";
import { encodeKatakana, encodeShiftJis, isShiftJisLead, type Encoder } from "./encoding.ts";
import { encodeFrame, type FrameState } from "./frame.ts";
import type { Transport } from "./transport.ts";

export type Align = "left" | "center" | "right";
type Bytes = Uint8Array | readonly number[];

export interface DisplayOptions {
  /** 漢字モード（Shift_JIS）を使う。全角文字は 2 桁ぶん。既定 false（ASCII + 半角カナ）。 */
  kanji?: boolean;
  /** 文字列→バイト列の変換。既定は `kanji` に応じて Shift_JIS か ASCII + 半角カナ。 */
  encoder?: Encoder;
}

/**
 * DM-D30 の高レベル API。
 * 各メソッドは送信完了で解決する Promise を返す。await しなくても呼んだ順に送られる。
 */
export class Display {
  /** 1 行の桁数（半角）。 */
  readonly columns = COLUMNS;
  readonly rows = ROWS;
  readonly kanji: boolean;
  private readonly encoder: Encoder;
  private queue: Promise<void> = Promise.resolve();
  /** 直前の `draw` で画面に出したセル。文字などを送ったら画面と食い違うので捨てる。 */
  private frame: FrameState | undefined;
  private readonly timers = new Set<ReturnType<typeof setInterval>>();

  constructor(readonly transport: Transport, options: DisplayOptions = {}) {
    this.kanji = options.kanji ?? false;
    this.encoder = options.encoder ?? (this.kanji ? encodeShiftJis : encodeKatakana);
  }

  // ── 送信 ─────────────────────────────────────────────

  /** 任意のバイト列をそのまま送る。 */
  raw(...data: Bytes[]): Promise<void> {
    this.frame = undefined;
    return this.send(concat(...data));
  }

  private send(payload: Uint8Array): Promise<void> {
    const result = this.queue.then(() => this.transport.write(payload));
    // 1 回の失敗で以降の送信まで止めない
    this.queue = result.catch(() => {});
    return result;
  }

  /** 文字列をエンコードしたバイト列を返す（送信はしない）。 */
  encode(text: string): Uint8Array {
    return this.encoder(text);
  }

  /** 初期化し、半角カナ用コードテーブル（`kanji` 時は Shift_JIS の漢字モードも）を選ぶ。 */
  init(): Promise<void> {
    return this.raw(
      cmd.initialize(),
      cmd.internationalCharset(8), // 日本: 0x5C を ¥ として表示
      cmd.codeTable(1),
      ...(this.kanji ? [cmd.kanjiCodeSystem("shift_jis"), cmd.kanjiMode(true)] : []),
    );
  }

  /** 流している `marquee` を止め、送信待ちをすべて流し終えてから接続を閉じる。 */
  async close(): Promise<void> {
    for (const timer of this.timers) clearInterval(timer);
    this.timers.clear();
    await this.queue;
    await this.transport.close();
  }

  // ── 文字 ─────────────────────────────────────────────

  /** 現在のカーソル位置に文字列を書く。 */
  write(text: string): Promise<void> {
    return this.raw(this.encode(text));
  }

  /** 指定位置（1 始まり）へ移動して文字列を書く。 */
  writeAt(column: number, row: number, text: string): Promise<void> {
    return this.raw(cmd.moveTo(column, row), this.encode(text));
  }

  /** 1 行まるごとを書き換える。余りは空白で埋め、長すぎる分は切り捨てる。 */
  line(row: number, text: string, align: Align = "left"): Promise<void> {
    const data = this.truncate(this.encode(text));
    const pad = this.columns - data.length;
    const left = align === "left" ? 0 : align === "right" ? pad : Math.floor(pad / 2);
    const padded = new Uint8Array(this.columns).fill(0x20);
    padded.set(data, left);
    // 最終桁に書くと次行へ進むので、スクロールしない上書きモードで書く
    return this.raw(cmd.displayMode("overwrite"), cmd.moveTo(1, row), padded);
  }

  /** 画面全体を行ごとの文字列で置き換える。 */
  async show(lines: readonly string[], align: Align = "left"): Promise<void> {
    await Promise.all(Array.from({ length: this.rows }, (_, i) => this.line(i + 1, lines[i] ?? "", align)));
  }

  /** 桁数に収まるよう切り詰める。全角文字（2 バイト）の途中では切らない。 */
  private truncate(data: Uint8Array): Uint8Array {
    let end = 0;
    while (end < data.length) {
      const width = this.kanji && isShiftJisLead(data[end]!) ? 2 : 1;
      if (end + width > this.columns) break;
      end += width;
    }
    return data.subarray(0, end);
  }

  /**
   * 1 行を右から左へ流す。行より長い文字列を見せたいとき用。
   * 返り値の関数を呼ぶか `close` すると止まる。
   */
  marquee(row: number, text: string, stepMs = 200): () => void {
    const loop = concat(new Uint8Array(this.columns).fill(0x20), this.encode(text));
    let offset = 0;
    const tick = () => {
      const visible = Uint8Array.from({ length: this.columns }, (_, i) => loop[(offset + i) % loop.length]!);
      offset = (offset + 1) % loop.length;
      this.raw(cmd.displayMode("overwrite"), cmd.moveTo(1, row), visible).catch(() => {});
    };
    tick();
    const timer = setInterval(tick, stepMs);
    this.timers.add(timer);
    return () => {
      clearInterval(timer);
      this.timers.delete(timer);
    };
  }

  // ── カーソル・消去 ───────────────────────────────────

  clear(): Promise<void> {
    return this.raw(cmd.clear());
  }

  /** 行を消去する。省略時はカーソルのある行。 */
  clearLine(row?: number): Promise<void> {
    return row == null ? this.raw(cmd.clearLine()) : this.raw(cmd.moveTo(1, row), cmd.clearLine());
  }

  moveTo(column: number, row: number): Promise<void> {
    return this.raw(cmd.moveTo(column, row));
  }

  home(): Promise<void> {
    return this.raw(cmd.home());
  }

  // ── 表示の状態 ───────────────────────────────────────

  /** 輝度 1（暗）〜4（明）。 */
  brightness(level: 1 | 2 | 3 | 4): Promise<void> {
    return this.raw(cmd.brightness(level));
  }

  cursor(visible: boolean): Promise<void> {
    return this.raw(cmd.cursor(visible));
  }

  /** 以降に書く文字を反転表示にする。 */
  reverse(enabled: boolean): Promise<void> {
    return this.raw(cmd.reverse(enabled));
  }

  /** 画面全体の点滅。`intervalMs` は 50ms 単位に丸める。0 で解除。 */
  blink(intervalMs: number): Promise<void> {
    return this.raw(cmd.blink(Math.min(254, Math.round(intervalMs / 50))));
  }

  /** 表示とバックライトを消す／戻す。消しても表示内容は保持される。 */
  power(on: boolean): Promise<void> {
    return this.raw(cmd.blink(on ? 0 : 255));
  }

  mode(mode: DisplayMode): Promise<void> {
    return this.raw(cmd.displayMode(mode));
  }

  /** 時刻を設定して下段に表示する。省略時は現在時刻。 */
  clock(date: Date = new Date()): Promise<void> {
    return this.raw(cmd.setTime(date.getHours(), date.getMinutes()));
  }

  // ── ウィンドウ ───────────────────────────────────────

  /**
   * ウィンドウ n(1〜4) を定義し、カーソルをその左上へ移す。
   * カーソルがウィンドウ内にある間、折り返し・消去・スクロール・`home` はその範囲内だけに作用する。
   * `moveTo` は常に画面全体の座標で、ウィンドウの外へ出ると通常の動作に戻る。
   * 複数のウィンドウを同時に置ける。`releaseWindow` で解除。
   */
  window(n: number, x1: number, y1: number, x2: number, y2: number): Promise<void> {
    return this.raw(cmd.defineWindow(n, x1, y1, x2, y2), cmd.moveTo(x1, y1));
  }

  releaseWindow(n: number): Promise<void> {
    return this.raw(cmd.releaseWindow(n));
  }

  // ── 描画 ─────────────────────────────────────────────

  /**
   * 160×32 ドットのキャンバスを画面に描く（全画面のビットマップ表示）。
   * 続けて呼ぶと変化したセルだけ送る。`full` で全セルを送り直す。
   * 文字表示と混在でき、描いたドットは上から文字を書くか消去するまで残る。
   */
  draw(canvas: Canvas, options: { full?: boolean } = {}): Promise<void> {
    const { bytes, state } = encodeFrame(canvas, options.full ? undefined : this.frame);
    const result = bytes.length > 0 ? this.send(bytes) : this.queue;
    this.frame = state;
    return result;
  }

  // ── マクロ ───────────────────────────────────────────

  /**
   * マクロ（本体に覚えさせるコマンド列、最大 2000 バイト）を定義する。
   * `runMacro` で本体側が単独で繰り返し再生する。何も渡さなければ定義を消す。
   */
  defineMacro(...data: Bytes[]): Promise<void> {
    const body = concat(...data);
    if (body.length > 2000) throw new RangeError("マクロは 2000 バイトまでです");
    // 定義開始の直後に終了を送ると既存の定義が消える
    return this.raw(cmd.macroToggle(), body, cmd.macroToggle());
  }

  /**
   * 定義済みマクロを繰り返し再生する。次に何かデータを送ると止まる。
   * `charIntervalMs` は 1 文字ごとの待ち（20ms 単位）、`repeatIntervalMs` は繰り返しの間の待ち（50ms 単位）。
   */
  runMacro(charIntervalMs = 0, repeatIntervalMs = 0): Promise<void> {
    const units = (ms: number, unit: number) => Math.min(255, Math.round(ms / unit));
    return this.raw(cmd.macroRun(units(charIntervalMs, 20), units(repeatIntervalMs, 50)));
  }

  // ── 本体 ─────────────────────────────────────────────

  /**
   * 本体のメモリースイッチ n(9〜15) を読み出す。
   * 9=無通信時の消灯までの分数, 10=既定コードページ, 11=既定の国際文字セット,
   * 12=既定の輝度, 14=カーソル表示, 15=表示番号。
   */
  async readMemorySwitch(n: number): Promise<number> {
    if (!this.transport.read) throw new Error("このトランスポートは読み取りに対応していません");
    await this.raw(cmd.memorySwitchRead(n));
    const received: number[] = [];
    const deadline = Date.now() + 1000;
    while (Date.now() < deadline) {
      received.push(...(await this.transport.read(64, 200)));
      const value = parseMemorySwitchReply(received);
      if (value !== undefined) return value;
    }
    throw new Error("メモリースイッチの応答がありません");
  }

  /** セルフテスト（デモ表示が 1 分以上続き、その間は送ったデータが表示されない）。 */
  selfTest(): Promise<void> {
    return this.raw(cmd.selfTest());
  }
}
