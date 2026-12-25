/// <reference types="w3c-web-usb" preserve="true" />
import type { Transport } from "./transport.ts";

export const EPSON_VENDOR_ID = 0x04b8;
export const DM_D30_PRODUCT_ID = 0x0202;
/** 表示データを受け付ける Bulk OUT（実機で確認。EP1 側は書き込めるが表示には反映されない）。 */
export const DM_D30_ENDPOINT_OUT = 3;
export const DM_D30_ENDPOINT_IN = 4;

export interface UsbTransportOptions {
  /** 使用するインターフェース番号。既定 0。 */
  interfaceNumber?: number;
  /** Bulk OUT エンドポイント番号（方向ビットなし）。既定 3（DM-D30 の表示データ用。EP1 に送っても表示されない）。 */
  endpointOut?: number;
  /** Bulk IN エンドポイント番号（方向ビットなし）。既定 4。 */
  endpointIn?: number;
}

/**
 * WebUSB の `USBDevice` を使うトランスポート。
 * Node/Bun では `usb` パッケージ、ブラウザでは `navigator.usb` のデバイスをそのまま渡せる。
 */
export class UsbTransport implements Transport {
  private constructor(
    readonly device: USBDevice,
    private readonly interfaceNumber: number,
    private readonly endpointOut: number,
    private readonly endpointIn: number,
  ) {}

  static async open(device: USBDevice, options: UsbTransportOptions = {}): Promise<UsbTransport> {
    const interfaceNumber = options.interfaceNumber ?? 0;
    await device.open();
    try {
      if (device.configuration == null) await device.selectConfiguration(1);
      await device.claimInterface(interfaceNumber);

      return new UsbTransport(
        device,
        interfaceNumber,
        options.endpointOut ?? DM_D30_ENDPOINT_OUT,
        options.endpointIn ?? DM_D30_ENDPOINT_IN,
      );
    } catch (e) {
      await device.close().catch(() => {});
      throw e;
    }
  }

  async write(data: Uint8Array): Promise<void> {
    const result = await this.device.transferOut(this.endpointOut, data as Uint8Array<ArrayBuffer>);
    if (result.status !== "ok") throw new Error(`USB 送信に失敗しました: ${result.status}`);
  }

  /** タイムアウトで待つのをやめた受信。次の `read` で引き継がないと、届いたデータが捨てられる。 */
  private pendingIn: Promise<USBInTransferResult> | undefined;

  async read(_length: number, timeoutMs = 500): Promise<Uint8Array> {
    const transfer = (this.pendingIn ??= this.device.transferIn(this.endpointIn, 64));
    transfer.catch(() => {});
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), timeoutMs);
    });
    try {
      const result = await Promise.race([transfer, timeout]);
      if (!result) return new Uint8Array(0);
      this.pendingIn = undefined;
      if (!result.data) return new Uint8Array(0);
      return new Uint8Array(result.data.buffer, result.data.byteOffset, result.data.byteLength);
    } catch (e) {
      this.pendingIn = undefined;
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  async close(): Promise<void> {
    try {
      await this.device.releaseInterface(this.interfaceNumber);
    } finally {
      await this.device.close();
    }
  }
}
