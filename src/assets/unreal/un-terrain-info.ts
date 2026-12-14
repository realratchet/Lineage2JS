import { APackage, type Constructable_T, type UExport, FArray, FObjectArray, FPrimitiveArray } from "@l2js/core";
import type { UObject } from "./un-object";
import AInfo from "./un-info";

import FBox from "./un-box";
import FCoords from "./un-coords";
// import FColor from "./un-color";
import UTexture, { type ITextureDecodeInfo } from "./un-texture";
import ETextureFormat from "./un-tex-format";
import GMath from "./un-gmath";
import FRotator from "./un-rotator";
import FVector from "./un-vector";
import { TextureMapAxis_T, UTerrainLayer } from "./un-terrain-layer";
import { dxt1ToRgba, dxt3ToRgba, dxt5ToRgba } from "./dds/dxt-decode";
import type { UDecoLayer } from "./un-deco-layer";
import type { FTIntMap } from "./un-tint-map";
import type { UTerrainSector } from "./un-terrain-sector";
import type { DecodeLibraryBuilder } from "./decode-library-builder";
import type { IBaseObjectDecodeInfo } from "./decode-library";
import type { Vector3Arr } from "./library-types";
import type { IBaseMaterialDecodeInfo } from "./un-material";

export type IMaterialTerrainDecodeInfo = IBaseMaterialDecodeInfo & {
    materialType: "terrain";
    layers: { map: string, alphaMap: string }[]
};

type TerrainInfoDecodeResult_T = { object: IBaseObjectDecodeInfo & { children: IBaseObjectDecodeInfo[] }, material: IMaterialTerrainDecodeInfo, zoneUuid: string };

// const MAP_SIZE_X = 128 * 256;
// const MAP_SIZE_Y = 128 * 256;
const cacheTextureRgba = new WeakMap<object, Uint8Array>();
const cacheTextureData = new WeakMap<object, Uint8Array>();

const tmpFaceNormal1: Vector3Arr = [0, 0, 0];
const tmpFaceNormal2: Vector3Arr = [0, 0, 0];
const tmpVertexNormal: Vector3Arr = [0, 0, 0];

function normalizeTerrainFace(normal: Vector3Arr): Vector3Arr {
    const lengthSq = normal[0] * normal[0] + normal[1] * normal[1] + normal[2] * normal[2];

    if (lengthSq < 1e-8) return FVector.setElements(normal, 0, 0, 0);

    // Core FVector::SafeNormal 0x1014FC9C retains the inverse for Z; X/Y reload its float32 store.
    const inverse = 1 / Math.sqrt(lengthSq);
    const scale = Math.fround(inverse);
    return FVector.setElements(normal, Math.fround(normal[0] * scale), Math.fround(normal[1] * scale), Math.fround(normal[2] * inverse));
}

function getTerrainFaceNormal(a: FVector, b: FVector, c: FVector, normal: Vector3Arr): Vector3Arr {
    const bx = Math.fround(b.x - a.x), by = Math.fround(b.y - a.y), bz = b.z - a.z;
    const cx = c.x - a.x, cy = c.y - a.y, cz = c.z - a.z;
    FVector.setElements(normal, Math.fround(by * cz - bz * cy), Math.fround(bz * cx - bx * cz), Math.fround(bx * cy - by * cx));
    return normalizeTerrainFace(normalizeTerrainFace(normal));
}

function getTextureRgba(texture: any): Uint8Array {
    if (cacheTextureRgba.has(texture)) return cacheTextureRgba.get(texture);

    const data = texture.data;
    let rgba: Uint8Array;

    switch (texture.format) {
        case ETextureFormat.TEXF_DXT1: rgba = dxt1ToRgba(texture.width, texture.height, data); break;
        case ETextureFormat.TEXF_DXT3: rgba = dxt3ToRgba(texture.width, texture.height, data); break;
        case ETextureFormat.TEXF_DXT5: rgba = dxt5ToRgba(texture.width, texture.height, data); break;
        default: return null;
    }

    cacheTextureRgba.set(texture, rgba);

    return rgba;
}

function getTextureRed(texture: any, offset: number): number {
    if (!(offset >= 0 && offset < texture.width * texture.height)) return undefined;

    const isDxt1 = texture.format === ETextureFormat.TEXF_DXT1;
    let data = cacheTextureData.get(texture);

    if (!data) {
        data = texture.data;
        if (data.length < ((texture.width + 3) >> 2) * ((texture.height + 3) >> 2) * (isDxt1 ? 8 : 16)) throw new Error(`Truncated DXT terrain map '${texture.name}'.`);
        cacheTextureData.set(texture, data);
    }

    const x = offset % texture.width, y = Math.floor(offset / texture.width);
    const block = ((x >> 2) + (y >> 2) * ((texture.width + 3) >> 2)) * (isDxt1 ? 8 : 16) + (isDxt1 ? 0 : 8);
    const index = (data[block + 4 + (y & 3)] >> ((x & 3) * 2)) & 3;
    const c0 = data[block] | (data[block + 1] << 8), c1 = data[block + 2] | (data[block + 3] << 8);
    const r0 = (c0 >> 11) & 0x1f, r1 = (c1 >> 11) & 0x1f;
    const red0 = (r0 << 3) | (r0 >> 2), red1 = (r1 << 3) | (r1 >> 2);

    if (index === 0) return red0;
    if (index === 1) return red1;
    if (isDxt1 && c0 <= c1) return index === 2 ? Math.floor((red0 + red1) / 2) : 0;

    return index === 2 ? Math.floor((2 * red0 + red1) / 3) : Math.floor((red0 + 2 * red1) / 3);
}

