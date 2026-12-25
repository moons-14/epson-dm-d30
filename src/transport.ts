/** ディスプレイへバイト列を届ける経路の抽象。USB 以外（シリアル等）にも差し替えられる。 */
export interface Transport {
  write(data: Uint8Array): Promise<void>;
  /** 届いているデータを読み取る（`length` は目安）。`timeoutMs` 以内に何も来なければ空配列を返す。 */
  read?(length: number, timeoutMs?: number): Promise<Uint8Array>;
  close(): Promise<void>;
}

/** 送信内容を溜めるだけのトランスポート（テストやバイト列のダンプ用）。 */
export class BufferTransport implements Transport {
  readonly chunks: Uint8Array[] = [];

  async write(data: Uint8Array): Promise<void> {
    this.chunks.push(data.slice());
  }

  async close(): Promise<void> {}

  get bytes(): Uint8Array {
    const out = new Uint8Array(this.chunks.reduce((n, c) => n + c.length, 0));
    let offset = 0;
    for (const c of this.chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }

  clear(): void {
    this.chunks.length = 0;
  }
}
