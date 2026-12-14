import UPrimitive from "../un-primitive";
import FVert from "./un-vert";
import FBSPNode, { BspNodeFlags_T, type BSPBrushPolygonDecodeInfo_T, type IBSPNodeCollisionInfo_T, type IBSPNodeDecodeInfo_T, type IBSPNodeSurfaceDecodeInfo_T } from "../bsp/un-bsp-node";
import FBSPSurf from "@chronicle/assets/unreal/bsp/un-bsp-surf";
import { PolyFlags_T, type UPolys } from "../un-polys";
import { BufferValue, type APackage, type Constructable_T, type UExport, FArray, FObjectArray, FPrimitiveArray } from "@l2js/core";
import FZoneProperties, { type IBSPZoneDecodeInfo_T } from "../un-zone-properties";
import FLeaf, { type IBSPLeafDecodeInfo_T } from "../un-leaf";
import FBSPSection from "../bsp/un-bsp-section";
import FLightmapIndex from "./un-lightmap-index";
import FMultiLightmapTexture, { FLightmapTexture } from "./un-multilightmap-texture";
import { generateUUID } from "three/src/math/MathUtils";
import getTypedArrayConstructor from "../utils/typed-arrray-constructor";
import FVector from "../un-vector";
import FBox, { type IBoxDecodeInfo } from "../un-box";
import { DoubleSide, type Side } from "three";
import type { ULevelInfo } from "../un-level-info";
import type { UAActor } from "../un-aactor";
import type { ULight } from "../un-light";
import type { FPlane } from "../un-plane";
import type { FMatrix } from "../un-matrix";
import type { DecodeLibrary, IBaseObjectOrInstanceDecodeInfo, IGeometryDecodeInfo } from "../decode-library";
import type { DecodeLibraryBuilder } from "../decode-library-builder";
import type { IBaseMaterialDecodeInfo, SupportedBlendingTypes_T, UMaterial } from "../un-material";
import type { Vector4Arr } from "../library-types";

export type IBSPSectionDecodeInfo_T = {
    uuid: string,
    sectionName: string;
    priority: "opaque" | "transparent",
    material: string,  // material UUID
    lightmap: string | null,  // lightmap UUID (null if no lightmap)
    geometry: string,  // geometry UUID
    nodeIndices: number[],  // nodes in this section
    isUnlit?: boolean,
    isOutdoor?: boolean,
    isWaterSheet?: boolean,
    skyZone?: string,
    depthTest?: boolean,
    depthWrite?: boolean,
    side?: Side,
    fog?: boolean,
    blendingMode?: SupportedBlendingTypes_T
};

export type IBSPCollisionNodeDecodeInfo_T = { plane: Vector4Arr, children: [number, number], isCsg: boolean, collision?: IBSPNodeCollisionInfo_T, surface?: IBSPNodeSurfaceDecodeInfo_T };
export type IBSPCollisionModelDecodeInfo = {
    bounds: IBoxDecodeInfo;
    rootOutside: boolean;
    nodes: IBSPCollisionNodeDecodeInfo_T[];
};

// const MAX_NODE_VERTICES = 16;       // Max vertices in a Bsp node, pre clipping.
// const MAX_FINAL_VERTICES = 24;      // Max vertices in a Bsp node, post clipping.
const MAX_ZONES = 64;               // Max zones per level.
const TEXEL_SCALE = 512;

const PF_Unlit = 0x00400000; // from UnObj.h line 254
const PF_WaterSheet = 0x00080000; // L2.water.trace 17626640: uniquely marks shipped D3DCULL_NONE water sheets.

const nodeCache = new Array<number>();

class FVectorArray implements Constructable_T {
    declare protected elementCount: number;
    declare protected data: DataView;

    public readonly elementSize = 3 * 4;

    public getElem(index: number, out: FVector): FVector {
        const off = index * this.elementSize;

        out.set(
            this.data.getFloat32(off, true),
            this.data.getFloat32(off + 4, true),
            this.data.getFloat32(off + 8, true),
        );

        return out;
    }

    public getElemCount() { return this.elementCount };

    public load(pkg: APackage): this {
        this.elementCount = pkg.read("compat32");
        this.data = pkg.read(this.elementCount * this.elementSize);

        return this;
    }
}

class FBoxArray implements Constructable_T {
    declare protected elementCount: number;
    declare protected data: DataView;

    public readonly elementSize = 3 * 4 * 2 + 1;

