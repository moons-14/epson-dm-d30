import { Canvas, openDisplay } from "../src/node.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const display = await openDisplay({ kanji: true });
await display.init();

// 静止画: 枠・対角線・円・塗りつぶし
const canvas = new Canvas();
canvas.rect(0, 0, 160, 32).line(0, 0, 159, 31).line(0, 31, 159, 0).circle(80, 16, 14).fillCircle(30, 16, 8);
await display.draw(canvas);
await sleep(2500);

// アニメーション: 跳ねるボールとサイン波（変化したセルだけ送られる）
// 液晶の応答が遅いので、1 コマ 200ms 以上あけないと動くものが薄くなって見えない
let x = 10, y = 10, vx = 6, vy = 3;
const started = Date.now();
let frames = 0;
while (Date.now() - started < 8000) {
  canvas.clear().rect(0, 0, 160, 32);
  for (let i = 1; i < 159; i++) canvas.set(i, 27 + Math.round(3 * Math.sin((i + frames * 6) / 8)));
  canvas.fillCircle(x, y, 5);
  x += vx; y += vy;
  if (x < 7 || x > 152) vx = -vx;
  if (y < 7 || y > 24) vy = -vy;
  await display.draw(canvas);
  frames++;
  await sleep(200);
}

// 図形と文字の混在: 左に絵、右に文字
canvas.clear().fillCircle(16, 16, 12).fillCircle(12, 12, 2, false).fillCircle(20, 12, 2, false).line(10, 21, 22, 21, false);
await display.clear();
await display.draw(canvas, { full: true });
await display.writeAt(6, 1, "図形と文字");
await display.writeAt(6, 2, "160x32 dots");
await display.close();
process.exit(0);
