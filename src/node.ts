/** Node/Bun 用の入口。`usb` パッケージで DM-D30 を探して開く。 */
import { Display, type DisplayOptions } from "./display.ts";
import { DM_D30_PRODUCT_ID, EPSON_VENDOR_ID, UsbTransport, type UsbTransportOptions } from "./usb.ts";

export * from "./index.ts";

export interface FindUsbOptions extends UsbTransportOptions {
  vendorId?: number;
  productId?: number;
  /** 複数台つないでいる場合にシリアル番号で選ぶ。 */
  serialNumber?: string;
}

/** `usb` パッケージで DM-D30 を探して開く。 */
export async function openUsbTransport(options: FindUsbOptions = {}): Promise<UsbTransport> {
  const { usb } = await import("usb");
  const vendorId = options.vendorId ?? EPSON_VENDOR_ID;
  const productId = options.productId ?? DM_D30_PRODUCT_ID;
  const device = (await usb.getDevices()).find(
    (d) =>
      d.vendorId === vendorId &&
      d.productId === productId &&
      (options.serialNumber == null || d.serialNumber === options.serialNumber),
  );
  if (!device) {
    const id = [vendorId, productId].map((n) => n.toString(16).padStart(4, "0")).join(":");
    throw new Error(`USB デバイス ${id} が見つかりません。接続を確認してください。`);
  }
  try {
    return await UsbTransport.open(device as unknown as USBDevice, options);
  } catch (e) {
    if (String(e).includes("permission denied")) {
      throw new Error("USB デバイスを開く権限がありません。udev ルールを追加してください（README を参照）。", {
        cause: e,
      });
    }
    throw e;
  }
}

/** USB 接続の DM-D30 を開いて `Display` を返す。 */
export async function openDisplay(options: FindUsbOptions & DisplayOptions = {}): Promise<Display> {
  return new Display(await openUsbTransport(options), options);
}