    public getElem(index: number, out: FBox): FBox {
        const off = index * this.elementSize;

        out.min.set(
            this.data.getFloat32(off, true),
            this.data.getFloat32(off + 4, true),
            this.data.getFloat32(off + 8, true),
        );

        out.max.set(
            this.data.getFloat32(off + 12, true),
            this.data.getFloat32(off + 16, true),
            this.data.getFloat32(off + 20, true),
        );

        out.isValid = this.data.getUint8(off + 24) as 0 | 1;

        return out;
    }

    public getElemCount() { return this.elementCount };

    public load(pkg: APackage): this {
        this.elementCount = pkg.read("compat32");
        this.data = pkg.read(this.elementCount * this.elementSize);

        return this;
    }
}



export abstract class UModel extends UPrimitive {
    protected levelInfo: ULevelInfo

    declare protected vectors: FVectorArray;
    declare protected points: FVectorArray;
    declare protected vertices: FArray<FVert>;
    declare protected bspNodes: FArray<FBSPNode>;
    declare protected bspSurfs: FArray<FBSPSurf>;
    declare protected bspSection: FArray<FBSPSection>;
    declare protected lightmaps: FArray<FLightmapIndex>;
    declare protected lightmapTextures: FLightmapTexture[][];
    declare protected numSharedSides: number;
    declare protected polysId: number;
    declare protected zones: FZoneProperties[];
    declare protected bounds: FBoxArray;
    declare protected leafHulls: FPrimitiveArray<"int32">;
    declare protected leaves: FArray<FLeaf>
    declare protected isRootOutside: boolean;
    declare protected isLinked: boolean;

    declare protected lights: FObjectArray;

    public setLevelInfo(levelInfo: ULevelInfo) { this.levelInfo = levelInfo; return this; }
    public getLevelInfo() { return this.levelInfo; }
    public getBspNodes() { return this.bspNodes; }
    public getIsRootOutside() { return this.isRootOutside; }
    public getCollisionBoundingBox(owner?: UAActor): FBox { return owner ? this.boundingBox.transformBy(owner.localToWorld()) : this.boundingBox; }
    public getLeafHull(node: FBSPNode): IBSPNodeCollisionInfo_T {
        const hullIndexList = (this.leafHulls.getTypedArray() as Int32Array).subarray(node.iCollisionBound);
        let hullPlanesCount = 0;

        while (hullIndexList[hullPlanesCount] >= 0) hullPlanesCount++;

        const bounds = new Float32Array(new Int32Array(hullIndexList.slice(hullPlanesCount + 1, hullPlanesCount + 7)).buffer);

        return { flags: [...hullIndexList.slice(0, hullPlanesCount)], bounds: { isValid: true, min: [bounds[0], bounds[1], bounds[2]], max: [bounds[3], bounds[4], bounds[5]] } };
    }

    protected preLoad(pkg: APackage, exp: UExport): void {
        super.preLoad(pkg, exp);

        this.vectors = new FVectorArray();
        this.points = new FVectorArray();
        this.vertices = new FArray(FVert);
        this.bspNodes = new FArray(FBSPNode);
        this.bspSurfs = new FArray(FBSPSurf);
        this.bspSection = new FArray(FBSPSection);
        this.lightmaps = new FArray(FLightmapIndex);
        this.zones = [];
        this.bounds = new FBoxArray();
        this.leafHulls = new FPrimitiveArray(BufferValue.int32);
        this.leaves = new FArray(FLeaf);
        this.lights = new FObjectArray();
    }

