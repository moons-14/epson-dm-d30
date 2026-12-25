// 水族館: 魚が泳ぎ、泡が昇り、海草が揺れる。Ctrl+C で終了。--preview で実機なしに 1 コマを端末へ出力。
import { Canvas, openDisplay } from "../src/node.ts";
const W = 160, H = 32;
// 右向きの絵。# は点灯、o は消灯（目や模様）、. は透明
const sprites = {
  big: [
    "........#####.......",
    "#.....#########.....",
    "##..####o########...",
    "#######o######oo##..",
    ".#####o#######oo###.",
    "..####o############.",
    ".#####o##########...",
    "#######o#########...",
    "##..####o########...",
    "#.....#########.....",
    "........####........",
  ],
  small: [
    "#...####..",
    "##.#####o#",
    ".#########",
    "##.######.",
    "#...####..",
  ],
  tiny: ["#.###.", ".###o#", "#.###."],
};
type Kind = keyof typeof sprites;
const fishes: { kind: Kind; x: number; y: number; v: number; phase: number }[] = [
  { kind: "big", x: 20, y: 9, v: 1, phase: 0 },
  { kind: "small", x: 110, y: 4, v: -2, phase: 2 },
  { kind: "small", x: 70, y: 20, v: 2, phase: 4 },
  { kind: "tiny", x: 130, y: 16, v: -1, phase: 1 },
  { kind: "tiny", x: 139, y: 20, v: -1, phase: 1 },
  { kind: "tiny", x: 141, y: 13, v: -1, phase: 1 },
];
const bubbles = [{ x: 48, y: 28 }, { x: 50, y: 14 }, { x: 118, y: 22 }, { x: 116, y: 6 }];
const weeds = [[6, 13], [11, 9], [84, 11], [89, 15], [94, 8], [150, 14], [155, 10]] as const;
let t = 0;

function drawFish(c: Canvas, f: (typeof fishes)[number]) {
  const art = sprites[f.kind], width = art[0]!.length;
  const x0 = Math.round(f.x), y0 = Math.round(f.y + Math.sin(t / 6 + f.phase) * 1.5);
  const cells = art.flatMap((row, y) => [...row].map((ch, x) => ({ ch, x: x0 + (f.v > 0 ? x : width - 1 - x), y: y0 + y })));
  // まわり 1 ドットを消して、後ろの海草や魚と区別する
  for (const p of cells) if (p.ch !== ".") c.fillRect(p.x - 1, p.y - 1, 3, 3, false);
  for (const p of cells) if (p.ch !== ".") c.set(p.x, p.y, p.ch === "#");
}

function frame(): Canvas {
  t++;
  const c = new Canvas();
  // 水面と砂地
  for (let x = 0; x < W; x++) {
    c.set(x, Math.round(0.5 + 0.5 * Math.sin((x + t) / 5)));
    const top = 30 - Math.round(0.7 + 0.7 * Math.sin(x / 11));
    c.fillRect(x, top, 1, H - top);
  }
  // 海草は先端ほど大きく揺れる
  for (const [x, height] of weeds)
    for (let i = 0; i < height; i++)
      c.fillRect(x + Math.round(Math.sin(t / 5 + i / 2.5 + x) * (i / height) * 2), 29 - i, 2, 1);
  for (const b of bubbles) {
    if (--b.y < 3) { b.y = 28; b.x = 40 + Math.floor(Math.random() * 100); }
    c.rect(b.x + (b.y % 6 < 3 ? 0 : 1), b.y, 3, 3);
  }
  for (const f of fishes) {
    const width = sprites[f.kind][0]!.length;
    f.x += f.v;
    // 画面の外まで泳いだら向きを変えて戻ってくる
    if ((f.v > 0 && f.x > W + 8) || (f.v < 0 && f.x < -width - 8)) f.v = -f.v;
    drawFish(c, f);
  }
  return c;
}

if (process.argv.includes("--preview")) {
  let c = frame();
  for (let i = 0; i < 12; i++) c = frame();
  for (let y = 0; y < H; y++) console.log(Array.from({ length: W }, (_, x) => (c.get(x, y) ? "#" : ".")).join(""));
  process.exit(0);
}
let running = true;
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => (running = false));
const d = await openDisplay({ kanji: true });
await d.init();
await d.clear();
console.log("再生中");
while (running) {
  await d.draw(frame());
  await Bun.sleep(300); // 液晶の応答が遅いので 200ms 以上あける
}
await d.close();
process.exit(0);
