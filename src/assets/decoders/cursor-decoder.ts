import decodeResources from "./pe-resource-decoder";

type CursorDecodeInfo_T = { data: Uint8Array<ArrayBuffer>, x: number, y: number };

function trimCursor(source: CursorDecodeInfo_T, width: number, height: number): CursorDecodeInfo_T {
    const { data, x, y } = source, dib = new DataView(data.buffer, 22);

    if (dib.getUint16(14, true) !== 8 || dib.getUint32(16, true) !== 0) return source;

    const pixels = 22 + 40 + (dib.getUint32(32, true) || 256) * 4;
    const stride = (width + 3) & ~3, maskStride = ((width + 31) >> 5) * 4;
    const mask = pixels + stride * height;

    if (mask + maskStride * height > data.length) throw new Error(`Invalid cursor mask.`);

    let left = x, right = x, top = y, bottom = y;

    for (let row = 0; row < height; row++) {
        const offset = mask + (height - 1 - row) * maskStride;

        for (let col = 0; col < width; col++) {
            if (data[offset + (col >> 3)] & (0x80 >> (col & 7))) continue;

            left = Math.min(left, col);
            right = Math.max(right, col);
            top = Math.min(top, row);
            bottom = Math.max(bottom, row);
        }
    }

    const w = right - left + 1, h = bottom - top + 1;

    if (w === width && h === height) return source;

    const rowSize = (w + 3) & ~3, maskRowSize = ((w + 31) >> 5) * 4;
    const croppedMask = pixels + rowSize * h, cropped = new Uint8Array(croppedMask + maskRowSize * h);
    const cursor = new DataView(cropped.buffer);

    cropped.set(data.subarray(0, pixels));
    cropped[6] = w % 256;
    cropped[7] = h % 256;
    cursor.setUint16(10, x - left, true);
    cursor.setUint16(12, y - top, true);
    cursor.setUint32(14, cropped.length - 22, true);
    cursor.setInt32(26, w, true);
    cursor.setInt32(30, h * 2, true);
    cursor.setUint32(42, rowSize * h, true);

    for (let row = 0; row < h; row++) {
        const sourceRow = height - 1 - bottom + row, offset = pixels + sourceRow * stride + left;
        const sourceMaskRow = mask + sourceRow * maskStride, croppedMaskRow = croppedMask + row * maskRowSize;

        cropped.set(data.subarray(offset, offset + w), pixels + row * rowSize);
        for (let col = 0; col < w; col++) {
            const sourceCol = left + col;

            if (data[sourceMaskRow + (sourceCol >> 3)] & (0x80 >> (sourceCol & 7)))
                cropped[croppedMaskRow + (col >> 3)] |= 0x80 >> (col & 7);
        }
    }

    return { data: cropped, x: x - left, y: y - top };
}

function decodeCursors(buffer: ArrayBuffer): CursorDecodeInfo_T[] {
    const readResource = decodeResources(buffer);

    return [102, 101, 106, 107, 127, 130, 131].map(id => { // NWindow.dll 0x10038390, cursor table 0x10231ce4.
        const group = readResource(12, id), header = new DataView(group.buffer, group.byteOffset, group.byteLength);

        if (group.length !== 20 || header.getUint16(0, true) !== 0 || header.getUint16(2, true) !== 2 || header.getUint16(4, true) !== 1) throw new Error(`Invalid cursor group ${id}.`);

        const image = readResource(1, header.getUint16(18, true)), dib = new DataView(image.buffer, image.byteOffset, image.byteLength);
        const width = header.getUint16(6, true), height = header.getUint16(8, true) / 2;
        const x = dib.getUint16(0, true), y = dib.getUint16(2, true);

        if (image.length !== header.getUint32(14, true) || dib.getUint32(4, true) !== 40 || dib.getInt32(8, true) !== width || dib.getInt32(12, true) !== height * 2 || width <= 0 || width > 256 || height <= 0 || height > 256 || height % 1 || x >= width || y >= height)
            throw new Error(`Invalid cursor image ${id}.`);

        const data = new Uint8Array(22 + image.length - 4), cursor = new DataView(data.buffer);

        cursor.setUint16(2, 2, true);
        cursor.setUint16(4, 1, true);
        data[6] = width % 256;
        data[7] = height % 256;
        cursor.setUint16(10, x, true);
        cursor.setUint16(12, y, true);
        cursor.setUint32(14, image.length - 4, true);
        cursor.setUint32(18, 22, true);
        data.set(image.subarray(4), 22);

        const source = { data, x, y };

        return id === 130 || id === 131 ? trimCursor(source, width, height) : source;
    });
}

export default decodeCursors;
