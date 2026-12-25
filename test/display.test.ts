import { expect, test } from "bun:test";
import { BufferTransport, Canvas, Display, cmd, encodeKatakana, encodeShiftJis, glyph, parseMemorySwitchReply } from "../src/index.ts";

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

test("コマンドのバイト列", () => {
  expect(hex(cmd.initialize())).toBe("1b40");
  expect(hex(cmd.moveTo(5, 2))).toBe("1f240502");
  expect(hex(cmd.brightness(3))).toBe("1f5803");
  expect(hex(cmd.kanjiCodeSystem("shift_jis"))).toBe("1f284702006101");
  expect(hex(cmd.kanjiMode(true))).toBe("1f284702006001");
  expect(() => cmd.moveTo(21, 1)).toThrow(RangeError);
});

test("半角カナへの変換", () => {
  expect(hex(encodeKatakana("ガパあ¥A"))).toBe("b6decadfb15c41");
  expect(hex(encodeKatakana("漢"))).toBe("3f");
});

test("Shift_JIS エンコード", () => {
  expect(hex(encodeShiftJis("漢字ｶあ¥"))).toBe("8abf8e9ab682a05c");
});

test("line は桁数ちょうどに揃える", async () => {
  const t = new BufferTransport();
  const d = new Display(t);
  await d.line(2, "AB", "right");
  expect(hex(t.bytes)).toBe("1f01" + "1f240102" + "20".repeat(18) + "4142");
});

test("漢字は 2 バイトの途中で切らない", async () => {
  const t = new BufferTransport();
  const d = new Display(t, { kanji: true });
  await d.line(1, "A" + "漢".repeat(10));
  // A + 漢×9 = 19 桁、残り 1 桁は空白
  expect(t.bytes.length).toBe(2 + 4 + 20);
  expect(t.bytes.at(-1)).toBe(0x20);
});

test("await しなくても呼んだ順に送られる", async () => {
  const t = new BufferTransport();
  const d = new Display(t);
  d.write("1");
  d.write("2");
  await d.write("3");
  expect(hex(t.bytes)).toBe("313233");
});

test("defineChars と glyph", () => {
  const g = glyph(["X.......", ...Array(14).fill("........"), ".......X"]);
  expect(hex(g)).toBe("8000" + "0000".repeat(6) + "0001");
  expect(hex(cmd.defineChars(0x41, [g, g])).slice(0, 12)).toBe("1b2602414208");
  expect(() => cmd.defineChars(0x7e, [g, g])).toThrow(RangeError);
});

test("draw は変化したセルだけ送る", async () => {
  const t = new BufferTransport();
  const d = new Display(t);
  const c = new Canvas();
  await d.draw(c);
  // 40 セルの定義(5+40*17) + ESC % 1 + MD1 + 行ごとの移動(4*2) + 40 文字 + ESC % 0
  expect(t.bytes.length).toBe(685 + 3 + 2 + 8 + 40 + 3);
  t.clear();
  await d.draw(c);
  expect(t.bytes.length).toBe(0);
  c.set(159, 31);
  await d.draw(c);
  // 右下の 1 セルだけ: 定義(22) + ESC % 1 + MD1 + 移動 + 1 文字 + ESC % 0
  expect(hex(t.bytes)).toBe("1b26022121" + "08" + "0000".repeat(7) + "0001" + "1b2501" + "1f01" + "1f241402" + "21" + "1b2500");
});

test("メモリースイッチ応答の解釈", () => {
  expect(parseMemorySwitchReply([0x57, 0x24, 0x1f])).toBeUndefined();
  expect(parseMemorySwitchReply([0x57, 0x24, 0x31, 0x1f, ...Buffer.from("00000010"), 0x00])).toBe(2);
  expect(() => parseMemorySwitchReply([0x57, 0x99, 0x1f, 0x00])).toThrow();
});

test("close で marquee が止まる", async () => {
  const t = new BufferTransport();
  const d = new Display(t);
  d.marquee(1, "ABC", 5);
  await d.close();
  const sent = t.chunks.length;
  await new Promise((r) => setTimeout(r, 30));
  expect(t.chunks.length).toBe(sent);
});

test("メモリースイッチの読み出し", async () => {
  const reply = Uint8Array.from([0x57, 0x24, 0x1f, ...Buffer.from("00000100"), 0x00]);
  const t = Object.assign(new BufferTransport(), { read: async () => reply });
  expect(await new Display(t).readMemorySwitch(12)).toBe(4);
});