    protected doLoad(pkg: APackage, exp: UExport): this {

        // const verArchive = pkg.header.getArchiveFileVersion();
        // const verLicense = pkg.header.getLicenseeVersion();

        // console.assert(verArchive === 123, "Archive version differs, will likely not work.");
        // console.assert(verLicense === 23, "Licensee version differs, will likely not work.");

        pkg.seek(this.readHead, "set");

        super.doLoad(pkg, exp);

        this.vectors.load(pkg);     // 0x78
        this.points.load(pkg);      // 0x88
        this.bspNodes.load(pkg);    // 0x58
        this.bspSurfs.load(pkg);    // 0x98
        this.vertices.load(pkg);    // 0x68

        this.numSharedSides = pkg.read("int32");  // 0x124

        const numZones = pkg.read("int32");       // 0x128

        console.assert(numZones <= MAX_ZONES);

        this.zones = new Array(numZones);

        for (let i = 0; i < numZones; i++)
            this.zones[i] = new FZoneProperties().load(pkg);

        // debugger;

        this.readHead = pkg.tell();
        const polysId = this.polysId = pkg.read("compat32");
        if (polysId > 0) console.assert(pkg.getPackageName(pkg.exports[polysId - 1].idClass) === "Polys");

        // if (polysId !== 0) this.promisesLoading.push(new Promise<void>(async resolve => {
        //     this.polys = await pkg.fetchObject<UPolys>(polysId);
        //     resolve();
        // }));

        this.readHead = pkg.tell();

        this.bounds.load(pkg);
        this.leafHulls.load(pkg);
        this.leaves.load(pkg);

        this.lights.load(pkg);

        // if (this.lights.length !== 0)
        //     debugger;

        this.readHead = pkg.tell();

        this.isRootOutside = pkg.read("int32") != 0;
        this.isLinked = pkg.read("int32") != 0;

        this.readHead = pkg.tell();

        this.bspSection.load(pkg);

        this.readHead = pkg.tell();

        this.lightmaps.load(pkg);

        if (pkg.header.getLicenseeVersion() >= 9)
            this.lightmapTextures = Array.from(new FArray(FMultiLightmapTexture).load(pkg), lightmap => lightmap.textures);
        else // Entry and Ship_Position still use single lightmaps in C4.
            this.lightmapTextures = Array.from(new FArray(FLightmapTexture).load(pkg), texture => {
                const lightmap = texture.staticLightmap;

                return lightmap.data.getElemCount() || lightmap.dataHalfRes.getElemCount() ? [texture] : [];
            });

        this.readHead = pkg.tell();

        pkg.seek(this.readHead, "set");

        // if (this.lightmaps.length > 0)
        //     debugger;

        // debugger;

        return this;
    }

    public getZoneActor(iZone: number) { return this.zones[iZone].zoneActor ?? this.levelInfo; }

    public boxLeavesRecursive(iNode: number, origin: FVector, extent: FVector, outLeaves?: number[]): number[] {
        outLeaves = outLeaves ?? [];
        nodeCache.length = this.bspNodes.length;

        const iNodes = nodeCache;

        let index = 0;

        iNodes[0] = iNode;

        while (index >= 0) {
            iNode = iNodes[index--];

            const node = this.bspNodes[iNode];
            const pushOut = boxPushOut(node.plane, extent);
            const distance = node.plane.dot(origin);

            if (distance < pushOut) {
                if (node.iBack !== -1)
                    iNodes[++index] = node.iBack;
                else if (node.iLeaf[0] !== -1)
                    outLeaves.push(node.iLeaf[0]);
            }

            if (-distance < pushOut) {
                if (node.iFront !== -1)
                    iNodes[++index] = node.iFront;
                else if (node.iLeaf[1] !== -1)
                    outLeaves.push(node.iLeaf[1]);
            }
        }

        return outLeaves;
    }

    public boxLeaves(box: FBox, forcedRegionTag: string = "None", forcedRegion: number = 0): FLeaf[] {
        return this.boxLeafIndices(box, forcedRegionTag, forcedRegion).map(i => this.leaves[i]);
    }

    public getLeafPermeatingLights(leafIndex: number): ULight[] {
        const leaf = this.leaves[leafIndex], lights: ULight[] = [];

        if (leaf.iPermeating >= 0)
            for (let i = leaf.iPermeating; this.lights[i]; i++)
                lights.push((this.lights[i] as ULight).loadSelf());

        return lights;
    }

    public boxLeafIndices(box: FBox, forcedRegionTag: string = "None", forcedRegion: number = 0): number[] {
        if (this.bspNodes.length === 0) return [];

        const origin = box.getCenter();
        const extent = box.getExtents();

        const indices = this.boxLeavesRecursive(0, origin, extent), tag = forcedRegionTag.toLowerCase();
        if (tag === "none" && forcedRegion === 0) return indices;

        return indices.filter(index => {
            const zone = this.leaves[index].iZone;
            if (tag === "none") return zone === forcedRegion;

            const actor = this.zones[zone].zoneActor;
            return actor && actor.loadSelf().zoneTag.toLowerCase() === tag;
        });
    }

    public isCsg(node: FBSPNode): boolean {
        return (node.numVertices > 0) && !(node.flags & (BspNodeFlags_T.NF_IsNew | BspNodeFlags_T.NF_NotCsg));
    }

