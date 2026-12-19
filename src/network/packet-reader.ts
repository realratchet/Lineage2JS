export class PacketReader {
    protected readonly view: DataView;
    protected readonly bytes: Uint8Array;
    protected offset = 0;
    protected missing = 0;

    public constructor(bytes: Uint8Array, private readonly isStrict = false) {
        this.bytes = bytes;
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }

    public getRemaining() { return this.bytes.length - this.offset; }
    public getOffset() { return this.offset; }

    protected has(size: number): boolean { // C4 0x103f3160 returns zero for missing game packet fields
        if (this.offset + size <= this.bytes.length) return true;
        if (this.isStrict || ++this.missing > 0xffff) throw new Error(`Packet underflow: need ${size} bytes at ${this.offset}, packet has ${this.bytes.length}.`);

        this.offset = this.bytes.length;

        return false;
    }

    public c(): number { return this.has(1) ? this.view.getUint8(this.offset++) : 0; }
    public h(): number {
        if (!this.has(2)) return 0;

        const value = this.view.getUint16(this.offset, true);
        this.offset += 2;
        return value;
    }
    public peekD() { return this.offset + 4 <= this.bytes.length ? this.view.getInt32(this.offset, true) : 0; }
    public d(): number {
        if (!this.has(4)) return 0;

        const value = this.view.getInt32(this.offset, true);
        this.offset += 4;
        return value;
    }
    public f(): number {
        if (!this.has(8)) return 0;

        const value = this.view.getFloat64(this.offset, true);
        this.offset += 8;
        return value;
    }

    public b(size: number): Uint8Array {
        const value = new Uint8Array(size);

        value.set(this.bytes.subarray(this.offset, this.offset + size));
        this.skip(size);

        return value;
    }

    public S(): string {
        let text = "";

        for (let code = this.h(); code !== 0; code = this.h()) text += String.fromCharCode(code);

        return text;
    }

    public skip(size: number) { if (this.has(size)) this.offset += size; }
}

export default PacketReader;