function getDxt1LayerAlpha(data: Uint8Array, width: number, x: number, y: number) {
    const block = ((x >> 2) + (y >> 2) * (width >> 2)) * 8;
    const index = (data[block + 4 + (y & 3)] >> ((x & 3) * 2)) & 3;
    const c0 = data[block] | (data[block + 1] << 8), c1 = data[block + 2] | (data[block + 3] << 8);

    // Engine.dll 0x9A07B0 interpolates the packed RGB565 words before unpacking.
    let color: number;
    switch (index) {
        case 0: color = c0; break;
        case 1: color = c1; break;
        case 2: color = c0 > c1 ? Math.trunc((2 * c0 + c1 + 1) / 3) : (c0 + c1) >> 1; break;
        case 3: color = c0 > c1 ? Math.trunc((c0 + 2 * c1 + 1) / 3) : 0; break;
        default: throw new Error(`Invalid DXT1 color index '${index}'.`);
    }

    return Math.trunc(((color >> 8 & 0xf8) + (color >> 3 & 0xfc) + ((color & 0x1f) << 3)) / 3);
}

export enum ETerrainRenderMethod_T {
    RM_WeightMap = 0,
    RM_CombinedWeightMap = 1,
    RM_AlphaMap = 2
};

class FTerrainNormalPair implements Constructable_T {
    public normal1 = FVector.make();
    public normal2 = FVector.make();

    public load(pkg: APackage): this {
        this.normal1.load(pkg);
        this.normal2.load(pkg);

        return this;
    }

}

class FTerrainRenderCombination {
    public readonly layers: number[];
    public readonly method: ETerrainRenderMethod_T;

    public constructor(layers: number[], method: ETerrainRenderMethod_T) {
        this.layers = layers.slice();
        this.method = method;
    }
}

export abstract class ATerrainInfo extends AInfo {
    protected readonly cacheTextureSources = new WeakMap<UTexture, any>();
    declare public readonly terrainMap: UTexture;
    declare public readonly terrainScale: FVector;
    declare public readonly layers: UTerrainLayer[];

    declare protected readonly decoLayers: FArray<UDecoLayer>
    declare protected readonly decoLayerOffset: number;
    declare protected readonly showOnTerrain: number;
    declare public readonly quadVisibilityBitmap: FPrimitiveArray<"int32">;
    declare public readonly edgeTurnBitmap: FPrimitiveArray<"int32">;
    declare public readonly mapX: number;
    declare public readonly mapY: number;
    declare public readonly quadVisibilityBitmapOrig: FPrimitiveArray<"int32">;
    declare public readonly edgeTurnBitmapOrig: FPrimitiveArray<"int32">;
    declare protected readonly generatedSectorCounter: number;
    declare protected readonly numIntMap: number;
    declare protected readonly autoTimeGeneration: boolean;
    declare protected readonly tIntMap: FArray<FTIntMap>;
    declare protected readonly tickTime: number;
    declare protected sectors: FObjectArray<UTerrainSector>;
    declare protected readonly showOnInvisibleTerrain: boolean;
    declare protected readonly litDirectional: boolean;
    declare protected readonly disregardTerrainLighting: boolean;
    declare protected readonly randomYaw: boolean;
    declare protected readonly isForcingRender: boolean;
    declare public renderCombinations: FTerrainRenderCombination[];

    public readonly isTerrainInfo = true;

    declare protected sectorsX: number;
    declare protected sectorsY: number;
    declare public toWorld: FCoords;
    declare protected toHeightMap: FCoords;
    declare public heightmapX: number;
    declare public heightmapY: number;

    declare public boundingBox: FBox;
    // public heightmapMin: number;
    // public heightmapMax: number;

    declare protected readonly hasDynamicLight: boolean;
    declare protected readonly forcedRegion: number;
    declare protected readonly inverted: boolean;

    declare public vertices: Array<FVector>;
    declare public faceNormals: Array<FTerrainNormalPair>;
    declare protected faceNormalData: Float32Array;
    // declare public vertexColors: FArray<FColor>;