    public getZoneDecodeInfo(library: DecodeLibrary, uLevelInfo: ULevelInfo): ModelZoneDecodeResult_T {
        const result: ModelZoneDecodeResult_T = { bspLeaves: [], bspZones: [], bspZoneIndexMap: {} };

        this.leaves.forEach((leaf: FLeaf) => {
            const info = leaf.getDecodeInfo();

            if (leaf.iPermeating >= 0)
                for (let i = leaf.iPermeating; this.lights[i]; i++)
                    info.permeatingLights.push(this.lights[i].objectName);

            result.bspLeaves.push(info);
        });
        this.zones.forEach((zone: FZoneProperties, index: number) => {
            const bspZone = zone.getDecodeInfo(library, uLevelInfo);

            result.bspZones.push(bspZone);

            result.bspZoneIndexMap[bspZone.zoneInfo.uuid] = index;
        });

        return result;
    }

    public getNodeSurface(builder: DecodeLibraryBuilder, node: FBSPNode): IBSPNodeSurfaceDecodeInfo_T {
        const surf: FBSPSurf = this.bspSurfs[node.iSurf];
        const vertices = new Float32Array(node.numVertices * 3), point = FVector.make();

        for (let i = 0; i < node.numVertices; i++) {
            this.points.getElem(this.vertices.getElem(node.iVertPool + i).pVertex, point);
            vertices.set([point.x, point.y, point.z], i * 3);
        }

        return { vertices, normal: [surf.plane.x, surf.plane.y, surf.plane.z], material: builder.pullScriptObject(surf.material), nextCoplanar: node.iPlane };
    }

    public hasSurfaceMaterials() { return this.bspSurfs.some((surf: FBSPSurf) => !!surf.material); }

    public getCollisionModelDecodeInfo(builder: DecodeLibraryBuilder): IBSPCollisionModelDecodeInfo {
        const hasMaterials = this.hasSurfaceMaterials();
        const nodes = this.bspNodes.map((node: FBSPNode) => {
            const info: IBSPCollisionNodeDecodeInfo_T = { plane: node.plane.getElements(), children: [node.iFront, node.iBack], isCsg: this.isCsg(node) };

            if (hasMaterials) info.surface = this.getNodeSurface(builder, node);
            if (node.iCollisionBound >= 0) info.collision = this.getLeafHull(node);

            return info;
        });

        return { bounds: this.boundingBox.getDecodeInfo(), rootOutside: this.isRootOutside, nodes };
    }

