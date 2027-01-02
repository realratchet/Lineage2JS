import DDSConstants from "./dds-constants";
import { decodeDXT } from "./dxt-decode";
import type { DecodeLibrary } from "../decode-library";
import type { ITextureDecodeInfo, IDataTextureDecodeInfo, IAnimatedSpriteDecodeInfo } from "../un-texture";

export function readDDSHeader(header: DataView) {
    return { width: header.getInt32(16, true), height: header.getInt32(12, true), fourCC: header.getInt32(84, true) };
}

export function decodeDDSPixels(buffer: ArrayBuffer) {
    const { width, height, fourCC } = readDDSHeader(new DataView(buffer));
    const input = new Uint8Array(buffer, DDSConstants.HEADER_SIZE);
    const rgba = decodeDXT(fourCC, width, height, input);

    return { width, height, fourCC, rgba };
}

export function convertDDSTextureInfo(info: ITextureDecodeInfo): boolean {
    if (info.textureType !== "dds") return false;

    const { width, height, rgba } = decodeDDSPixels(info.buffer);
    if (!rgba) return false;

    const dataInfo = info as IDataTextureDecodeInfo;

    dataInfo.textureType = "rgba";
    dataInfo.buffer = rgba.buffer;
    dataInfo.width = width;
    dataInfo.height = height;
    dataInfo.format = "rgba";

    return true;
}

export function convertDDSMaterialsToRGBA(library: DecodeLibrary) {
    for (const [id, info] of Object.entries(library.materials)) {
        if (!info || info.materialType !== "sprite" && (info as ITextureDecodeInfo).textureType !== "dds") continue;

        const textures = info.materialType === "sprite" ? (info as IAnimatedSpriteDecodeInfo).sprites.map(texture => Object.assign({}, texture)) : [Object.assign({}, info) as ITextureDecodeInfo];

        library.materials[id] = info.materialType === "sprite" ? Object.assign({}, info, { sprites: textures }) : textures[0];

        for (const texture of textures) {
            try {
                convertDDSTextureInfo(texture);
            } catch (e) {
                console.warn(`[DXT] Failed to convert texture '${texture.name}' to RGBA:`, e);
            }
        }
    }
}