    // protected _terrainSectorSize: any;
    // protected _decoLayerOffset: any;
    // protected _inverted: any;
    // protected _bKCollisionHalfRes: any;
    // protected _justLoaded: any;
    // protected _decoLayerData: any;
    // protected _sectors: any;
    // protected _vertices: any;
    // protected _heightmapX: any;
    // protected _heightmapY: any;
    // protected _sectorsX: any;
    // protected _sectorsY: any;
    // protected _primitive: any;
    // protected _faceNormals: any;
    // protected _toWorld: any;
    // protected _toHeightmap: any;
    // protected _selectedVertices: any;
    // protected _showGrid: any;
    // protected _quadDomMaterialBitmap: any;
    // protected _renderCombinations: any;
    // protected _vertexStreams: any;
    // protected _vertexColors: any;
    // protected _paintedColor: any;
    // protected _oldTerrainMap: any;
    // protected _oldHeightmap: any;
    // protected _baseHeight: any;
    // protected _vTGruop: any;
    // protected _vTGroupOrig: any;
    // protected _bUpdatedHEdge: any;
    // protected _bUpdatedVEdge: any;
    // protected _bUpdatedZ: any;
    // protected _sectorsOrig: any;
    // protected _toHeightmapOrig: any;
    // protected _nightMapStart: any;
    // protected _dayMapStart: any;

    protected getPropertyMap() {
        return Object.assign({}, super.getPropertyMap(), {
            "TerrainMap": "terrainMap",
            "TerrainScale": "terrainScale",
            "Layers": "layers",

            "SectorsX": "sectorsX",
            "SectorsY": "sectorsY",

            "Sectors": "sectors",

            "DecoLayers": "decoLayers",
            "DecoLayerOffset": "decoLayerOffset",
            "MapX": "mapX",
            "MapY": "mapY",

            "QuadVisibilityBitmap": "quadVisibilityBitmap",         // non-seamless bitamps
            "EdgeTurnBitmap": "edgeTurnBitmap",

            "QuadVisibilityBitmapOrig": "quadVisibilityBitmapOrig", // seamless bitmaps
            "EdgeTurnBitmapOrig": "edgeTurnBitmapOrig",

            "GeneratedSectorCounter": "generatedSectorCounter",
            "NumIntMap": "numIntMap",
            "bAutoTimeGeneration": "autoTimeGeneration",
            "TIntMap": "tIntMap",
            "TickTime": "tickTime",
            "ShowOnInvisibleTerrain": "showOnInvisibleTerrain",
            "LitDirectional": "litDirectional",
            "DisregardTerrainLighting": "disregardTerrainLighting",
            "RandomYaw": "randomYaw",
            "bForceRender": "isForcingRender",
            "bDynamicLight": "hasDynamicLight",
            "ForcedRegion": "forcedRegion",

            "Inverted": "inverted",

            "Vertices": "vertices",
            "FaceNormals": "faceNormals",

            //         "TerrainSectorSize": "_terrainSectorSize",
            //         "DecoLayerOffset": "_decoLayerOffset",
            //         "Inverted": "_inverted",
            //         "bKCollisionHalfRes": "_bKCollisionHalfRes",
            //         "JustLoaded": "_justLoaded",
            //         "DecoLayerData": "_decoLayerData",

            //         "HeightmapX": "_heightmapX",
            //         "HeightmapY": "_heightmapY",

            //         "Primitive": "_primitive",
            //         "ToWorld": "_toWorld",
            //         "ToHeightmap": "_toHeightmap",
            //         "SelectedVertices": "_selectedVertices",
            //         "ShowGrid": "_showGrid",
            //         "QuadDomMaterialBitmap": "_quadDomMaterialBitmap",
            //         "RenderCombinations": "_renderCombinations",
            //         "VertexStreams": "_vertexStreams",
            //         "VertexColors": "_vertexColors",
            //         "PaintedColor": "_paintedColor",
            //         "OldTerrainMap": "_oldTerrainMap",
            //         "OldHeightmap": "_oldHeightmap",
            //         "BaseHeight": "_baseHeight",
            //         "VTGruop": "_vTGruop",
            //         "VTGroupOrig": "_vTGroupOrig",
            //         "bUpdatedHEdge": "_bUpdatedHEdge",
            //         "bUpdatedVEdge": "_bUpdatedVEdge",
            //         "bUpdatedZ": "_bUpdatedZ",
            //         "SectorsOrig": "_sectorsOrig",
            //         "ToHeightmapOrig": "_toHeightmapOrig",
            //         "NightMapStart": "_nightMapStart",
            //         "DayMapStart": "_dayMapStart",
        });
    }

    // protected readStruct(pkg: UPackage, tag: PropertyTag): any {
    //     const exp = new UExport();

    //     exp.objectName = `${ tag.name } [Struct]`;
    //     exp.offset = pkg.tell();
    //     exp.size = tag.dataSize;

    //     switch (tag.structName) {
    //         case "TerrainLayer": return new UTerrainLayer().load(pkg, exp);
    //     }

    //     return super.readStruct(pkg, tag);
    // }

    public getFromBitmap(bitmap: FPrimitiveArray<"int32">, x: number, y: number): boolean {
        let bitIndex = x + y * this.heightmapX;

        return (bitmap.getElem(bitIndex >> 5) & (1 << (bitIndex & 0x1F))) ? true : false;
    }

