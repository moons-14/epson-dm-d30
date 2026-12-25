// クリスマスツリーとメッセージに雪を降らせる。Ctrl+C で終了。--preview で実機なしに 1 コマを端末へ出力。
import { Canvas, openDisplay } from "../src/node.ts";
const W = 160, H = 32;
const fg = new Canvas();

// ── ツリー ──
fg.line(15, 0, 15, 6).line(12, 3, 18, 3).fillRect(14, 2, 3, 3);
for (const [top, bottom, w0, w1] of [[7, 12, 0, 6], [12, 19, 2, 9], [19, 27, 4, 13]] as const)
  for (let y = top; y <= bottom; y++) {
    const w = Math.round(w0 + ((w1 - w0) * (y - top)) / (bottom - top));
    fg.line(15 - w, y, 15 + w, y);
  }
fg.fillRect(13, 28, 5, 4);
for (const [x, y] of [[14, 10], [11, 16], [18, 15], [8, 24], [14, 22], [21, 24]] as const) fg.fillRect(x, y, 2, 2, false);

// ── カタカナ（12×12 の線画、2 ドット幅） ──
type Stroke = readonly [number, number, number, number];
const kana: Record<string, Stroke[]> = {
  メ: [[9, 0, 6, 6], [6, 6, 0, 11], [2, 3, 9, 10]],
  リ: [[1, 0, 1, 6], [8, 0, 8, 6], [8, 6, 4, 11]],
  ー: [[0, 5, 10, 5], [0, 6, 10, 6]],
  ク: [[3, 0, 0, 5], [3, 2, 9, 2], [9, 2, 7, 7], [7, 7, 2, 11]],
  ス: [[1, 1, 8, 1], [8, 1, 5, 6], [5, 6, 0, 11], [5, 6, 9, 11]],
  マ: [[0, 1, 9, 1], [9, 1, 4, 7], [2, 5, 6, 10]],
};
[..."メリークリスマス"].forEach((ch, i) => {
  const ox = 41 + i * 14, oy = 2;
  for (const [a, b, c, d] of kana[ch]!) fg.line(ox + a, oy + b, ox + c, oy + d).line(ox + a + 1, oy + b, ox + c + 1, oy + d);
});

// ── 英字（5×7） ──
const latin: Record<string, string> = {
  M: "10001 11011 10101 10101 10001 10001 10001", e: "00000 00000 01110 10001 11111 10000 01110",
  r: "00000 00000 10110 11001 10000 10000 10000", y: "00000 00000 10001 10001 01111 00001 01110",
  C: "01110 10001 10000 10000 10000 10001 01110", h: "10000 10000 10110 11001 10001 10001 10001",
  i: "00100 00000 01100 00100 00100 00100 01110", s: "00000 00000 01111 10000 01110 00001 11110",
  t: "01000 01000 11100 01000 01000 01001 00110", m: "00000 00000 11010 10101 10101 10101 10101",
  a: "00000 00000 01110 00001 01111 10001 01111", "!": "00100 00100 00100 00100 00100 00000 00100",
};
[..."Merry Christmas!"].forEach((ch, i) =>
  latin[ch]?.split(" ").forEach((bits, y) => [...bits].forEach((b, x) => b === "1" && fg.set(48 + i * 6 + x, 18 + y))));

// ── 雪: 前景の裏を降り、下に少し積もる ──
const flakes = Array.from({ length: 40 }, (_, i) => ({
  x: Math.floor(((i + Math.random()) * W) / 40), y: Math.floor(Math.random() * H), size: i % 3 ? 2 : 1,
}));
const ground = new Array<number>(W).fill(0);
function frame(): Canvas {
  const c = new Canvas();
  for (const f of flakes) {
    f.y++;
    if (Math.random() < 0.25) f.x = (f.x + (Math.random() < 0.5 ? W - 1 : 1)) % W;
    if (f.y + f.size > H - ground[f.x]!) {
      for (let x = f.x; x < Math.min(W, f.x + f.size + 1); x++) ground[x] = Math.min(3, ground[x]! + 1);
      f.y = -f.size;
      f.x = Math.floor(Math.random() * W);
    }
    c.fillRect(f.x, f.y, f.size, f.size);
  }
  ground.forEach((h, x) => h && c.fillRect(x, H - h, 1, h));
  // 前景のまわり 1 ドットを消してから描き、雪と重なっても読めるようにする
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (fg.get(x, y)) c.fillRect(x - 1, y - 1, 3, 3, false);
  return c.blit(fg, 0, 0, true);
}

if (process.argv.includes("--preview")) {
  let c = frame();
  for (let i = 0; i < 150; i++) c = frame();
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
