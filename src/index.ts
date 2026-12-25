/**
 * 実行環境に依存しない入口（ブラウザの WebUSB でも使える）。
 * Node/Bun で USB デバイスを探して開く `openDisplay` は `epson-dm-d30/node` にある。
 */
export { CELL_HEIGHT, CELL_WIDTH, COLUMNS, Canvas, ROWS, SCREEN_HEIGHT, SCREEN_WIDTH } from "./canvas.ts";
export { cmd, concat, glyph, parseMemorySwitchReply, type DisplayMode } from "./commands.ts";
export { Display, type Align, type DisplayOptions } from "./display.ts";
export { encodeKatakana, encodeLatin1, encodeShiftJis, toHalfWidthKana, type Encoder } from "./encoding.ts";
export { encodeFrame, type FrameState } from "./frame.ts";
export { BufferTransport, type Transport } from "./transport.ts";
export {
  DM_D30_ENDPOINT_IN,
  DM_D30_ENDPOINT_OUT,
  DM_D30_PRODUCT_ID,
  EPSON_VENDOR_ID,
  UsbTransport,
  type UsbTransportOptions,
} from "./usb.ts";
