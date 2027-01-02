import DDSConstants from "@l2js/engine/dds/dds-constants";
import { readDDSHeader } from "@l2js/engine/dds/dds-texture";
import { decodeDXT, getDXTBlockSize, getDXTMipSize } from "@l2js/engine/dds/dxt-decode";

export function decodeCrest(crestId: number, data: Uint8Array) {
    if (data.length < DDSConstants.HEADER_SIZE) throw new Error(`Invalid crest DDS length ${data.length}`);
    const header = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const dds = readDDSHeader(header);
    const width = dds.width >>> 0, height = dds.height >>> 0, fourCC = dds.fourCC;
    const blockSize = getDXTBlockSize(fourCC);

    if (header.getUint32(0, true) !== DDSConstants.FOURCC_DDS || !(header.getUint32(8, true) & DDSConstants.DDSD_LINEARSIZE) || !width || !height || width & (width - 1) || height & (height - 1) || !blockSize)
        throw new Error(`Invalid crest DDS ${crestId}`);
    const mipCount = header.getUint32(28, true) || 1;
    let mipWidth = width, mipHeight = height, remaining = data.length - DDSConstants.HEADER_SIZE;

    if (mipCount > remaining / blockSize) throw new Error(`Invalid crest DDS mip count ${crestId}`);
    for (let index = 0; index < mipCount; index++) {
        const size = getDXTMipSize(fourCC, mipWidth, mipHeight);

        if (size > remaining) throw new Error(`Truncated crest DDS mip ${crestId}`);
        remaining -= size;
        mipWidth = Math.ceil(mipWidth / 2);
        mipHeight = Math.ceil(mipHeight / 2);
    }

    const rgba = decodeDXT(fourCC, width, height, data.subarray(DDSConstants.HEADER_SIZE));

    if (!rgba) throw new Error(`Unsupported crest DDS ${crestId}`);
    return { width, height, rgba };
}