    public getDecodeInfo(builder: DecodeLibraryBuilder, uLevelInfo: ULevelInfo): ModelDecodeResult_T {
        const library = builder.library;
        const result: ModelDecodeResult_T = Object.assign(this.getZoneDecodeInfo(library, uLevelInfo), {
            bspRootOutside: this.isRootOutside, bspNodes: [], bspAntiPortals: {}, bspPortalPolygons: {}, bspColliders: [], leafActors: [], nodeToSection: [], nodeZoneMasks: [], bspRenderBounds: [], bspSections: [], bspSectionIndexMap: new Map(), geometries: [], materials: []
        });

        this.lightmapTextures.forEach(textures => textures.forEach(texture => builder.pullStaticLightmap(texture.staticLightmap)));

        result.leafActors.length = result.bspLeaves.length;
        result.nodeToSection.length = this.bspNodes.length;
        result.nodeZoneMasks.length = this.bspNodes.length;
        result.bspRenderBounds.length = this.bounds.getElemCount();

        for (let i = 0; i < result.bspLeaves.length; i++)
            result.leafActors[i] = [];

        for (let i = 0; i < this.bspNodes.length; i++)
            result.nodeToSection[i] = -1;

        const _box = FBox.make();

        for (let i = 0, len = this.bounds.getElemCount(); i < len; i++)
            result.bspRenderBounds[i] = this.bounds.getElem(i, _box).getDecodeInfo() ?? { isValid: false, min: [0, 0, 0], max: [0, 0, 0] };

        const sectionMap = new Map<PriorityGroups_T, Map<string, ObjectsForSection_T>>();
        let defaultMaterial: UMaterial = null;
        const brushPolygons = new Map<number, BSPBrushPolygonDecodeInfo_T | null>();
        const hasAntiPortals = this.bspSurfs.some(surf => !!(surf.flags & PolyFlags_T.PF_AntiPortal));
        const portalPosition = FVector.make();

        for (let nodeIndex = 0, ncount = this.bspNodes.length; nodeIndex < ncount; nodeIndex++) {
            const node: FBSPNode = this.bspNodes[nodeIndex];
            const surf: FBSPSurf = this.bspSurfs[node.iSurf];
            const nodeInfo = node.getBSPDecodeInfo(surf.flags) as IBSPNodeDecodeInfo_T;

            nodeInfo.surface = this.getNodeSurface(builder, node);

            nodeInfo.zoneMask = result.nodeZoneMasks[nodeIndex] = node.zoneMask;

            result.bspNodes.push(nodeInfo);

            const isAntiPortal = !!(surf.flags & PolyFlags_T.PF_AntiPortal);
            const isZonePortal = hasAntiPortals && !!(surf.flags & PolyFlags_T.PF_Portal) && node.iZone[0] !== node.iZone[1];
            if (isAntiPortal || isZonePortal) {
                const surface = node.iSurf;
                if (!brushPolygons.has(surface)) brushPolygons.set(surface, this.getBrushPolygon(surface, surf));
                const polygon = brushPolygons.get(surface);

                if (polygon && isAntiPortal) {
                    result.bspAntiPortals[surface] = polygon;
                    nodeInfo.antiPortal = surface;
                }
                if (polygon && isZonePortal) {
                    result.bspPortalPolygons[surface] = polygon;
                    nodeInfo.portalPolygon = surface;
                }
            }

            if (surf.flags & PolyFlags_T.PF_Portal) {
                nodeInfo.portalVertices = [];
                for (let vertexIndex = 0; vertexIndex < node.numVertices; vertexIndex++) {
                    const vert = this.vertices.getElem(node.iVertPool + vertexIndex);
                    const position = this.points.getElem(vert.pVertex, portalPosition);
                    nodeInfo.portalVertices.push(position.x, position.y, position.z);
                }
            }

            if (node.iCollisionBound >= 0) {
                const hulls = this.leafHulls.getTypedArray() as Int32Array;
                const hullIndexList = hulls.subarray(node.iCollisionBound);

                let hullPlanesCount = 0;
                while (hullIndexList[hullPlanesCount] >= 0)
                    hullIndexList[hullPlanesCount++];

                // reinterpret as floats
                const initialVector = new Float32Array(new Int32Array(hullIndexList.slice(hullPlanesCount + 1, hullPlanesCount + 1 + 6)).buffer);
                const hullFlags = hullIndexList.slice(0, hullPlanesCount);

                nodeInfo.collision = {
                    flags: [...hullFlags],
                    bounds: {
                        isValid: true,
                        min: [initialVector[0], initialVector[1], initialVector[2]],
                        max: [initialVector[3], initialVector[4], initialVector[5]]
                    }
                };
            }


            // if (nodeIndex === 14)
            //     debugger;

            // if (!(surf.flags | PolyFlags_T.PF_Unused2)) {
            //     continue
            // }

            if (surf.flags & (
                PolyFlags_T.PF_Invisible |
                // PF_AntiPortal (0x8000000) renders in retail - ToI 23_18 Baium floor slab carries it with live texture+lightmap
                PolyFlags_T.PF_FakeBackdrop | // no skybox
                PolyFlags_T.PF_Unused2        // don't know what this flag is but seems invisible
            )) continue;

            // if (surf.flags === 4194304)
            //     continue

            const zoneIndex = node.iZone[1];
            const zoneProp = this.zones[zoneIndex];
            const zoneActor = zoneProp?.zoneActor;

            const isSkyZone = zoneActor?.tag === "SkyZoneInfo";

            if (library.isSkyLevel && !isSkyZone) continue;

            const skyZone = !library.isSkyLevel && isSkyZone ? zoneActor.uuid : undefined;

            if (node.iCollisionBound >= 0) {
                result.bspColliders.push(nodeInfo.collision.bounds);
            }

            const lightmapIndex: FLightmapIndex = node.iLightmapIndex === undefined ? null : this.lightmaps[node.iLightmapIndex];
            const lightmap = lightmapIndex ? this.lightmapTextures[lightmapIndex.iLightmapTexture]?.[0]?.staticLightmap : null;
            const priority: PriorityGroups_T = /*false &&*/ surf.flags & PolyFlags_T.PF_AddLast ? "transparent" : "opaque";


            if (!surf.material && !defaultMaterial) { // C2 UModel::BuildRenderData 0x1054c84a, 0x1054c8ae.
                const materialClass = this.pkg.loader.getEnginePackage().fetchObjectByType("Class", "Material").loadSelf();

                (materialClass as any).loadDefaults();
                defaultMaterial = materialClass.propertyDict.get("DefaultMaterial") as UMaterial;
                if (!defaultMaterial) throw new Error(`Engine.Material has no DefaultMaterial.`);
            }

            const materialUuid = builder.pullMaterial(surf.material ?? defaultMaterial);
            const lightmapTextureIndex = lightmap ? lightmapIndex.iLightmapTexture : -1;

            // const matInfo = library.materials[library.materials[materialUuid].material];

            // const _decodeMat = decodeTextureAsB64;

            // debugger;

            // PolyFlags used: PF_Unlit | PF_Selected | PF_TwoSided (from UnModel.cpp line 1000)
            const sectionPolyFlags = surf.flags & (PF_Unlit | PolyFlags_T.PF_Selected | PolyFlags_T.PF_TwoSided | PF_WaterSheet);

            const sectionKey = `${materialUuid}/${sectionPolyFlags}/${lightmapTextureIndex}`;

            const isOutdoor = zoneIndex === 0 || (zoneActor && (zoneActor as any).isSunAffected); // zone 0 is LevelInfo (Outdoor)

            // C2 Engine 0x105d8831..0x105d885b groups water by section, zone and FPlane.
            const sheet = sectionPolyFlags & PF_WaterSheet ? `/${zoneIndex}/${nodeInfo.plane.join("/")}` : "";
            const composedKey = `${sectionKey}/${isOutdoor}${skyZone ? `/${skyZone}` : ""}${sheet}`;

            if (!sectionMap.has(priority)) sectionMap.set(priority, new Map());
            const prioritySections = sectionMap.get(priority);

            if (!prioritySections.has(composedKey)) {
                prioritySections.set(composedKey, {
                    material: materialUuid,
                    lightmap: lightmap ? lightmap.uuid : null,
                    polyFlags: sectionPolyFlags,
                    lightmapTextureIndex: lightmapTextureIndex,
                    totalVertices: 0,
                    nodes: [],
                    isOutdoor,
                    skyZone,
                    isWaterSheet: !!(sectionPolyFlags & PF_WaterSheet)
                });
            }

            const vcount = node.numVertices;
            if (vcount <= 0) continue;

            const section = prioritySections.get(composedKey);

            const light: LightmapInfo_T = !lightmap ? null : {
                uuid: lightmap.uuid,
                resolution: { width: lightmap.width, height: lightmap.height },
                offset: { x: lightmapIndex.offsetX, y: lightmapIndex.offsetY },
                size: { width: lightmapIndex.sizeX, height: lightmapIndex.sizeY },
                matrix: lightmapIndex.uvMatrix
            };

            node.iVertexIndex = section.totalVertices;
            section.totalVertices += vcount;
            section.nodes.push({ node, surf, light, nodeIndex });
        }

        const _textureBase = FVector.make(), _position = FVector.make();
        const _textureX: FVector = FVector.make(), _textureY: FVector = FVector.make();
        const _tangentZ: FVector = FVector.make();

        const createSection = (priority: PriorityGroups_T, sectionKey: string, sectionData: ObjectsForSection_T): number => {
            const { material, lightmap, totalVertices, nodes } = sectionData;

            const positions = new Float32Array(totalVertices * 3);
            const normals = new Float32Array(totalVertices * 3);
            const uvs = new Float32Array(totalVertices * 2), uvs2 = new Float32Array(totalVertices * 2);
            const attrNodeIndices = new Uint32Array(totalVertices);

            const TypedIndicesArray = getTypedArrayConstructor(totalVertices);
            const indices: number[] = [];
            const nodeIndices: number[] = [];

            let dstVertices = 0;

            for (const { node, surf, light, nodeIndex } of nodes) {
                const textureBase: FVector = this.points.getElem(surf.pBase, _textureBase);
                const textureX: FVector = this.vectors.getElem(surf.vTextureU, _textureX);
                const textureY: FVector = this.vectors.getElem(surf.vTextureV, _textureY);
                const tangentZ: FVector = this.vectors.getElem(surf.vNormal, _tangentZ);

                const texSize = builder.getMaterialTextureSize(surf.material ?? defaultMaterial);
                const texWidth = texSize?.width ?? TEXEL_SCALE;
                const texHeight = texSize?.height ?? TEXEL_SCALE;

                const fcount = node.numVertices - 2;
                const findex = dstVertices; // Starting vertex index for this node

                for (let vertexIndex = 0, vcount = node.numVertices; vertexIndex < vcount; vertexIndex++) {
                    const vert: FVert = this.vertices.getElem(node.iVertPool + vertexIndex);
                    const position: FVector = this.points.getElem(vert.pVertex, _position);

                    const texB = position.sub(textureBase);
                    const texU = texB.dot(textureX) / texWidth;
                    const texV = texB.dot(textureY) / texHeight;

                    const vOffset = dstVertices * 3, uOffset = dstVertices * 2;

                    position.toArray(positions, vOffset);
                    // Engine.dll 0x8F7E50..0x8F7E94 adjusts the water sheet vertex stream only.
                    if (sectionData.isWaterSheet && position.z > -3870 && position.z < -3670)
                        positions[vOffset + 2] = -3780;

                    tangentZ.toArray(normals, vOffset);

                    uvs[uOffset + 0] = texU;
                    uvs[uOffset + 1] = texV;

                    if (light) {
                        const posLightmapped = position.applyMatrix4(light.matrix);
                        const u = posLightmapped.x / light.size.width, v = posLightmapped.y / light.size.height;
                        const { width, height } = light.resolution;
                        const lmU = light.offset.x / width + u * (light.size.width / width);
                        const lmV = light.offset.y / height + v * (light.size.height / height);
                        uvs2[uOffset + 0] = lmU;
                        uvs2[uOffset + 1] = lmV;
                    }

                    attrNodeIndices[vertexIndex + findex] = nodeIndex;

                    dstVertices++;
                }

                for (let i = 0; i < fcount; i++) {
                    indices.push(findex, findex + i + 2, findex + i + 1);
                }

                // UE2 line 1024: Node.iSection = Section - &Sections(0);
                // const nodeIndex = this.bspNodes.indexOf(node); // Optimized: passed via NodeInfo_T
                if (nodeIndex >= 0 && node.numVertices > 0) {
                    nodeIndices.push(nodeIndex);
                    const sectionIndex = result.bspSections.length;
                    result.nodeToSection[nodeIndex] = sectionIndex;
                    result.bspNodes[nodeIndex].sectionIndex = sectionIndex;
                }
            }

            let finalMaterialUuid: string;
            if (lightmap) {
                finalMaterialUuid = `${material}+LM_${generateUUID()}`;
                result.materials.push([finalMaterialUuid, {
                    materialType: "lightmapped",
                    material: material,
                    lightmap: lightmap,
                    lightmaps: this.lightmapTextures[sectionData.lightmapTextureIndex].map(texture => texture.staticLightmap.uuid),
                } as IBaseMaterialDecodeInfo]);
            } else {
                finalMaterialUuid = material;
            }

            const geometryUuid = generateUUID();
            result.geometries.push([geometryUuid, {
                groups: [[0, indices.length, 0]],
                indices: new TypedIndicesArray(indices),
                attributes: {
                    normals,
                    positions,
                    uvs: lightmap ? [uvs, uvs2] : [uvs],
                    nodeIndex: attrNodeIndices
                }
            }]);

            const sectionInfo: IBSPSectionDecodeInfo_T & { isOutdoor: boolean } = {
                uuid: generateUUID(),
                priority,
                material: finalMaterialUuid,
                lightmap: lightmap,
                geometry: geometryUuid,
                nodeIndices,
                isOutdoor: sectionData.isOutdoor,
                skyZone: sectionData.skyZone,
                isUnlit: !!(sectionData.polyFlags & PF_Unlit),
                isWaterSheet: sectionData.isWaterSheet,
                sectionName: library.isSkyLevel ? `${(nodes[0].surf.material ?? defaultMaterial).name}/${sectionData.polyFlags}/${sectionData.lightmapTextureIndex}` : sectionKey,
                depthWrite: library.isSkyLevel ? false : undefined,
                depthTest: library.isSkyLevel ? false : undefined,
                fog: library.isSkyLevel ? true : undefined,
                side: (library.isSkyLevel || (sectionData.polyFlags & PolyFlags_T.PF_TwoSided) || sectionData.isWaterSheet) ? DoubleSide : undefined,
                blendingMode: library.isSkyLevel ? (!(sectionData.polyFlags & PolyFlags_T.PF_TwoSided) ? "brighten" : "normal") :
                    ((sectionData.polyFlags & PolyFlags_T.PF_Additive) ? "brighten" : undefined),
            };

            const sectionIndex = result.bspSections.length;
            result.bspSections.push(sectionInfo);
            result.bspSectionIndexMap.set(sectionKey, sectionIndex);

            return sectionIndex;
        };

        // Process all sections
        for (const [priority, prioritySections] of sectionMap.entries()) {
            for (const [sectionKey, sectionData] of prioritySections.entries()) {
                createSection(priority, sectionKey, sectionData);
            }
        }


        return result;
    }