    public getQuadVisibilityBitmap(x: number, y: number): boolean { return this.getFromBitmap(this.quadVisibilityBitmap, x, y); }
    public getQuadVisibilityBitmapOrig(x: number, y: number): boolean { return this.getFromBitmap(this.quadVisibilityBitmapOrig, x, y); }
    public getEdgeTurnBitmap(x: number, y: number): boolean { return this.getFromBitmap(this.edgeTurnBitmap, x, y); }
    public getEdgeTurnBitmapOrig(x: number, y: number): boolean { return this.getFromBitmap(this.edgeTurnBitmapOrig, x, y); }
    public isInvertedTerrain() { return !!this.inverted; }


    public getTextureSource(texture: UTexture, pixels: boolean = true): any {
        let source = this.cacheTextureSources.get(texture);
        if (source && (!pixels || !source.data?.isLibraryChunk)) return source;
        const builder = (this.pkg.loader as any).decodeLibraryBuilder as DecodeLibraryBuilder;
        source = builder ? builder.getTextureSource(texture, pixels) : texture.loadSelf().getSourceDecodeInfo();
        this.cacheTextureSources.set(texture, source);
        return source;
    }

    protected getTextureMipCount(texture: any): number | undefined {
        return texture && typeof texture.getSourceDecodeInfo === "function" ? this.getTextureSource(texture, false).mipCount : undefined;
    }

    public getLayerAlpha(x: number, y: number, layer: number, alphaMap: UTexture) {
        const reference = alphaMap
            ? alphaMap
            : (layer === -1 ? this.terrainMap : this.layers[layer].alphaMap);

        if (!reference) return 0;
        const texture = this.getTextureSource(reference);

        switch (texture.format) {
            case ETextureFormat.TEXF_L8:
            case ETextureFormat.TEXF_P8:
            case ETextureFormat.TEXF_RGB8:
            case ETextureFormat.TEXF_RGBA8:
            case ETextureFormat.TEXF_DXT1:
            case ETextureFormat.TEXF_DXT3:
            case ETextureFormat.TEXF_DXT5:
                break;
            default: return 0;
        }

        if (layer !== -2) {
            x = Math.floor(x * texture.width / this.heightmapX);
            y = Math.floor(y * texture.height / this.heightmapY);
        }

        if (texture.mipCount <= 0) return 0;

        const data = texture.data;

        if (!data) return 0;

        const offset = x + y * texture.width;

        switch (texture.format) {
            case ETextureFormat.TEXF_L8: return data[offset];
            case ETextureFormat.TEXF_P8: return texture.paletteRed[data[offset]];
            case ETextureFormat.TEXF_RGB8:
            case ETextureFormat.TEXF_RGBA8: return data[offset * 4 + 3];
            case ETextureFormat.TEXF_DXT1:
            case ETextureFormat.TEXF_DXT3:
            case ETextureFormat.TEXF_DXT5: return getTextureRed(texture, offset);
            default: debugger; throw new Error("invalid");
        }
    }

    public getDecorationDensity(x: number, y: number, densityMap: UTexture) {
        const { format, width, height, mipCount, data, paletteRed } = this.getTextureSource(densityMap);
        if (mipCount <= 0 || !data) return 0;

        const scaleX = Math.fround(width / this.heightmapX), scaleY = Math.fround(height / this.heightmapY);
        const samplesX = Math.trunc(scaleX + 0.5), samplesY = Math.trunc(scaleY + 0.5);
        const startX = Math.trunc(x * scaleX), startY = Math.trunc(y * scaleY);
        let alpha = 0, hasBlack = false, hasWhite = false;

        // ATerrainInfo::GetLayerAlpha at 0x9A17A0 samples the texels covered by the quad.
        for (let dy = 0; dy < samplesY; dy++) {
            for (let dx = 0; dx < samplesX; dx++) {
                const u = Math.min(startX + dx, width - 1), v = Math.min(startY + dy, height - 1);
                const offset = u + v * width;

                switch (format) {
                    case ETextureFormat.TEXF_P8: alpha = paletteRed[data[offset]]; break;
                    case ETextureFormat.TEXF_RGBA8: alpha = data[offset * 4 + 3]; break;
                    case ETextureFormat.TEXF_DXT1: alpha = getDxt1LayerAlpha(data, width, u, v); break;
                    default: return 0;
                }

                if (alpha === 0) hasBlack = true;
                else if (alpha === 255) hasWhite = true;
                else return alpha;

                if (hasBlack && hasWhite) return 100;
            }
        }

        return alpha;
    }

