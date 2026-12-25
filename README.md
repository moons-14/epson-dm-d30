# epson-dm-d30

EPSON カスタマーディスプレイ **DM-D30**（M336A）を USB で直接制御する TypeScript ライブラリ。

- 文字表示（ASCII・半角カナ・漢字／ひらがな）
- **160×32 ドットの全画面描画**（図形・画像・アニメーション）
- スクロール、ウィンドウ、点滅、反転、輝度、時計、マクロ、本体設定の読み出し
- Node.js / Bun（`usb` パッケージ）とブラウザ（WebUSB）の両方で動作
- コマンドのバイト列を返す低レベル API つき

```ts
import { openDisplay } from "epson-dm-d30/node";

const display = await openDisplay({ kanji: true });
await display.init();
await display.show(["いらっしゃいませ", "合計 ¥1,280"]);
await display.close();
```

> Epson 公式のライブラリではありません。コマンド仕様は Epson の公開資料と実機での検証にもとづいています。

## 目次

- [インストール](#インストール)
- [接続の準備](#接続の準備)
- [使い方](#使い方)
  - [文字を表示する](#文字を表示する)
  - [日本語](#日本語)
  - [表示の状態を変える](#表示の状態を変える)
  - [スクロール](#スクロール)
  - [ウィンドウ](#ウィンドウ)
  - [全画面描画](#全画面描画)
  - [マクロ](#マクロ)
  - [本体設定の読み出し](#本体設定の読み出し)
  - [低レベル API](#低レベル-api)
  - [ブラウザ（WebUSB）](#ブラウザwebusb)
  - [USB 以外の経路](#usb-以外の経路)
- [API リファレンス](#api-リファレンス)
- [コマンド一覧](#コマンド一覧)
- [機種の仕様メモ](#機種の仕様メモ)
- [開発](#開発)
- [ライセンス](#ライセンス)

## インストール

```sh
npm install epson-dm-d30 usb
```

Node.js 20 以上、または Bun で動きます。`usb` は Node.js / Bun から USB デバイスを開くために使います。ブラウザの WebUSB だけで使う場合は不要です。

入口は 2 つあります。

| import 元 | 内容 |
|---|---|
| `epson-dm-d30/node` | Node.js / Bun 用。下の内容すべてに加えて `openDisplay` と `openUsbTransport` |
| `epson-dm-d30` | 実行環境に依存しない部分（`Display`、`Canvas`、`cmd`、`UsbTransport` など）。ブラウザでも使える |

## 接続の準備

DM-D30 は USB ID `04b8:0202` のベンダー固有クラスのデバイスで、OS 標準のドライバは割り当てられません。このライブラリは USB を直接読み書きします。

### Linux

一般ユーザーで開くには udev ルールが必要です。次の 1 行を `/etc/udev/rules.d/99-dm-d30.rules` に置きます（`GROUP` は自分が所属するグループに変えてください）。

```
SUBSYSTEM=="usb", ATTR{idVendor}=="04b8", ATTR{idProduct}=="0202", MODE="0660", GROUP="dialout"
```

```sh
sudo udevadm control --reload && sudo udevadm trigger
```

NixOS では設定に追加します。

```nix
services.udev.extraRules = ''
  SUBSYSTEM=="usb", ATTR{idVendor}=="04b8", ATTR{idProduct}=="0202", MODE="0660", GROUP="dialout"
'';
```

### Windows / macOS

動作は未確認です。Windows では WinUSB ドライバの割り当て（Zadig など）が必要になるはずです。

## 使い方

以下の例は `display` を次のように開いた前提です。

```ts
import { openDisplay } from "epson-dm-d30/node";

const display = await openDisplay({ kanji: true });
await display.init();
```

各メソッドは送信完了で解決する Promise を返します。`await` しなくても呼んだ順に送られます。

### 文字を表示する

画面は半角 20 桁 × 2 行です。桁と行は 1 始まりで指定します。

```ts
await display.show(["1 行目", "2 行目"]);          // 画面全体を置き換える
await display.show(["TOTAL", "¥1,280"], "center"); // 中央寄せ

await display.line(2, "¥1,280", "right");          // 1 行だけ置き換える（余りは空白で埋まる）

await display.writeAt(5, 1, "ここから");           // 位置を指定して書く
await display.write("続き");                       // 現在のカーソル位置に書く

await display.clear();                             // 全消去
await display.clearLine(2);                        // 2 行目だけ消去
```

`line` と `show` は桁数を超えた分を切り捨てます。`write` と `writeAt` は切り捨てず、行末で次の行へ折り返します。

### 日本語

`kanji` オプションで文字の扱いが変わります。

| | `kanji: true` | `kanji: false`（既定） |
|---|---|---|
| 使える文字 | ASCII、半角カナ、ひらがな、全角カタカナ、漢字（Shift_JIS の範囲） | ASCII、半角カナ |
| 全角文字の幅 | 2 桁（1 行に 10 文字） | — |
| ひらがな・全角カタカナ | そのまま表示 | 半角カナに置き換えて表示 |
| 表せない文字 | `?` | `?` |

`init()` は国際文字セットを日本にするので、`¥` はどちらのモードでも表示できます。

文字コードの変換を差し替えたい場合は `encoder` を渡します。

```ts
import { openDisplay, encodeLatin1, cmd } from "epson-dm-d30/node";

const display = await openDisplay({ encoder: encodeLatin1 });
await display.raw(cmd.initialize(), cmd.codeTable(16)); // WPC1252
await display.write("Café crème");
```

### 表示の状態を変える

```ts
await display.brightness(2);   // 輝度 1（暗）〜4（明）
await display.blink(500);      // 画面全体を 500ms 間隔で点滅
await display.blink(0);        // 点滅をやめる
await display.power(false);    // 表示とバックライトを消す（内容は保持される）
await display.power(true);

await display.reverse(true);   // 以降に書く文字を反転表示
await display.write("SALE");
await display.reverse(false);

await display.cursor(true);    // カーソル（下線）を表示
await display.clock();         // 現在時刻を下段右に表示（本体が秒まで刻む）
```

### スクロール

長い文字列を 1 行で流すには `marquee` を使います。返り値の関数を呼ぶか、`close()` すると止まります。

```ts
const stop = display.marquee(2, "本日は全品10%引きです。ご来店ありがとうございます。", 200);
// ...
stop();
```

本体側のスクロール機能も使えます。書き込んだ文字で行が埋まると、モードに応じて自動で送られます。

```ts
await display.mode("vertical-scroll");   // 最下行で改行すると上へスクロール
await display.mode("horizontal-scroll"); // 行末まで書くと左へスクロール
await display.mode("overwrite");         // スクロールなし（既定）
```

### ウィンドウ

画面の一部を「ウィンドウ」にすると、折り返し・消去・スクロールがその範囲内だけに作用します。上段は固定のまま、下段の一部だけを流す、といった使い方ができます。

```ts
await display.line(1, "お知らせ");
await display.window(1, 5, 2, 16, 2);    // ウィンドウ 1: 5〜16 桁目、2 行目
await display.mode("horizontal-scroll");
await display.write("この範囲だけがスクロールします");

await display.releaseWindow(1);
```

- ウィンドウは 4 つまで同時に置けます。
- `window()` はカーソルをウィンドウの左上へ移します。`moveTo` は常に画面全体の座標で、ウィンドウの外へ出ると通常の動作に戻ります。

### 全画面描画

`Canvas` に描いて `draw` で表示します。画面は 160×32 ドットです。

```ts
import { Canvas } from "epson-dm-d30/node";

const canvas = new Canvas();
canvas
  .rect(0, 0, 160, 32)
  .line(0, 0, 159, 31)
  .circle(80, 16, 14)
  .fillCircle(30, 16, 8);
await display.draw(canvas);
```

- `draw` を続けて呼ぶと、変化した部分だけを送ります。
- 描いたドットは、上から文字を書くか消去するまで残ります。文字表示と混在できます。
- **液晶の応答が遅いため、動くものは 1 コマ 200ms 以上あけてください。** 送信自体は 30fps 以上で通りますが、それより速いと薄くなって見えません。

```ts
// アニメーション
let x = 0;
setInterval(() => {
  canvas.clear().fillCircle(x, 16, 6);
  x = (x + 6) % 160;
  display.draw(canvas);
}, 200);
```

画像は RGBA の画素列から取り込めます。読み込みと縮小は任意の画像ライブラリで行ってください（下の例は [sharp](https://sharp.pixelplumbing.com/) を使う場合）。

```ts
import sharp from "sharp";

const { data, info } = await sharp("logo.png")
  .resize(160, 32, { fit: "contain", background: "#000" })
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });

await display.draw(Canvas.fromRGBA(data, info.width, info.height, { threshold: 128 }));
```

DM-D30 にビットマップ表示のコマンドはありません。このライブラリは 8×16 ドットの外字を 40 個定義し、隙間なく並べることで全画面を描いています。

### マクロ

コマンド列を本体に覚えさせ、本体だけで繰り返し再生させられます。PC 側が接続を閉じても再生は続き、次に何かデータを送ると止まります。

```ts
import { cmd } from "epson-dm-d30/node";

await display.defineMacro(cmd.clear(), display.encode("いらっしゃいませ"));
await display.runMacro(100, 1000); // 1 文字ごとに 100ms、繰り返しの間に 1000ms
```

マクロは 2000 バイトまでです。`defineMacro()` を引数なしで呼ぶと定義を消します。

### 本体設定の読み出し

本体の不揮発設定（メモリースイッチ）を読み出せます。

```ts
const brightness = await display.readMemorySwitch(12); // 既定の輝度
```

| 番号 | 内容 | 値 |
|---|---|---|
| 9 | 無通信が続いたときにバックライトを消すまでの時間（分） | 0〜120、0 は常時点灯 |
| 10 | 電源投入時のコードページ | `cmd.codeTable` と同じ番号 |
| 11 | 電源投入時の国際文字セット | 0〜17 |
| 12 | 電源投入時の輝度 | 1〜4 |
| 13 | 予約 | — |
| 14 | 電源投入時のカーソル表示 | 0 / 1 |
| 15 | 表示番号 | 0〜255 |

設定の書き込みには対応していません。

### 低レベル API

`cmd` の各関数は、コマンドのバイト列（`Uint8Array`）を返すだけの純粋関数です。`display.raw()` で組み合わせて送れます。

```ts
import { cmd, glyph } from "epson-dm-d30/node";

await display.raw(cmd.clear(), cmd.moveTo(3, 2), display.encode("文字"));

// 外字: 文字コード 0x41（"A"）を 8×16 ドットの絵柄に差し替える
const heart = glyph([
  "........",
  "........",
  ".XX..XX.",
  "XXXXXXXX",
  "XXXXXXXX",
  "XXXXXXXX",
  "XXXXXXXX",
  ".XXXXXX.",
  ".XXXXXX.",
  "..XXXX..",
  "..XXXX..",
  "...XX...",
  "........",
  "........",
  "........",
  "........",
]);
await display.raw(cmd.defineChars(0x41, [heart]), cmd.userDefinedChars(true));
await display.write("A A A");
await display.raw(cmd.userDefinedChars(false));
```

### ブラウザ（WebUSB）

`UsbTransport.open` は WebUSB の `USBDevice` を受け取ります。

```ts
import { Display, UsbTransport, EPSON_VENDOR_ID, DM_D30_PRODUCT_ID } from "epson-dm-d30";

const device = await navigator.usb.requestDevice({
  filters: [{ vendorId: EPSON_VENDOR_ID, productId: DM_D30_PRODUCT_ID }],
});
const display = new Display(await UsbTransport.open(device), { kanji: true });
await display.init();
```

### USB 以外の経路

`Transport` を実装すれば、任意の経路で送れます。

```ts
import { Display, type Transport } from "epson-dm-d30";

const transport: Transport = {
  async write(data) { /* data を送る */ },
  async close() {},
};
const display = new Display(transport);
```

`BufferTransport` は送信内容を溜めるだけの実装で、テストやバイト列の確認に使えます。

## API リファレンス

### `openDisplay(options?)` → `Promise<Display>`

`epson-dm-d30/node` にあります。USB で接続された DM-D30 を探して開きます。

| オプション | 既定 | 内容 |
|---|---|---|
| `kanji` | `false` | 漢字モード（Shift_JIS）を使う |
| `encoder` | `kanji` に応じて自動 | 文字列→バイト列の変換 |
| `serialNumber` | — | 複数台つないでいるときにシリアル番号で選ぶ |
| `vendorId` / `productId` | `0x04b8` / `0x0202` | 探す USB ID |
| `interfaceNumber` | `0` | 使う USB インターフェース |
| `endpointOut` / `endpointIn` | `3` / `4` | 使う Bulk エンドポイント |

### `Display`

`new Display(transport, { kanji?, encoder? })`

| メソッド | 内容 |
|---|---|
| `init()` | 初期化し、日本向けの文字設定を選ぶ |
| `close()` | `marquee` を止め、送信待ちを流し終えてから接続を閉じる |
| `show(lines, align?)` | 画面全体を置き換える |
| `line(row, text, align?)` | 1 行を置き換える（`"left"` / `"center"` / `"right"`） |
| `write(text)` | カーソル位置に書く |
| `writeAt(column, row, text)` | 指定位置に書く |
| `marquee(row, text, stepMs?)` | 1 行を流す。返り値の関数で止める |
| `clear()` / `clearLine(row?)` | 全消去／行の消去 |
| `moveTo(column, row)` / `home()` | カーソル移動 |
| `brightness(level)` | 輝度 1〜4 |
| `blink(intervalMs)` | 画面全体の点滅。0 で解除 |
| `power(on)` | 表示とバックライトを消す／戻す |
| `reverse(enabled)` | 以降の文字を反転表示 |
| `cursor(visible)` | カーソル表示 |
| `mode(mode)` | `"overwrite"` / `"vertical-scroll"` / `"horizontal-scroll"` |
| `clock(date?)` | 時刻を設定して下段に表示 |
| `window(n, x1, y1, x2, y2)` / `releaseWindow(n)` | ウィンドウの定義／解除 |
| `draw(canvas, { full? })` | キャンバスを表示。`full` で全体を送り直す |
| `defineMacro(...bytes)` / `runMacro(charMs?, repeatMs?)` | マクロの定義／再生 |
| `readMemorySwitch(n)` | 本体設定の読み出し |
| `selfTest()` | セルフテスト（1 分以上続き、その間は表示できない） |
| `raw(...bytes)` | 任意のバイト列を送る |
| `encode(text)` | 文字列をバイト列にする（送信しない） |

### `Canvas`

`new Canvas()` で 160×32 ドットのバッファを作ります。図形のメソッドは `this` を返すので連結できます。最後の引数 `on` に `false` を渡すと消灯で描きます。

| メソッド | 内容 |
|---|---|
| `set(x, y, on?)` / `get(x, y)` | 1 ドットの設定／取得 |
| `line(x0, y0, x1, y1, on?)` | 線 |
| `rect(x, y, w, h, on?)` / `fillRect(...)` | 四角形の枠／塗り |
| `circle(cx, cy, r, on?)` / `fillCircle(...)` | 円の枠／塗り |
| `blit(source, x?, y?, transparent?)` | 別のキャンバスを貼る |
| `clear(on?)` / `invert()` | 全消去／全反転 |
| `Canvas.fromRGBA(data, width, height, { threshold?, invert? })` | RGBA 画像を 2 値化して取り込む |

### エンコーダー

| 関数 | 内容 |
|---|---|
| `encodeShiftJis` | Shift_JIS（`kanji: true` の既定） |
| `encodeKatakana` | ASCII + 半角カナ。ひらがな・全角カタカナは半角カナに置き換える（`kanji: false` の既定） |
| `encodeLatin1` | Latin-1 をそのまま 1 バイトにする（欧文コードページ用） |

## コマンド一覧

`cmd` が対応しているコマンドです。

| 関数 | コマンド | バイト列 |
|---|---|---|
| `initialize()` | ESC @ | `1B 40` |
| `selfTest()` | US @ | `1F 40` |
| `cursorLeft()` / `cursorRight()` | BS / HT | `08` / `09` |
| `cursorUp()` / `cursorDown()` | US LF / LF | `1F 0A` / `0A` |
| `lineStart()` / `lineEnd()` | CR / US CR | `0D` / `1F 0D` |
| `home()` / `bottom()` | HOM / US B | `0B` / `1F 42` |
| `moveTo(column, row)` | US $ | `1F 24 x y` |
| `clear()` / `clearLine()` | CLR / CAN | `0C` / `18` |
| `displayMode(mode)` | US MD1〜MD3 | `1F 01`〜`1F 03` |
| `brightness(level)` | US X | `1F 58 n` |
| `blink(interval)` | US E | `1F 45 n`（n×50ms、255 で消灯） |
| `cursor(visible)` | US C | `1F 43 n` |
| `reverse(enabled)` | US r | `1F 72 n` |
| `setTime(hour, minute)` / `showTime()` | US T / US U | `1F 54 h m` / `1F 55` |
| `codeTable(n)` | ESC t | `1B 74 n` |
| `internationalCharset(n)` | ESC R | `1B 52 n` |
| `defineWindow(n, x1, y1, x2, y2)` | ESC W | `1B 57 n 01 x1 y1 x2 y2` |
| `releaseWindow(n)` | ESC W | `1B 57 n 00` |
| `userDefinedChars(enabled)` | ESC % | `1B 25 n` |
| `defineChars(firstCode, glyphs)` | ESC & | `1B 26 02 c1 c2 [08 d×16]…` |
| `cancelChar(code)` | ESC ? | `1B 3F n` |
| `macroToggle()` | US : | `1F 3A` |
| `macroRun(charInterval, repeatInterval)` | US ^ | `1F 5E n m` |
| `kanjiMode(enabled)` | US ( G fn96 | `1F 28 47 02 00 60 n` |
| `kanjiCodeSystem(system)` | US ( G fn97 | `1F 28 47 02 00 61 n` |
| `memorySwitchRead(n)` | US ( E fn4 | `1F 28 45 02 00 04 n` |
| `memorySwitchShow(n)` | US ( E fn4 | `1F 28 45 02 00 04 n+100` |
| `selectDevice(enabled, device?)` | US ( A | `1F 28 41 03 00 30 n m` |

## 機種の仕様メモ

実機（ブートローダー 2.60）で確認した内容です。

**USB**

- 表示データは **Bulk OUT エンドポイント 3** に生のコマンドを送ります。エンドポイント 1 にも書き込めますが、表示には反映されません。
- 応答は Bulk IN エンドポイント 4 に返ります。応答を返すのは `US ( E` fn4（メモリースイッチ）だけです。
- USB のベンダー制御リクエストを総当たりで送ると本体が再起動します。

**画面**

- 160×32 ドットの液晶（青バックライト）です。半角は 8×16 ドット、全角は 16×16 ドットで、セルの間に隙間はありません。
- ビットマップ表示、UTF-8、文字サイズの変更、画面レイアウトの切り替えには対応していません（上位機種の DM-D70 のみ）。
- 液晶の応答は遅く、表示の切り替えがはっきり見えるまで 200ms ほどかかります。

**コマンドの挙動**

- 外字は `ESC & 2 c1 c2 [x d…]` で定義します。1 列が 2 バイト（上 8 ドット・下 8 ドット、MSB が上）で、幅 `x` は 8 まで指定できます。定義を変えても表示済みのドットは変わりません。
- ウィンドウ（`ESC W`）はカーソルが範囲内にあるときだけ効きます。定義しただけではカーソルは動かず、`US $` は常に画面全体の座標です。
- `US E 255` は表示とバックライトを消します。内容は保持されます。
- `US @`（セルフテスト）はデモ表示が 1 分以上続き、その間に送ったデータは表示されません。
- `US :`（マクロ定義の開始）を送ると、次の `US :` まで `ESC @` を含むすべてが定義に取り込まれ、表示されません。
- 未定義の `US x` / `ESC x` は黙って捨てられます。0x20〜0x7F を総当たりしましたが、資料にないコマンドは見つかりませんでした。
- `GS` と `FS` はコマンドの始まりとして扱われません。その 1 バイトだけが捨てられ、続くバイトは文字として表示されます。
- 単独の制御コードで効くのは BS / HT / LF / HOM / CLR / CR / CAN だけです。

**出典**

- Epson「ESC/POS Command Reference for Customer Displays」
- 上記にない挙動は実機での確認によります。

## 開発

[Bun](https://bun.sh/) を使います。

```sh
bun install
bun test           # テスト
bun run typecheck  # 型検査
bun run build      # dist/ に JS と型定義を出力
```

実機をつないで動かすサンプルです。

```sh
bun run hello     # 2 行表示
bun run demo      # 輝度・点滅・反転・流れる文字・ウィンドウ・マクロ
bun run graphics  # 全画面の図形描画とアニメーション
bun run christmas # クリスマスツリーと雪のアニメーション（Ctrl+C で終了）
bun run aquarium  # 魚が泳ぐ水族館のアニメーション（Ctrl+C で終了）
bun run power-cost # 電気代の表示（仮の値。Ctrl+C で終了）
```

| ファイル | 内容 |
|---|---|
| `src/commands.ts` | コマンドのバイト列ビルダー（`cmd`） |
| `src/display.ts` | 高レベル API（`Display`） |
| `src/canvas.ts` | 描画バッファ（`Canvas`） |
| `src/frame.ts` | キャンバスを外字の並びに変換する処理 |
| `src/encoding.ts` | 文字コードの変換 |
| `src/usb.ts` | WebUSB 互換のトランスポート |
| `src/node.ts` | Node.js / Bun 用の入口 |

## ライセンス

[MIT](./LICENSE)

EPSON はセイコーエプソン株式会社の登録商標です。