    protected getBrushPolygon(surface: number, surf: FBSPSurf): BSPBrushPolygonDecodeInfo_T | null {
        const actor = surf.actor?.loadSelf();
        const brush = actor?.brush?.loadSelf();
        if (!brush || !brush.polysId) return null;

        const polys = brush.pkg.fetchObject<UPolys>(brush.polysId).loadSelf();
        const { normal, vertices } = polys.getPolygon(surf.iBrushPoly);
        const matrix = actor.localToWorld();

        return {
            surface,
            normal: matrix.transformNormal(normal).getElements(),
            vertices: vertices.map(vertex => matrix.transformVector(vertex).getElements())
        };
    }
}

export default UModel;

function boxPushOut(normal: FVector | FPlane, size: FVector) {
    return Math.abs(normal.x * size.x) + Math.abs(normal.y * size.y) + Math.abs(normal.z * size.z);
}

type PriorityGroups_T = "opaque" | "transparent";
type ModelZoneDecodeResult_T = { bspLeaves: IBSPLeafDecodeInfo_T[], bspZones: IBSPZoneDecodeInfo_T[], bspZoneIndexMap: Record<string, number> };
type ModelDecodeResult_T = ModelZoneDecodeResult_T & { bspRootOutside: boolean, bspNodes: IBSPNodeDecodeInfo_T[], bspAntiPortals: Record<number, BSPBrushPolygonDecodeInfo_T>, bspPortalPolygons: Record<number, BSPBrushPolygonDecodeInfo_T>, bspColliders: IBoxDecodeInfo[], leafActors: IBaseObjectOrInstanceDecodeInfo[][], nodeToSection: number[], nodeZoneMasks: bigint[], bspRenderBounds: IBoxDecodeInfo[], bspSections: IBSPSectionDecodeInfo_T[], bspSectionIndexMap: Map<string, number>, geometries: [string, IGeometryDecodeInfo][], materials: [string, IBaseMaterialDecodeInfo][] };
type ObjectsForSection_T = {
    material: string,  // material UUID
    lightmap: string | null,  // lightmap UUID
    polyFlags: number,  // PolyFlags (PF_Unlit | PF_Selected | PF_TwoSided)
    lightmapTextureIndex: number,  // iLightMapTexture index
    totalVertices: number,
    nodes: NodeInfo_T[],
    isOutdoor: boolean,
    skyZone?: string,
    isWaterSheet: boolean
};
type NodeInfo_T = { node: FBSPNode, surf: FBSPSurf, light?: LightmapInfo_T | null, nodeIndex: number };