    public getTextureColor(x: number, y: number, texture: UTexture): Vector3Arr {
        const source = this.getTextureSource(texture);
        x = Math.floor(x * source.width / this.heightmapX);
        y = Math.floor(y * source.height / this.heightmapY);

        if (source.mipCount <= 0) return [0, 0, 0];

        const data = source.data;
        const offset = (x + y * source.width) * 4;

        switch (source.format) {
            case ETextureFormat.TEXF_RGB8:
            case ETextureFormat.TEXF_RGBA8: return [data[offset + 2] / 255, data[offset + 1] / 255, data[offset] / 255];
            case ETextureFormat.TEXF_DXT1:
            case ETextureFormat.TEXF_DXT3:
            case ETextureFormat.TEXF_DXT5: {
                const rgba = getTextureRgba(source);
                return [rgba[offset] / 255, rgba[offset + 1] / 255, rgba[offset + 2] / 255];
            }
            default: return [0, 0, 0];
        }
    }

    public getRenderCombination(layers: number[], method: ETerrainRenderMethod_T): number {
        // TODO: this can be rewriten without labels
        nextCombo: for (let i = 0, len = this.renderCombinations.length; i < len; i++) {
            const combo = this.renderCombinations[i];
            if (combo.method === method && combo.layers.length === layers.length) {
                for (let j = 0, jLen = layers.length; j < jLen; j++) {
                    if (layers[j] !== combo.layers[j]) {
                        continue nextCombo;
                    }
                }

                return i;
            }
        }

        const newCombo = new FTerrainRenderCombination(layers, method);

        this.renderCombinations.push(newCombo);

        return this.renderCombinations.length - 1;
    }

    public doLoad(pkg: APackage, exp: UExport<ATerrainInfo>) {
        const verArchive = pkg.header.getArchiveFileVersion();
        const verLicense = pkg.header.getLicenseeVersion();

        // console.assert(verArchive === 123, "Archive version differs, will likely not work.");
        // console.assert(verLicense === 23, "Licensee version differs, will likely not work.");

        super.doLoad(pkg, exp);


        this.readHead = pkg.tell();

        this.renderCombinations = [];
        this.boundingBox = FBox.make();
        this.toWorld = FCoords.make();
        this.toHeightMap = FCoords.make();
        // this.vertexColors = new FArray(FColor.class());

        {
            this.sectors = new FObjectArray<UTerrainSector>().load(pkg).loadSelf();

            this.readHead = pkg.tell();

            this.sectors.forEach(sector => {
                this.boundingBox.expandByPoint(sector.boundingBox.min);
                this.boundingBox.expandByPoint(sector.boundingBox.max);
            });

            pkg.seek(this.readHead, "set");

            if (verLicense < 17) {
                // stock layout: Sectors << Vertices << SectorsX/Y << FaceNormals,
                // l2 dropped both arrays at licensee 17 (recomputed in updateVertices)
                const vertexCount = pkg.read("compat32");

                pkg.seek(vertexCount * 12); // FVector
            }

            this.sectorsX = pkg.read("int32");
            this.sectorsY = pkg.read("int32");

            if (verLicense < 17) {
                const normalCount = pkg.read("compat32");

                pkg.seek(normalCount * 24); // FTerrainNormalPair (two FVectors)
            }
        }

        if (verArchive < 0x53) {
            console.warn("Unsupported yet");
            debugger;
        }

        this.toWorld.load(pkg);
        this.toHeightMap.load(pkg);

        if (verArchive < 0x4c) {
            console.warn("Unsupported yet");
            debugger;
        }

        this.heightmapX = pkg.read("int32");
        this.heightmapY = pkg.read("int32");

        if (verArchive > 74 && verArchive < 82) {
            console.warn("Unsupported yet");
            debugger;
        }

        if (verArchive === 86 || verArchive === 87) {
            console.warn("Unsupported yet");
            debugger;
        }

        if (verArchive < 115) {
            console.warn("Unsupported yet");
            debugger;
        }

        if (verArchive < 119) {
            console.warn("Unsupported yet");
            debugger;
        }

        // if (verArchive >= 117) this.vertexColors.load(pkg);
        if (verArchive >= 117) pkg.seek(pkg.read("compat32") * 4);

        this.readHead = pkg.tell();
        // debugger;

        return this;
    }

