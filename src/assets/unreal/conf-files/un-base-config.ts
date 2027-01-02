import { fetchAssetBuffer } from "../asset-handle";
import { UEncodedFile } from "@l2js/core";

let decoder: TextDecoder = null;

const ENCODED_TRAILER_SIZE = 20;

function getInstance() { return decoder = decoder ?? new TextDecoder("euc-kr"); }

export abstract class BaseConfigFile extends UEncodedFile {
    protected decoder = getInstance();
    protected readArrayBuffer() {
        return fetchAssetBuffer(this.path);
    }

    public toBuffer(): ArrayBuffer { throw new Error("Method not implemented."); }

    protected decodeConfig() {
        const trailer = this.version?.startsWith("1") ? ENCODED_TRAILER_SIZE : 0;

        return this.decoder.decode(new Uint8Array(this.buffer, this.contentOffset, this.buffer.byteLength - this.contentOffset - trailer));
    }

    public async decode(): Promise<this> {
        if (this.buffer) return this;
        if (this.promiseDecoding) {
            await this.promiseDecoding;
            return this;
        }

        const readable = this.asReadable();

        await readable._doDecode();

        Object.assign(this, readable, { isReadable: false });

        return this;
    }
}

export default BaseConfigFile;
