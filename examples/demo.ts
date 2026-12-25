import { cmd, openDisplay } from "../src/node.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const display = await openDisplay({ kanji: true });
await display.init();

await display.show(["DM-D30 デモ", "TypeScript"], "center");
await sleep(2000);

for (const level of [1, 2, 3, 4] as const) {
  await display.brightness(level);
  await display.line(2, `輝度 ${level}`, "center");
  await sleep(700);
}

await display.line(2, "点滅", "center");
await display.blink(300);
await sleep(2500);
await display.blink(0);

await display.clear();
await display.write("通常 ");
await display.reverse(true);
await display.write("反転");
await display.reverse(false);
await sleep(2000);

await display.line(1, "お知らせ");
const stop = display.marquee(2, "本日は全品10%引きです。ご来店ありがとうございます。", 150);
await sleep(8000);
stop();

// ウィンドウ: 上段は固定のまま、下段の一部だけを本体側の横スクロールで流す
await display.clear();
await display.line(1, "ウィンドウ");
await display.window(1, 5, 2, 16, 2);
await display.mode("horizontal-scroll");
for (const ch of "ここだけスクロールします    ") {
  await display.write(ch);
  await sleep(250);
}
await display.releaseWindow(1);
await display.mode("overwrite");

// マクロ: 本体が単独で繰り返し再生する（次に何か送るまで続く）
await display.defineMacro(cmd.clear(), display.encode("マクロ再生中..."));
await display.runMacro(100, 1000);
await sleep(6000);

// 本体設定の読み出し
console.log("既定の輝度:", await display.readMemorySwitch(12));

// 低レベルのコマンドをそのまま送ることもできる
await display.raw(cmd.clear(), cmd.moveTo(1, 1), display.encode("おわり"));
await display.close();
process.exit(0);