    protected precomputeLayerWeights() {
        // do we even need this?

        // let numLayers = 0;

        // for (let lcount = this.layers.length; numLayers < lcount; numLayers++) {
        //     const layer = this.layers[numLayers];

        //     if (!layer || !layer.map || !layer.alphaMap || (layer.map.isAlphaTexture || layer.map.isMasked) || !(layer.map instanceof UTexture))
        //         break;

        //     const layerWeightMap = layer.weightMap;

        //     if (
        //         !layerWeightMap ||
        //         layerWeightMap.width != layer.alphaMap.width ||
        //         layerWeightMap.height != layer.alphaMap.height ||
        //         layerWeightMap.format != ETextureFormat.TEXF_RGBA8
        //     ) {
        //         // calculate
        //     }

        //     debugger;
        // }

        // if (!numLayers)
        //     return;
    }
    protected calcLayerTexCoords() {
        // Ground truth implementation from leaked UE source code
        // This matches exactly what the engine does

        const toHeightmapTransposed = this.toHeightMap.transpose();
        // const toHeightmapTransposed = this.toHeightMap; // Do not transpose, we want World -> Heightmap transform
        for (let i = 0, lcount = this.layers.length; i < lcount; i++) {
            const layer = this.layers[i]?.loadSelf();

            if (!layer || !layer.map && !layer.alphaMap) continue;

            if (layer.alphaMap && this.getTextureSource(layer.alphaMap, false).format === ETextureFormat.TEXF_P8) {
                const builder = (this.pkg.loader as any).decodeLibraryBuilder as DecodeLibraryBuilder;
                if (builder && builder.isPackageCaching()) builder.setAlphaPalette(layer.alphaMap);
                else {
                    const palette = layer.alphaMap.loadSelf().palette.loadSelf();
                    for (let p = 0; p < 256; p++) {
                        const colr = palette.colors[p];
                        colr.a = colr.r;
                    }
                }
            }

            // Exact implementation from UE source:
            // FCoords TexCoords = ( GMath.UnitCoords / FRotator( 0.f, Layers[i].TextureRotation, 0.f) );
            const rotator = FRotator.make(0, layer.mapRotation, 0);
            let texCoords = GMath().unitCoords.div(rotator);

            // TexCoords *= ToHeightmap.Transpose();
            texCoords = texCoords.mul(toHeightmapTransposed);

            // TexCoords.XAxis /= Layers[i].UScale;
            // TexCoords.YAxis /= Layers[i].VScale;
            texCoords.xAxis = texCoords.xAxis.divideScalar(layer.scaleW);
            texCoords.yAxis = texCoords.yAxis.divideScalar(layer.scaleH);

            // TexCoords.Origin += FVector( Layers[i].UPan*Layers[i].UScale, Layers[i].VPan*Layers[i].VScale, 0.f ).TransformVectorBy(ToWorld);
            const addOrigin = FVector.make(layer.panW * layer.scaleW, layer.panH * layer.scaleH, 0).transformVectorBy(this.toWorld);
            texCoords.origin = texCoords.origin.add(addOrigin);

            // Handle map axis transformations (exact from UE source)
            switch (layer.mapAxis) {
                case TextureMapAxis_T.TEXMAPAXIS_XY:
                    // No transformation needed for XY
                    break;
                case TextureMapAxis_T.TEXMAPAXIS_XZ:
                    // Exchange Y and Z components
                    [texCoords.origin.y, texCoords.origin.z] = [texCoords.origin.z, texCoords.origin.y];
                    [texCoords.origin.x, texCoords.origin.z] = [texCoords.origin.z, texCoords.origin.x];
                    [texCoords.xAxis.x, texCoords.xAxis.z] = [texCoords.xAxis.z, texCoords.xAxis.x];
                    [texCoords.yAxis.x, texCoords.yAxis.y] = [texCoords.yAxis.y, texCoords.yAxis.x];
                    [texCoords.zAxis.y, texCoords.zAxis.z] = [texCoords.zAxis.z, texCoords.zAxis.y];
                    break;
                case TextureMapAxis_T.TEXMAPAXIS_YZ:
                    // Exchange X and Z components
                    [texCoords.origin.x, texCoords.origin.z] = [texCoords.origin.z, texCoords.origin.x];
                    [texCoords.xAxis.x, texCoords.xAxis.z] = [texCoords.xAxis.z, texCoords.xAxis.x];
                    [texCoords.zAxis.x, texCoords.zAxis.z] = [texCoords.zAxis.z, texCoords.zAxis.x];
                    break;
            }

            // TexCoords = TexCoords * ( GMath.UnitCoords / Layers[i].LayerRotation );
            const layerRotInverse = GMath().unitCoords.div(layer.layerRotation);
            texCoords = texCoords.mul(layerRotInverse);

            // Layers[i].TextureMatrix = TexCoords.Matrix();
            const terrainMatrix = texCoords.matrix();
            layer.terrainMatrix = terrainMatrix;
        }
    }

    public getGlobalVertex(x: number, y: number) { return x + y * this.heightmapX; }
    protected heightmapToWorld(x: number, y: number, z: number) {
        const coords = this.toWorld;

        x -= coords.origin.x;
        y -= coords.origin.y;
        z -= coords.origin.z;

        return FVector.make(x * coords.xAxis.x + y * coords.xAxis.y + z * coords.xAxis.z, x * coords.yAxis.x + y * coords.yAxis.y + z * coords.yAxis.z, x * coords.zAxis.x + y * coords.zAxis.y + z * coords.zAxis.z);
    }
    protected getHeightmap(x: number, y: number) {

        x = Math.min(x, this.heightmapX - 1);
        y = Math.min(y, this.heightmapY - 1);

        const source = this.getTextureSource(this.terrainMap);
        const width = source.width;
        const array = source.data;

        switch (source.format) {
            case ETextureFormat.TEXF_G16:
                const offset = (x + y * width) * 2;     // our byte array is uint16
                const bitA = array[offset];     // least significant bit
                const bitB = array[offset + 1]; // most significant bit

                return (bitB << 8) + bitA;
            case ETextureFormat.TEXF_P8:
                return 256 * array[x + y * width];
            case ETextureFormat.TEXF_RGB8:
                // L2 implementation has more assembly compared to UE
                break;
            default: return 0;
        }

        throw new Error("not yet implemented");
    }

