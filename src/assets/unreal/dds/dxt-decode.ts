import DDSConstants from "./dds-constants";

const tmpColors = new Uint8Array(16);
const tmpPalette = new Uint32Array(tmpColors.buffer);
const tmpAlpha = new Uint8Array(8);

export function getDXTBlockSize(fourCC: number) {
    switch (fourCC) {
        case DDSConstants.FOURCC_DXT1: return 8;
        case DDSConstants.FOURCC_DXT3:
        case DDSConstants.FOURCC_DXT5: return 16;
        default: return 0;
    }
}

export function getDXTMipSize(fourCC: number, width: number, height: number) {
    return Math.ceil(width / 4) * Math.ceil(height / 4) * getDXTBlockSize(fourCC);
}

function expand5(value: number) {
    return (value << 3) | (value >> 2);
}

function unpack565(color: number, offset: number) {
    const green = (color >> 5) & 0x3f;

    tmpColors[offset] = expand5(color >> 11);
    tmpColors[offset + 1] = (green << 2) | (green >> 4);
    tmpColors[offset + 2] = expand5(color & 0x1f);
}

function readDXT5Alpha(input: Uint8Array, offset: number) {
    const a0 = input[offset], a1 = input[offset + 1];

    tmpAlpha[0] = a0;
    tmpAlpha[1] = a1;

    if (a0 > a1) {
        for (let i = 1; i < 7; i++) tmpAlpha[i + 1] = ((7 - i) * a0 + i * a1) / 7;
    } else {
        for (let i = 1; i < 5; i++) tmpAlpha[i + 1] = ((5 - i) * a0 + i * a1) / 5;
        tmpAlpha[6] = 0;
        tmpAlpha[7] = 255;
    }

    let bits = 0n;
    for (let i = 0; i < 6; i++) bits |= BigInt(input[offset + 2 + i]) << BigInt(8 * i);
    return bits;
}

export function decodeDXT(fourCC: number, width: number, height: number, input: Uint8Array) {
    const blockSize = getDXTBlockSize(fourCC);
    if (!blockSize) return null;

    const rgba = new Uint8Array(width * height * 4);
    const pixels = new Uint32Array(rgba.buffer);
    const isDxt1 = fourCC === DDSConstants.FOURCC_DXT1, isDxt5 = fourCC === DDSConstants.FOURCC_DXT5;
    let offset = 0;

    tmpColors[3] = tmpColors[7] = tmpColors[11] = 255;

    for (let y = 0; y < height; y += 4) {
        for (let x = 0; x < width; x += 4, offset += blockSize) {
            const color = offset + blockSize - 8;
            const c0 = input[color] | (input[color + 1] << 8), c1 = input[color + 2] | (input[color + 3] << 8);
            const transparent = isDxt1 && c0 <= c1;
            const alphaBits = isDxt5 ? readDXT5Alpha(input, offset) : 0n;

            unpack565(c0, 0);
            unpack565(c1, 4);
            tmpColors[15] = transparent ? 0 : 255;

            for (let i = 0; i < 3; i++) {
                const a = tmpColors[i], b = tmpColors[i + 4];

                tmpColors[i + 8] = transparent ? (a + b) / 2 : (2 * a + b) / 3;
                tmpColors[i + 12] = transparent ? 0 : (a + 2 * b) / 3;
            }

            for (let iy = 0; iy < 4 && y + iy < height; iy++) {
                const row = input[color + 4 + iy];
                let pixel = (y + iy) * width + x;

                for (let ix = 0; ix < 4 && x + ix < width; ix++, pixel++) {
                    const index = (row >> (ix * 2)) & 3;

                    pixels[pixel] = tmpPalette[index];
                    if (isDxt1) continue;

                    if (isDxt5) rgba[pixel * 4 + 3] = tmpAlpha[Number((alphaBits >> BigInt((iy * 4 + ix) * 3)) & 7n)];
                    else {
                        const byte = input[offset + iy * 2 + (ix >> 1)];
                        rgba[pixel * 4 + 3] = ((byte >> ((ix & 1) * 4)) & 15) * 17;
                    }
                }
            }
        }
    }

    return rgba;
}

export function readDXTRed(fourCC: number, width: number, data: Uint8Array, offset: number): number {
    const blockSize = getDXTBlockSize(fourCC);
    const x = offset % width, y = Math.floor(offset / width);
    const block = ((x >> 2) + (y >> 2) * ((width + 3) >> 2)) * blockSize + blockSize - 8;
    const index = (data[block + 4 + (y & 3)] >> ((x & 3) * 2)) & 3;
    const c0 = data[block] | (data[block + 1] << 8), c1 = data[block + 2] | (data[block + 3] << 8);
    const red0 = expand5(c0 >> 11), red1 = expand5(c1 >> 11);

    if (index === 0) return red0;
    if (index === 1) return red1;
    if (fourCC === DDSConstants.FOURCC_DXT1 && c0 <= c1) return index === 2 ? Math.floor((red0 + red1) / 2) : 0;

    return index === 2 ? Math.floor((2 * red0 + red1) / 3) : Math.floor((red0 + 2 * red1) / 3);
}
