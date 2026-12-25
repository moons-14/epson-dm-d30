/** 文字列をディスプレイへ送るバイト列に変換する関数。 */
export type Encoder = (text: string) => Uint8Array;

/**
 * 既定のエンコーダー。ASCII はそのまま、半角カナ（U+FF61〜U+FF9F）は
 * JIS X 0201 の 0xA1〜0xDF に変換する（表示には `codeTable(1)` が必要）。
 * 全角カタカナ・ひらがなは半角カナに置き換え、表現できない文字は `?` になる。
 */
export const encodeKatakana: Encoder = (text) => {
  const out: number[] = [];
  for (const ch of toHalfWidthKana(text)) {
    const cp = ch.codePointAt(0)!;
    if (cp < 0x80) out.push(cp);
    else if (cp >= 0xff61 && cp <= 0xff9f) out.push(cp - 0xff61 + 0xa1);
    else if (cp === 0xa5) out.push(0x5c); // ¥
    else out.push(0x3f);
  }
  return Uint8Array.from(out);
};

/** Latin-1 の範囲をそのまま 1 バイトにするエンコーダー（欧文コードページ用）。 */
export const encodeLatin1: Encoder = (text) =>
  Uint8Array.from([...text].map((ch) => {
    const cp = ch.codePointAt(0)!;
    return cp <= 0xff ? cp : 0x3f;
  }));

const FULL_KANA =
  "。「」、・ヲァィゥェォャュョッーアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン゛゜";
const DAKUTEN: Record<string, string> = {
  ガ: "カ", ギ: "キ", グ: "ク", ゲ: "ケ", ゴ: "コ", ザ: "サ", ジ: "シ", ズ: "ス", ゼ: "セ", ゾ: "ソ",
  ダ: "タ", ヂ: "チ", ヅ: "ツ", デ: "テ", ド: "ト", バ: "ハ", ビ: "ヒ", ブ: "フ", ベ: "ヘ", ボ: "ホ", ヴ: "ウ",
};
const HANDAKUTEN: Record<string, string> = { パ: "ハ", ピ: "ヒ", プ: "フ", ペ: "ヘ", ポ: "ホ" };

function halfKana(full: string): string | undefined {
  const i = FULL_KANA.indexOf(full);
  return i < 0 ? undefined : String.fromCharCode(0xff61 + i);
}

/** 全角カタカナ・ひらがな・全角英数記号を半角相当に置き換える。 */
export function toHalfWidthKana(text: string): string {
  let out = "";
  for (let ch of text) {
    const cp = ch.codePointAt(0)!;
    // ひらがな → カタカナ
    if (cp >= 0x3041 && cp <= 0x3096) ch = String.fromCharCode(cp + 0x60);
    // 全角英数記号 → ASCII
    if (cp >= 0xff01 && cp <= 0xff5e) {
      out += String.fromCharCode(cp - 0xfee0);
      continue;
    }
    if (ch === "　") {
      out += " ";
      continue;
    }
    if (ch === "￥") {
      out += "¥";
      continue;
    }
    const plain = halfKana(ch);
    if (plain) out += plain;
    else if (ch in DAKUTEN) out += halfKana(DAKUTEN[ch]!)! + "ﾞ";
    else if (ch in HANDAKUTEN) out += halfKana(HANDAKUTEN[ch]!)! + "ﾟ";
    else out += ch;
  }
  return out;
}

let sjisTable: Map<number, number> | undefined;

/** `TextDecoder("shift_jis")` から逆引き表を作る（エンコード API が標準に無いため）。 */
function buildSjisTable(): Map<number, number> {
  const decoder = new TextDecoder("shift_jis", { fatal: true });
  const table = new Map<number, number>();
  const pair = new Uint8Array(2);
  for (let hi = 0x81; hi <= 0xfc; hi++) {
    if (hi >= 0xa0 && hi <= 0xdf) continue;
    for (let lo = 0x40; lo <= 0xfc; lo++) {
      if (lo === 0x7f) continue;
      pair[0] = hi;
      pair[1] = lo;
      try {
        const ch = decoder.decode(pair);
        const cp = ch.codePointAt(0)!;
        // 同じ文字に複数のコードがある場合は若い方（JIS 第 1・第 2 水準側）を優先
        if (ch.length === 1 && !table.has(cp)) table.set(cp, (hi << 8) | lo);
      } catch {
        // 未定義のコード
      }
    }
  }
  return table;
}

/**
 * Shift_JIS エンコーダー（漢字・ひらがな・全角カタカナ用）。
 * `Display` の `kanji: true` と組み合わせて使う。表現できない文字は `?` になる。
 */
export const encodeShiftJis: Encoder = (text) => {
  sjisTable ??= buildSjisTable();
  const out: number[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (cp < 0x80) out.push(cp);
    else if (cp === 0xa5) out.push(0x5c); // ¥
    else if (cp === 0x203e) out.push(0x7e); // ‾
    else if (cp >= 0xff61 && cp <= 0xff9f) out.push(cp - 0xff61 + 0xa1);
    else {
      const code = sjisTable.get(cp);
      if (code == null) out.push(0x3f);
      else out.push(code >> 8, code & 0xff);
    }
  }
  return Uint8Array.from(out);
};

/** Shift_JIS の 2 バイト文字の先頭バイトか。 */
export function isShiftJisLead(byte: number): boolean {
  return (byte >= 0x81 && byte <= 0x9f) || (byte >= 0xe0 && byte <= 0xfc);
}