    public getVertexNormal(x: number, y: number) {
        const normal = this.getVertexNormalElements(x, y, tmpVertexNormal);
        return FVector.make(normal[0], normal[1], normal[2]);
    }

    public getVertexNormalElements(x: number, y: number, normal: Vector3Arr) {
        const v = this.getGlobalVertex(x, y) * 6;
        const normals = this.faceNormalData;

        let nx = normals[v] + normals[v + 3], ny = normals[v + 1] + normals[v + 4], nz = normals[v + 2] + normals[v + 5];

        if (x > 0) {
            const n = v - 6;

            nx = (nx + normals[n]) + normals[n + 3];
            ny = (ny + normals[n + 1]) + normals[n + 4];
            nz = (nz + normals[n + 2]) + normals[n + 5];
        }

        if (y > 0) {
            const v = this.getGlobalVertex(x, y - 1) * 6;

            nx = (nx + normals[v]) + normals[v + 3];
            ny = (ny + normals[v + 1]) + normals[v + 4];
            nz = (nz + normals[v + 2]) + normals[v + 5];

            if (x > 0) {
                const n = v - 6;

                nx = (nx + normals[n]) + normals[n + 3];
                ny = (ny + normals[n + 1]) + normals[n + 4];
                nz = (nz + normals[n + 2]) + normals[n + 5];
            }
        }

        FVector.setElements(normal, nx, ny, nz);
        FVector.safeNormalElements(normal, normal);

        if (this.inverted)
            FVector.scaleElements(normal, -1, normal);

        return normal;
    }

    protected updateVertices(startX: number, startY: number, endX: number, endY: number) {

        if (!this.terrainMap)
            return;

        const vCount = this.heightmapX * this.heightmapY;
        const vertices = new Array<FVector>(vCount);
        const faceNormals = new Float32Array(vCount * 6);

        this.getTextureSource(this.terrainMap);

        // debugger;

        for (let y = startY; y < endY; y++) {
            for (let x = startX; x < endX; x++) {
                const vertex = this.heightmapToWorld(x, y, this.getHeightmap(x, y));
                vertex.x = Math.fround(vertex.x);
                vertex.y = Math.fround(vertex.y);
                vertex.z = Math.fround(vertex.z);
                vertices[this.getGlobalVertex(x, y)] = vertex;

                if (x > 0 && y > 0) {
                    const normIdx = this.getGlobalVertex(x - 1, y - 1) * 6;
                    let normal1: Vector3Arr, normal2: Vector3Arr;
                    if (this.getEdgeTurnBitmap(x - 1, y - 1)) {
                        // 124, 423
                        normal1 = getTerrainFaceNormal(vertices[this.getGlobalVertex(x - 1, y - 1)], vertices[this.getGlobalVertex(x, y - 1)], vertices[this.getGlobalVertex(x - 1, y)], tmpFaceNormal1);
                        normal2 = getTerrainFaceNormal(vertices[this.getGlobalVertex(x - 1, y)], vertices[this.getGlobalVertex(x, y - 1)], vertices[this.getGlobalVertex(x, y)], tmpFaceNormal2);
                    } else {
                        // 123, 134
                        normal1 = getTerrainFaceNormal(vertices[this.getGlobalVertex(x - 1, y - 1)], vertices[this.getGlobalVertex(x, y - 1)], vertices[this.getGlobalVertex(x, y)], tmpFaceNormal1);
                        normal2 = getTerrainFaceNormal(vertices[this.getGlobalVertex(x - 1, y - 1)], vertices[this.getGlobalVertex(x, y)], vertices[this.getGlobalVertex(x - 1, y)], tmpFaceNormal2);
                    }
                    faceNormals[normIdx] = normal1[0];
                    faceNormals[normIdx + 1] = normal1[1];
                    faceNormals[normIdx + 2] = normal1[2];
                    faceNormals[normIdx + 3] = normal2[0];
                    faceNormals[normIdx + 4] = normal2[1];
                    faceNormals[normIdx + 5] = normal2[2];
                }
            }
        }

        this.faceNormalData = faceNormals;
        this.vertices = vertices;
    }

    public getSWMapXY(s: number, w: number): [number, number] {
        const x = Math.floor((s + 11 * 32768) * (1 / 32768) + 9.0);
        const y = Math.floor((w + 9 * 32768) * (1 / 32768) + 9.0);

        return [x, y];
    }

    protected updateTriangles(startX: number, startY: number, endX: number, endY: number) {
        //!! make this faster
        for (const sector of this.sectors) {
            sector.loadSelf();

            if (
                sector.offsetX > endX ||
                sector.offsetY > endY ||
                sector.offsetX + sector.quadsX < startX ||
                sector.offsetY + sector.quadsY < startY
            )
                continue;

            // if( UpdateLighting )
            //     Sectors(i)->StaticLight(1);
            // Sectors(i)->GenerateTriangles();

            sector.generateTriangles();
        }
    }

