// 電気代表示（仮の値）。Ctrl+C で終了。--preview で実機なしに全画面を端末へ出力。
// 実際の値を出すときは、pageAt が返す canvas を 1 秒ごとに display.draw する。
//
// 1 画面の主役は 1 つ。今月の金額 → 今日の電気代と月末予想 → 24 時間の電力グラフ、の順に切り替える。
import { Canvas, openDisplay } from "../src/node.ts";

/** ある時点の電力（W） */
export interface PowerSample {
  rackWatts: number;
  otherWatts: number;
}

export interface PowerCost {
  /** 今月の電気代（円） */
  rackYen: number;
  otherYen: number;
  /** 今月の使用量の合計（kWh） */
  monthKwh: number;
  /** 今日の電気代（円） */
  todayYen: number;
  /** 現在の電力（W） */
  rackWatts: number;
  otherWatts: number;
  /** 現在の 1kWh あたりの単価（円） */
  yenPerKwh: number;
  /** 直近 24 時間の電力。等間隔で、古い順（最後が現在） */
  history: readonly PowerSample[];
  /** 値を最後に取得できた時刻 */
  updatedAt: Date;
}

// ── 字形 ──
type Font = Record<string, string>;
const labels: Font = {
  内: "....#.... ....#.... ######### #...#...# #...#...# #..#.#..# #.#...#.# #.......# #......##",
  外: "..#...#.. ..#...#.. .####.#.. .#..#.##. #...#.#.# .#.#..#.. ..#...#.. .#....#.. #.....#..",
  今: "....#.... ...#.#... ..#...#.. .#.....#. #..###..# ......... .#######. ......#.. ....##...",
  月: "..######. ..#....#. ..######. ..#....#. ..######. ..#....#. ..#....#. .#.....#. #.....##.",
  時: "###...#.. #.#.##### #.#...#.. ###.##### #.#....#. #.#.##### ###....#. .....#.#. ......##.",
  間: "####.#### #..#.#..# ####.#### #.......# #.#####.# #.#...#.# #.#####.# #.#...#.# #.#####.#",
  日: ".#######. .#.....#. .#.....#. .#.....#. .#######. .#.....#. .#.....#. .#.....#. .#######.",
  末: "....#.... ######### ....#.... .#######. ....#.... ...###... ..#.#.#.. ##..#..## ....#....",
  予: ".#######. ......#.. ..#..#... ...##.... ######### ....#...# ....#..#. ....#.... ..##.....",
  想: "..#..#### ######..# ..#..#### .###.#..# #.#..#### ......... #..#...#. #.#..#..# ..####...",
  電: ".#######. ....#.... ######### #.#.#.#.# ..##.##.. .#######. .#..#..#. .#######. ....#####",
  力: "...#..... ...#..... ########. ...#...#. ...#...#. ..#....#. ..#....#. .#....#.. #...##...",
  最: "..#####.. ..#...#.. ..#####.. ######### .###.###. .#.#...#. .###.#.#. .#.#..#.. ####.#.##",
  大: "....#.... ....#.... ######### ....#.... ....#.... ...#.#... ..#...#.. .#.....#. #.......#",
  更: "######### ....#.... .#######. .#..#..#. .#######. .#..#..#. .#######. ..##..... ##..#####",
  新: "..#...##. #####.#.. .#.#..#.. #####.### ..#...#.# #####.#.# .###..#.# #.#.#.#.# ..#..#..#",
  分: "..#...#.. ..#...#.. .#.....#. #.......# .######.. ...#..#.. ..#...#.. .#....#.. #...##...",
  前: "..#...#.. ...#.#... ######### ......... .###.#.#. .#.#.#.#. .###.#.#. .#.#...#. .#.#..##.",
};
const small: Font = {
  "0": ".###. #...# #..## #.#.# ##..# #...# .###.", "1": "..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.",
  "2": ".###. #...# ....# ...#. ..#.. .#... #####", "3": "##### ...#. ..#.. ...#. ....# #...# .###.",
  "4": "...#. ..##. .#.#. #..#. ##### ...#. ...#.", "5": "##### #.... ####. ....# ....# #...# .###.",
  "6": "..##. .#... #.... ####. #...# #...# .###.", "7": "##### ....# ...#. ..#.. .#... .#... .#...",
  "8": ".###. #...# #...# .###. #...# #...# .###.", "9": ".###. #...# #...# .#### ....# ...#. .##..",
  "¥": "#...# .#.#. ##### ..#.. ##### ..#.. ..#..", W: "#...# #...# #...# #.#.# #.#.# #.#.# .#.#.",
  k: "#... #... #..# #.#. ##.. #.#. #..#", ".": ". . . . . . #", ",": ". . . . . # #",
  "-": "... ... ... ### ... ... ...",
};
const tiny: Font = {
  "0": "### #.# #.# #.# ###", "1": ".#. ##. .#. .#. ###", "2": "### ..# ### #.. ###", "3": "### ..# ### ..# ###",
  "4": "#.# #.# ### ..# ..#", "5": "### #.. ### ..# ###", "6": "### #.. ### #.# ###", "7": "### ..# ..# .#. .#.",
  "8": "### #.# ### #.# ###", "9": "### #.# ### ..# ###", ".": ". . . . #", "-": "... ... ### ... ...", "¥": "#.# #.# .#. ### .#.",
  "/": "..# ..# .#. #.. #..", k: "#.. #.# ##. #.# #.#", h: "#.. #.. ##. #.# #.#", W: "#...# #...# #.#.# #.#.# .#.#.",
};