type LightmapInfo_T = {
    uuid: string,
    offset: { x: number; y: number; },
    resolution: { width: number; height: number; },
    size: { width: number; height: number; },
    matrix: FMatrix
};

// function createOrthonormalBasis(inXAxis: FVector, inYAxis: FVector, inZAxis: FVector) {
//     // Magic numbers for numerical precision.
//     const DELTA = 0.00001;

//     let [XAxis, YAxis, ZAxis] = [inXAxis, inYAxis, inZAxis].map(v => new FVector(v.x, v.y, v.z));

//     // Project the X and Y axes onto the plane perpendicular to the Z axis.
//     XAxis = XAxis.sub(ZAxis.multiplyScalar((XAxis.dot(ZAxis)) / (ZAxis.dot(ZAxis))));
//     YAxis = YAxis.sub(ZAxis.multiplyScalar((YAxis.dot(ZAxis)) / (ZAxis.dot(ZAxis))));

//     // If the X axis was parallel to the Z axis, choose a vector which is orthogonal to the Y and Z axes.
//     if (XAxis.lengthSq() < DELTA * DELTA) {
//         XAxis = YAxis.cross(ZAxis);
//     }

//     // If the Y axis was parallel to the Z axis, choose a vector which is orthogonal to the X and Z axes.
//     if (YAxis.lengthSq() < DELTA * DELTA) {
//         YAxis = XAxis.cross(ZAxis);
//     }

//     // Normalize the basis vectors.
//     XAxis.normalize();
//     YAxis.normalize();
//     ZAxis.normalize();

//     inXAxis.copy(XAxis);
//     inYAxis.copy(YAxis);
//     inZAxis.copy(ZAxis);

//     return [inXAxis, inYAxis, inZAxis];
// }

// function getBasisDeterminantSign(XAxis: FVector, YAxis: FVector, ZAxis: FVector): number {
//     const basis = new Matrix4();

//     basis.elements = [
//         XAxis.x, XAxis.y, XAxis.z, 0,
//         YAxis.x, YAxis.y, YAxis.z, 0,
//         ZAxis.x, ZAxis.y, ZAxis.z, 0,
//         0, 0, 0, 1
//     ];

//     return (basis.determinant() < 0) ? -1.0 : +1.0;
// }