    protected combineLayerWeights() { throw new Error("not yet implemented"); }

    public postLoad(pkg: APackage, exp: UExport<UObject>) {
        super.postLoad(pkg, exp);

        let startX = 0, startY = 0;
        let endX = this.heightmapX, endY = this.heightmapY;

        // debugger;
        // this.precomputeLayerWeights(); -- not used in seamless terrain
        // debugger;
        this.calcLayerTexCoords();
        const bitmapCount = Math.trunc(this.heightmapX * this.heightmapY / 32);

        if (this.quadVisibilityBitmap.getElemCount() !== bitmapCount) {
            (this.quadVisibilityBitmap as any).array = new DataView(new ArrayBuffer(bitmapCount * 4));
            this.quadVisibilityBitmap.getTypedArray().fill(-1);
        }

        if (this.edgeTurnBitmap.getElemCount() !== bitmapCount)
            (this.edgeTurnBitmap as any).array = new DataView(new ArrayBuffer(bitmapCount * 4));

        // debugger;
        this.updateVertices(startX, startY, endX, endY);

        // ATerrainInfo::PostLoad 0x106E4030 prepares both visibility roles before GenerateTriangles.
        const visibility = (this.quadVisibilityBitmap as any).array as DataView;
        const lastRow = Math.trunc(this.heightmapX / 32) * (this.heightmapY - 1);

        for (let i = 0; i < bitmapCount; i++) {
            let value = visibility.getInt32(i * 4, true);

            if (i % 8 === 7) value |= 0x80000000;
            if (i >= lastRow) value = -1;

            visibility.setInt32(i * 4, value, true);
        }

        (this.quadVisibilityBitmapOrig as any).array = new DataView(this.quadVisibilityBitmap.getArrayBufferSlice());
        (this.edgeTurnBitmapOrig as any).array = new DataView(this.edgeTurnBitmap.getArrayBufferSlice());

        // debugger;
        this.updateTriangles(startX, startY, endX, endY);
        // debugger;
        // this.combineLayerWeights(); -- not used in seamless terrain

        this.getSWMapXY(this.location.x, this.location.y);

        // debugger;
    }

    public getTerrainSectorIndex(sector: UTerrainSector): number { return this.sectors.indexOf(sector); }

    public getDecodeInfo(builder: DecodeLibraryBuilder): TerrainInfoDecodeResult_T {
        const library = builder.library;
        const terrainLayers = this.layers.filter(x => x);
        const layerCount = terrainLayers.length;

        // Force recalculation of texture matrices to ensure they use loaded layer data
        this.calcLayerTexCoords();

        const terrainUuid = builder.pullMaterial(this.terrainMap);
        const iTerrainMap = library.materials[terrainUuid] as ITextureDecodeInfo;
        const terrainData = new Uint16Array(iTerrainMap.buffer);
        const edgeTurnBitmap = this.edgeTurnBitmap.getTypedArray();
        const heightmapData = { info: iTerrainMap, data: terrainData, edgeTurns: edgeTurnBitmap };

        const layers: { map: string, alphaMap: string }[] = new Array(layerCount);

        for (let k = 0; k < layerCount; k++) {
            const layer = terrainLayers[k].loadSelf();

            // if (k !== 10) {
            //     layers[k] = { map: null, alphaMap: null };
            //     continue;
            // }

            if (!layer.map && !layer.alphaMap) {
                layers[k] = { map: null, alphaMap: null };
                continue;
            }

            // non-texture maps (shaders) have no mipmaps, only skip when both sides
            // are plain textures without any texture data
            if (this.getTextureMipCount(layer.map) === 0 && this.getTextureMipCount(layer.alphaMap) === 0) {
                layers[k] = { map: null, alphaMap: null };
                continue;
            }

            layers[k] = {
                map: builder.pullMaterial(layer.map),
                alphaMap: builder.pullMaterial(layer.alphaMap)
            };

            // if (layers[k].alphaMap && !layers[k].map)
            //     debugger;
        }



        const materialInfo = {
            name: this.uuid,
            materialType: "terrain",
            layers
        } as IMaterialTerrainDecodeInfo;

        const sectors = this.sectors.map(sector => sector.loadSelf());
        const children: IBaseObjectDecodeInfo[] = sectors.map(sector => builder.pullTerrainSector(sector, this, heightmapData));

        this.decoLayers?.forEach(layer => {
            if (!layer) return;

            const decorations = layer.loadSelf().getDecodeInfo(builder, this, sectors, this.decoLayerOffset || 0);
            children.push(...decorations);
        });

        const decodeInfo: IBaseObjectDecodeInfo & { children: IBaseObjectDecodeInfo[] } = {
            uuid: this.uuid,
            type: "TerrainInfo",
            name: this.objectName,
            // position,
            children
        };

        // debugger;

        return { object: decodeInfo, material: materialInfo, zoneUuid: this.getZone().uuid };
    }
}

export default ATerrainInfo;