/** 下端 `bottom` にそろえて描き、右端の次の列を返す。 */
function text(canvas: Canvas, font: Font, value: string, x: number, bottom: number): number {
  for (const ch of value) {
    const rows = font[ch]!.split(" ");
    rows.forEach((row, j) => [...row].forEach((dot, i) => dot === "#" && canvas.set(x + i, bottom - rows.length + 1 + j)));
    x += rows[0]!.length + 1;
  }
  return x - 1;
}

/** 右端 `right`（この列は含まない）にそろえて描く。 */
function textRight(canvas: Canvas, font: Font, value: string, right: number, bottom: number) {
  text(canvas, font, value, right - text(new Canvas(), font, value, 0, bottom), bottom);
}

/** 7 セグメント風の数字。各桁は上・右上・右下・下・左下・左上・中央の順。 */
const segments = ["1111110", "0110000", "1101101", "1111001", "0110011", "1011011", "1011111", "1110010", "1111111", "1111011"];

/** 1 桁の幅・高さ・線の太さ */
type Size = readonly [w: number, h: number, t: number];
const LARGE: Size = [10, 19, 3];
/** 合計が 6 桁になったとき用に幅だけ詰めたもの */
const LARGE_NARROW: Size = [9, 19, 3];
const MEDIUM: Size = [7, 12, 2];

const yen = (value: number) => Math.round(value).toLocaleString("en-US");

/** 金額の幅。¥ は 6 桁以上では省く。 */
function amountWidth(value: string, [w, , t]: Size): number {
  return [...value].reduce((sum, ch) => sum + (ch === "," ? t + 1 : w + t - 1), 0) - (t - 1) + (value.length > 6 ? 0 : 7);
}

/** 小さな ¥ を添えた金額を、左端 `x`・下端 `bottom` に描く。 */
function amount(canvas: Canvas, value: string, x: number, bottom: number, size: Size) {
  const [w, h, t] = size;
  const top = bottom - h + 1, middle = Math.floor((h - t) / 2), half = Math.ceil(h / 2);
  const bars = [
    [0, 0, w, t], [w - t, 0, t, half], [w - t, h - half, t, half], [0, h - t, w, t],
    [0, h - half, t, half], [0, 0, t, half], [0, middle, w, t],
  ] as const;
  if (value.length <= 6) x = text(canvas, small, "¥", x, bottom) + 2;
  for (const ch of value) {
    if (ch === ",") {
      canvas.fillRect(x, bottom - t, t, t).fillRect(x, bottom, t - 1, 1);
      x += t + 1;
      continue;
    }
    bars.forEach(([bx, by, bw, bh], i) => segments[Number(ch)]![i] === "1" && canvas.fillRect(x + bx, top + by, bw, bh));
    // 四隅を線の太さに応じて落として丸める
    for (let i = 0; i < t - 1; i++)
      for (let j = 0; i + j < t - 1; j++)
        canvas.set(x + i, top + j, false).set(x + w - 1 - i, top + j, false).set(x + i, bottom - j, false).set(x + w - 1 - i, bottom - j, false);
    x += w + t - 1;
  }
}

/** 電力を 5 文字以内にする。1000W 以上は kW にする。 */
function formatWatts(value: number): string {
  const watts = Math.round(value);
  if (watts < 1000) return `${watts}W`;
  return watts < 9950 ? `${(watts / 1000).toFixed(1)}kW` : `${Math.round(watts / 1000)}kW`;
}

/** 値の更新がこれより長く途絶えたら、画面で知らせる。 */
const STALE_MS = 5 * 60 * 1000;
const age = (cost: PowerCost, now: Date) => now.getTime() - cost.updatedAt.getTime();

/** 見出しに「更新○分前」と描く。 */
function staleHeading(canvas: Canvas, cost: PowerCost, now: Date) {
  const minutes = Math.floor(age(cost, now) / 60000);
  const [value, unit] = minutes < 60 ? [minutes, "分前"] : [Math.min(999, Math.floor(minutes / 60)), "時間前"];
  text(canvas, labels, unit, text(canvas, small, String(value), text(canvas, labels, "更新", 0, 8) + 2, 7) + 2, 8);
}

/** 今月の金額。左に合計と、現在の単価・今月の使用量。右に内外それぞれの金額と現在の電力。 */
export function renderCost(cost: PowerCost, now = new Date()): Canvas {
  const canvas = new Canvas();
  const stale = age(cost, now) > STALE_MS;
  if (stale) staleHeading(canvas, cost, now);
  else {
    text(canvas, labels, "今月", 0, 8);
    textRight(canvas, tiny, `¥${cost.yenPerKwh.toFixed(2)}/kWh`, 70, 4);
    textRight(canvas, tiny, `${Math.round(cost.monthKwh)}kWh`, 70, 10);
  }
  const total = yen(cost.rackYen + cost.otherYen);
  amount(canvas, total, 0, 31, total.length > 6 ? LARGE_NARROW : LARGE);
  for (const [label, value, watts, bottom] of [["内", yen(cost.rackYen), cost.rackWatts, 13], ["外", yen(cost.otherYen), cost.otherWatts, 30]] as const) {
    text(canvas, labels, label, 79, bottom - 1);
    amount(canvas, value, 139 - amountWidth(value, MEDIUM), bottom, MEDIUM);
    // 更新が途絶えたら、古い電力を今の値と見間違えないように伏せる
    textRight(canvas, tiny, stale ? "---" : formatWatts(watts), 160, bottom);
  }
  return canvas;
}

/** 今月ここまでの金額から、同じペースで使い続けたときの月末の金額を求める。 */
export function forecastMonthEnd(value: number, at: Date): number {
  const start = new Date(at.getFullYear(), at.getMonth(), 1).getTime();
  const end = new Date(at.getFullYear(), at.getMonth() + 1, 1).getTime();
  // 月初は経過時間が短く予想が暴れるので、1 日ぶんは経過したものとして計算する
  return (value * (end - start)) / Math.max(at.getTime() - start, 24 * 60 * 60 * 1000);
}

/** 今日の電気代。右に月末の予想額と、現在の合計電力。 */
export function renderToday(cost: PowerCost, now = new Date()): Canvas {
  const canvas = new Canvas();
  const stale = age(cost, now) > STALE_MS;
  if (stale) staleHeading(canvas, cost, now);
  else text(canvas, labels, "今日", 0, 8);
  const today = yen(cost.todayYen);
  amount(canvas, today, 0, 31, today.length > 6 ? LARGE_NARROW : LARGE);

  const forecast = yen(forecastMonthEnd(cost.rackYen + cost.otherYen, cost.updatedAt));
  text(canvas, labels, "月末予想", 79, 12);
  textRight(canvas, small, forecast.length > 6 ? forecast : `¥${forecast}`, 160, 11);
  text(canvas, labels, "電力", 79, 29);
  textRight(canvas, small, stale ? "---" : formatWatts(cost.rackWatts + cost.otherWatts), 160, 28);
  return canvas;
}

/** 直近 24 時間の電力。下の塗りつぶしが内、その上に積んだ網かけが外で、右端が現在。 */
export function renderHistory({ history }: PowerCost, now = new Date()): Canvas {
  const canvas = new Canvas();
  const { width } = canvas;
  const top = 10, base = 26; // グラフは y = 10〜25
  const last = history.at(-1);
  if (!last) return canvas;

  const peak = Math.max(...history.map((s) => s.rackWatts + s.otherWatts));
  text(canvas, small, formatWatts(peak), text(canvas, labels, "最大", 0, 8) + 2, 7);
  // 凡例を兼ねた現在の電力
  const hatched = (x: number, y: number) => (x + y) % 2 === 0;
  canvas.fillRect(67, 2, 5, 5).rect(118, 2, 5, 5);
  for (let y = 2; y < 7; y++) for (let x = 118; x < 123; x++) if (hatched(x, y)) canvas.set(x, y);
  text(canvas, small, formatWatts(last.rackWatts), text(canvas, labels, "内", 74, 8) + 2, 7);
  text(canvas, small, formatWatts(last.otherWatts), text(canvas, labels, "外", 125, 8) + 2, 7);

  for (let x = 0; x < width && peak > 0; x++) {
    // 1 列が受け持つ範囲を平均する（標本が列より少ないときは同じ値が続く）
    const start = Math.floor((x * history.length) / width);
    const part = history.slice(start, Math.max(start + 1, Math.floor(((x + 1) * history.length) / width)));
    const rack = part.reduce((sum, s) => sum + s.rackWatts, 0) / part.length;
    const total = rack + part.reduce((sum, s) => sum + s.otherWatts, 0) / part.length;
    const rackTop = base - Math.round(((base - top) * rack) / peak);
    const totalTop = base - Math.round(((base - top) * total) / peak);
    canvas.fillRect(x, rackTop, 1, base - rackTop);
    for (let y = totalTop; y < rackTop; y++) if (y === totalTop || hatched(x, y)) canvas.set(x, y);
  }

  // 時刻の目盛り（0・6・12・18 時）。端で切れるものは省く
  const hour = now.getHours() + now.getMinutes() / 60;
  for (const h of [0, 6, 12, 18]) {
    const x = Math.round((width - 1) * (1 - ((hour - h + 24) % 24) / 24));
    const left = x - (h < 10 ? 1 : 3);
    if (left >= 0 && left + (h < 10 ? 3 : 7) <= width) text(canvas, tiny, String(h), left, 31);
  }
  return canvas;
}

/** 開始から `seconds` 秒の時点で出す画面を返す。今月 16 秒 → 今日 8 秒 → グラフ 8 秒。 */
export function pageAt(seconds: number, cost: PowerCost, now = new Date()): Canvas {
  const t = seconds % 32;
  if (t < 16) return renderCost(cost, now);
  // 更新が途絶えている間は、古いグラフを出さない
  return t < 24 || age(cost, now) > STALE_MS ? renderToday(cost, now) : renderHistory(cost, now);
}

/** 仮の 24 時間分（15 分ごと）の電力。内はほぼ一定で、外は朝と夜に増える。 */
function sampleDay(now: Date): PowerSample[] {
  const bump = (hour: number, center: number, spread: number) => Math.exp(-(((hour - center) / spread) ** 2));
  return Array.from({ length: 96 }, (_, i) => {
    const time = new Date(now.getTime() - (95 - i) * 15 * 60 * 1000);
    const hour = time.getHours() + time.getMinutes() / 60;
    return {
      rackWatts: 395 + 50 * bump(hour, 3, 1.2) + 20 * bump(hour, 14, 4) + Math.random() * 10,
      otherWatts: 90 + 260 * bump(hour, 7.5, 1.3) + 110 * bump(hour, 12.5, 1.2) + 420 * bump(hour, 20, 2.2) + Math.random() * 20,
    };
  });
}

if (import.meta.main) {
  const history = sampleDay(new Date());
  const cost: PowerCost = {
    rackYen: 8640, otherYen: 5230, monthKwh: 445, todayYen: 412, rackWatts: 412, otherWatts: 236, yenPerKwh: 31.2, history, updatedAt: new Date(),
  };
  history[history.length - 1] = { rackWatts: cost.rackWatts, otherWatts: cost.otherWatts };

  if (process.argv.includes("--preview")) {
    const stale = { ...cost, updatedAt: new Date(Date.now() - 12 * 60 * 1000) };
    for (const canvas of [renderCost(cost), renderToday(cost), renderHistory(cost), renderCost(stale), renderToday(stale)]) {
      for (let y = 0; y < 32; y++) console.log(Array.from({ length: 160 }, (_, x) => (canvas.get(x, y) ? "#" : ".")).join(""));
      console.log();
    }
    process.exit(0);
  }

  let running = true;
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => (running = false));
  const display = await openDisplay({ kanji: true });
  await display.init();
  await display.clear();
  console.log("表示中");
  for (let i = 0; running; i++) {
    // 仮の動き。電力は 4 秒ごとに少し揺らし、金額はゆっくり増やす
    if (i % 4 === 3) {
      cost.rackWatts = 412 + Math.round((Math.random() - 0.5) * 16);
      cost.otherWatts = 236 + Math.round((Math.random() - 0.5) * 30);
      history[history.length - 1] = { rackWatts: cost.rackWatts, otherWatts: cost.otherWatts };
    }
    if (i % 60 === 59) {
      cost.rackYen += 1;
      cost.todayYen += 1;
    }
    cost.updatedAt = new Date();
    await display.draw(pageAt(i, cost));
    await Bun.sleep(1000);
  }
  await display.close();
  process.exit(0);
}
