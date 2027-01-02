import computePointNormals from "../../decoders/point-normals";
import { BufferValue, type APackage, type UExport, FArray, FArrayLazy, FIndexArray, FPrimitiveArray, FPrimitiveArrayLazy, Constructable_T } from "@l2js/core";
import getTypedArrayConstructor from "../utils/typed-arrray-constructor";
import { generateUUID } from "three/src/math/MathUtils";
import ULodMesh from "../un-lod-mesh";
import FQuaternion from "../un-quaternion";
import FRawIndexBuffer from "../un-raw-index-buffer";
import FVector from "../un-vector";
import type { UMeshAnimation, IAnimationNotifyDecodeInfo, ISkinNotifyDecodeInfo } from "./un-mesh-animation";
import type { UStaticMeshMaterial, IMaterialGroupDecodeInfo } from "../un-material";
import type { DecodeLibraryBuilder } from "../decode-library-builder";
import type { IGeometryDecodeInfo, IBaseObjectDecodeInfo } from "../decode-library";
import type { ArrGeometryGroup, Vector3Arr, QuaternionArr } from "../library-types";
import type { IDynamicHairConfigDecodeInfo } from "../conf-files/un-conf-hair";

export type IAnimationSequenceDecodeInfo = { attackEffectFrame: number; attackEndEffectFrame: number; isFaceRotation: boolean; framerate: number; groupNames: string[]; };
export type IDynamicHairDecodeInfo = { type: number; config: IDynamicHairConfigDecodeInfo; };
export type ISkinnedMeshObjectDecodeInfo = IBaseObjectDecodeInfo & {
    type: "SkinnedMesh";
    geometry: string;
    materials?: string;
    skeleton: IBoneDecodeInfo[];
    animations: Record<string, IKeyframeDecodeInfo_T[]>;
    animationSequences: Record<string, IAnimationSequenceDecodeInfo>;
    animationNotifies: Record<string, IAnimationNotifyDecodeInfo[]>;
    skinNotifies: Record<string, ISkinNotifyDecodeInfo>;
    skinMaterials?: Record<number, string>;
    animationSet?: string;
    meshScale: Vector3Arr;
    meshOrigin: Vector3Arr;
    tagAliases: string[];
    tagNames: string[];
    tagOrigins: Vector3Arr[];
    meshRotOrigin: Vector3Arr;
    meshRotOriginQuaternion: QuaternionArr;
    boneSimulationType: number;
    sk_unkArr11: number[];
    reducedModels?: ReducedModels_T;
    weaponLength?: number;
    dynamicHair?: IDynamicHairDecodeInfo;
    scaledGlow?: number;
    ambient?: {
        glow: number,
        isUnlit: boolean
    };
};

export type ReducedModels_T = { path: string, detail: number, displayFactors: number[], hysteresis: number[] };

export type IBoneDecodeInfo = IBaseObjectDecodeInfo & {
    type: "Bone",
    name: string,
    position: Vector3Arr,
    quaternion: QuaternionArr,
    scale: Vector3Arr,
    parent: number
};

export type IKeyframeDecodeInfo_T = {
    name: string,
    times: Float32Array,
    values: Float32Array,
    type: "Vector" | "Quaternion"
};

export type SkeletalMeshDecodeResult_T = { object: ISkinnedMeshObjectDecodeInfo, geometry: IGeometryDecodeInfo, material: IMaterialGroupDecodeInfo };
export type SkinIndexArray_T = Uint8Array | Uint16Array | Uint32Array;

class FMeshVector implements Constructable_T {
    public x: number;
    public y: number;
    public z: number;

    public load(pkg: APackage): this {
        this.x = pkg.read("float");
        this.y = pkg.read("float");
        this.z = pkg.read("float");

        return this;
    }
}

class FMeshCoords implements Constructable_T {
    public origin = new FMeshVector();
    public xAxis = new FMeshVector();
    public yAxis = new FMeshVector();
    public zAxis = new FMeshVector();

    public load(pkg: APackage): this {
        this.origin.load(pkg);
        this.xAxis.load(pkg);
        this.yAxis.load(pkg);
        this.zAxis.load(pkg);

        return this;
    }
}

class FWeightIndex implements Constructable_T {
    public boneInfIndices: FPrimitiveArray<"uint16"> = new FPrimitiveArray(BufferValue.uint16);
    public startBoneInf: number;

    public load(pkg: APackage): this {
        this.boneInfIndices.load(pkg);
        this.startBoneInf = pkg.read("uint32");

        return this;
    }
}

class FBoneInfluence implements Constructable_T {
    public boneWeight: number;
    public boneIndex: number;

    public load(pkg: APackage): this {
        this.boneWeight = pkg.read("uint16");
        this.boneIndex = pkg.read("uint16");

        return this;
    }
}

class FJointPos implements Constructable_T {
    public rotation: FQuaternion;
    public position: FVector;
    public scale: FVector;
    public length: number;

    public load(pkg: APackage): this {
        this.rotation = FQuaternion.make().load(pkg);
        this.position = FVector.make().load(pkg);
        this.length = pkg.read("float");
        this.scale = FVector.make().load(pkg);

        this.scale.set(1, 1, 1);

        return this;
    }

}

class FMeshBone implements Constructable_T {
    public boneName: string;
    public flags: number;
    public bonePos = new FJointPos();
    public numChildren: number;
    public parentIndex: number;

    public load(pkg: APackage): this {
        const nameIndex = pkg.read("compat32");
        this.boneName = pkg.nameTable[nameIndex].name as string;

        this.flags = pkg.read("uint32");

        this.bonePos.load(pkg);

        this.numChildren = pkg.read("uint32");
        this.parentIndex = pkg.read("uint32");

        return this;
    }
}

class FMeshNorm implements Constructable_T {
    public x = 10;
    public y = 10;
    public z = 10;

    public v: number;

    public load(pkg: APackage): this {
        this.v = pkg.read("uint32");

        return this;
    }
}

class FSkinPoint implements Constructable_T {
    public point: FVector;
    public normal: FMeshNorm;

    public load(pkg: APackage): this {

        this.point = FVector.make().load(pkg);
        this.normal = new FMeshNorm().load(pkg);

        return this;
    }
}

class FSkelMeshSection implements Constructable_T {
    public materialIndex: number;
    public minStreamIndex: number;
    public minWedgeIndex: number;
    public maxWedgeIndex: number;
    public numStreamIndices: number;
    public boneIndex: number;
    public shaderIndex: number;
    public firstFace: number;
    public numFaces: number;

    public load(pkg: APackage): this {
        this.materialIndex = pkg.read("int16");

        this.minStreamIndex = pkg.read("int16");

        this.minWedgeIndex = pkg.read("int16");
        this.maxWedgeIndex = pkg.read("int16");

        this.numStreamIndices = pkg.read("int16");

        this.boneIndex = pkg.read("int16");
        this.shaderIndex = pkg.read("int16");
        this.firstFace = pkg.read("int16");
        this.numFaces = pkg.read("int16");

        return this;
    }
}

export class FAnimMeshVertex implements Constructable_T {
    public position: FVector;
    public normal: FVector;
    public texU: number;
    public texV: number;

    public load(pkg: APackage): this {

        this.position = FVector.make().load(pkg);
        this.normal = FVector.make().load(pkg);
        this.texU = pkg.read("float");
        this.texV = pkg.read("float");

        return this;
    }
}

class FSkinVertexStream implements Constructable_T {
    public revision: number;
    public isPartial: boolean;
    public isStreamCallback: boolean;
    public vertices = new FArray(FAnimMeshVertex);

    public load(pkg: APackage): this {
        this.revision = pkg.read("uint32");
        this.isPartial = pkg.read("uint32") !== 0;
        this.isStreamCallback = pkg.read("uint32") !== 0;
        this.vertices.load(pkg);

        return this;
    }
}

class FTriangleLOD implements Constructable_T {
    public indices: [number, number, number] = new Array(3) as [number, number, number];
    public materialIndex: number;

    public load(pkg: APackage): this {
        this.indices[0] = pkg.read("uint16");
        this.indices[1] = pkg.read("uint16");
        this.indices[2] = pkg.read("uint16");

        this.materialIndex = pkg.read("uint16");

        return this;
    }
}
class FStaticModelLOD implements Constructable_T {
    public skinningData = new FPrimitiveArray(BufferValue.uint32);
    public skinPoints = new FArray(FSkinPoint);
    public numSoftWedges: number;
    public softSections = new FArray(FSkelMeshSection);
    public rigidSections = new FArray(FSkelMeshSection);
    public softIndices = new FRawIndexBuffer();
    public rigidIndices = new FRawIndexBuffer();
    public skinVertexStream = new FSkinVertexStream();
    public vertexInfluences = new FArrayLazy(FVertexInfluence);
    public wedges = new FArrayLazy(FMeshWedge);
    public faces = new FArrayLazy(FTriangleLOD);
    public points = new FArrayLazy(FVector.class());
    public displayFactor: number;
    public lodHysteresis: number;
    public lodMaxInfluences: number;
    public maxInfluences: number;
    public isUniqueSubset: boolean;

    public load(pkg: APackage): this {
        this.skinningData.load(pkg);
        this.skinPoints.load(pkg);
        this.numSoftWedges = pkg.read("int32");
        this.softSections.load(pkg);
        this.rigidSections.load(pkg);

        this.softIndices.load(pkg);
        this.rigidIndices.load(pkg);
        this.skinVertexStream.load(pkg);

        this.vertexInfluences.load(pkg);
        this.wedges.load(pkg);
        this.faces.load(pkg);
        this.points.load(pkg);

        // Engine.dll 0x9716e8..0x971704 serializes DisplayFactor and LODHysteresis before the integer fields.
        this.displayFactor = pkg.read("float");
        this.lodHysteresis = pkg.read("float");
        this.lodMaxInfluences = pkg.read("uint32");
        this.maxInfluences = pkg.read("uint32");
        this.isUniqueSubset = pkg.read("uint32") !== 0;


        const useNewWedges = pkg.read("uint32");

        if (useNewWedges !== 0)
            debugger;

        return this;
    }
}

class FMeshWedge implements Constructable_T {
    public iVertex: number;
    public texU: number;
    public texV: number;

    public load(pkg: APackage): this {
        this.iVertex = pkg.read("uint16");
        this.texU = pkg.read("float");
        this.texV = pkg.read("float");

        return this;
    }
}

class FTriangle implements Constructable_T {
    public indices: [number, number, number] = new Array(3) as [number, number, number];
    public materialIndex: number;
    public materialIndex2: number;
    public smoothingGroups: number;

    public load(pkg: APackage): this {
        this.indices[0] = pkg.read("uint16");
        this.indices[1] = pkg.read("uint16");
        this.indices[2] = pkg.read("uint16");

        this.materialIndex = pkg.read("uint8");
        this.materialIndex2 = pkg.read("uint8");
        this.smoothingGroups = pkg.read("uint32");

        return this;
    }
}

class FVertexInfluence implements Constructable_T {
    public weight: number;
    public iPoint: number;
    public iBone: number;

    public load(pkg: APackage): this {
        this.weight = pkg.read("float");
        this.iPoint = pkg.read("uint16");
        this.iBone = pkg.read("uint16");

        return this;
    }
}

export abstract class USkeletalMesh extends ULodMesh {

    protected points2 = new FArray(FMeshVector);
    protected refSkeleton = new FArray(FMeshBone);
    protected animationId: number;
    protected animation: UMeshAnimation;
    protected skeletalDepth: number;
    protected weightIndices = new FArray(FWeightIndex);
    protected boneInluences = new FArray(FBoneInfluence);
    protected attachAliases: string[];
    protected attachBoneNames: string[];
    protected attachCoords = new FArray(FMeshCoords);
    protected lodModels = new FArray(FStaticModelLOD);
    protected defaultRefMesh: number;
    protected points = new FArrayLazy(FMeshVector);
    protected wedges = new FArrayLazy(FMeshWedge);
    protected faces = new FArrayLazy(FTriangle);
    protected vertexInfluences = new FArrayLazy(FVertexInfluence);
    protected collapseWedge = new FPrimitiveArrayLazy(BufferValue.uint16);
    protected rawFaceLevel = new FPrimitiveArrayLazy(BufferValue.uint16);
    protected boneSimulationType: number;
    protected sk_unkArr11 = new FPrimitiveArray(BufferValue.float);
    protected sk_unkVar2: number;

    public doLoad(pkg: APackage, exp: UExport) {
        const verArchive = pkg.header.getArchiveFileVersion();
        const verLicense = pkg.header.getLicenseeVersion();

        super.doLoad(pkg, exp);

        this.points2.load(pkg);
        this.refSkeleton.load(pkg);

        this.animationId = pkg.read("compat32");

        if (this.animationId !== 0)
            this.animation = pkg.fetchObject<UMeshAnimation>(this.animationId).loadSelf();

        this.skeletalDepth = pkg.read("uint32");
        this.weightIndices.load(pkg);
        this.boneInluences.load(pkg);
        this.attachAliases = new FIndexArray().load(pkg).map(v => pkg.nameTable[v.value].name as string);
        this.attachBoneNames = new FIndexArray().load(pkg).map(v => pkg.nameTable[v.value].name as string);
        this.attachCoords.load(pkg);

        if (this.version >= 2) {
            this.lodModels.load(pkg);
            this.defaultRefMesh = pkg.read("compat32");

            if (this.defaultRefMesh !== 0)
                debugger;

            this.points.load(pkg);
            this.wedges.load(pkg);
            this.faces.load(pkg);
            this.vertexInfluences.load(pkg);
            this.collapseWedge.load(pkg);
            this.rawFaceLevel.load(pkg);

            if (verArchive >= 118 && verLicense >= 3)
                this.boneSimulationType = pkg.read("uint32");

            if (verArchive >= 123 && verLicense >= 18) {
                this.sk_unkArr11.load(pkg);
            }

            if (verArchive >= 120) {
                this.sk_unkVar2 = pkg.read("uint32");
            }

            this.readHead = pkg.tell();

        } else {
            debugger;
        }

        console.assert(this.readHead === this.readTail, "Should be zero");
    }

    protected createGeometryInfo(model: SkinnedModel_T, suffix: string): IGeometryDecodeInfo {
        const geometryInfo: IGeometryDecodeInfo = {
            attributes: {
                positions: model.positions,
                normals: model.normals,
                skinIndex: model.bones,
                skinWeight: model.weights,
                uvs: model.uvs
            },
            groups: model.groups,
            indices: model.indices,
            bounds: this.decodeBoundsInfo()
        };

        (geometryInfo as any).assetName = `${this.name}:${suffix}`;

        if (model.bones2) geometryInfo.attributes.skinIndex2 = model.bones2;
        if (model.weights2) geometryInfo.attributes.skinWeight2 = model.weights2;

        return geometryInfo;
    }

    protected getReducedModels(): ReducedModels_T { // The authentication key marks the player character parts, only they get a lower model (C4 Engine 0x1069a838).
        if (!this.authenticationKey || this.lodModels.length < 2) return undefined;

        return {
            path: `${this.pkg.path.split("/").pop().replace(/\.[^.]*$/, "")}.${this.objectName}`,
            detail: this.meshScaleMax / (this.lodModels.getElem(0).numSoftWedges * 0.003 + 0.25), // 0x1069a68a
            displayFactors: Array.from(this.lodModels, lod => lod.displayFactor),
            hysteresis: Array.from(this.lodModels, lod => lod.lodHysteresis)
        };
    }

    public getReducedGeometries(builder: DecodeLibraryBuilder): IGeometryDecodeInfo[] {
        const maxBoneInfluences = builder.isLoadingExtendedBoneInfluences() ? MAX_EXTENDED_INFLUENCES : MAX_BONES;

        return Array.from(this.lodModels).slice(1).map((lod, i) => this.createGeometryInfo(convertLodModel(lod, this.lodMeshMaterials.length, this.refSkeleton, maxBoneInfluences), `${maxBoneInfluences}:${i + 1}`));
    }

    public getDecodeInfo(builder: DecodeLibraryBuilder, decodeAnimations: boolean = true, decodeMaterials: boolean = true, decodeAnimationNotifies: boolean = decodeAnimations, useBaseMesh: boolean = false): SkeletalMeshDecodeResult_T {
        const section = this;

        if (section.points.length > 0) section.points.getElem(0);
        if (section.wedges.length > 0) section.wedges.getElem(0);
        if (section.faces.length > 0) section.faces.getElem(0);
        if (section.vertexInfluences.length > 0) section.vertexInfluences.getElem(0);

        const maxBoneInfluences = builder.isLoadingExtendedBoneInfluences() ? MAX_EXTENDED_INFLUENCES : MAX_BONES;
        const lod = !useBaseMesh && section.lodModels.length > 0 ? section.lodModels.getElem(0) : null;
        const skin = lod ? convertLodModel(lod, this.lodMeshMaterials.length, this.refSkeleton, maxBoneInfluences) : null;
        const { positions, uvs, bones, weights, bones2, weights2, numInfs } = skin ?? convertWedges(section.points, section.wedges, section.vertexInfluences, this.refSkeleton.length, maxBoneInfluences);
        const { indices, groups } = skin ?? buildIndices(section.faces, this.lodMeshMaterials.length);
        const skeleton = collectSkeleton(this.refSkeleton);
        const materials = decodeMaterials ? this.lodMeshMaterials.map((mat: UStaticMeshMaterial) => builder.pullMaterial(mat)) : [];

        const materialInfo = { name: this.uuid, materialType: "group", materials } as IMaterialGroupDecodeInfo;
        const geometryInfo = this.createGeometryInfo({ positions, normals: skin ? skin.normals : computePointNormals(positions, indices), uvs, bones, weights, bones2, weights2, indices, groups }, `${maxBoneInfluences}${useBaseMesh ? ":base" : ""}`);

        if (numInfs > maxBoneInfluences)
            console.warn(`Too many bone influences ${numInfs} > ${maxBoneInfluences} for ${this.name}`);


        const animations: Record<string, IKeyframeDecodeInfo_T[]> = {};
        const animationSequences: Record<string, IAnimationSequenceDecodeInfo> = {};
        const animationNotifies: Record<string, IAnimationNotifyDecodeInfo[]> = {};
        const skinNotifies: Record<string, ISkinNotifyDecodeInfo> = {};

        const boneCount = this.refSkeleton.length;
        const boneMap = new Array(boneCount);

        if ((decodeAnimations || decodeAnimationNotifies) && this.animation) {
            const refBones = this.animation.refBones;

            if (decodeAnimations) {
                for (let i = 0; i < boneCount; i++) {
                    const boneSkeleton = this.refSkeleton.getElem(i);

                    for (let j = 0, len = refBones.length; j < len; j++) {
                        const boneAnim = refBones.getElem(j);

                        if (normalizeBoneName(boneSkeleton.boneName) !== normalizeBoneName(boneAnim.boneName))
                            continue;

                        boneMap[i] = [normalizeBoneName(boneAnim.boneName), j];
                    }
                }
            }

            for (let k = 0, animCount = this.animation.sequences.getElemCount(); k < animCount; k++) {
                const sequence = this.animation.sequences.getElem(k);
                const animName = sequence.name;

                if (animationSequences[animName]) continue; // GetAnimSeq 0x10365480 returns the first sequence of a name

                animationSequences[animName] = {
                    groupNames: sequence.groupNames,
                    attackEffectFrame: sequence.frameCount > 0 ? sequence.unkVar0 / sequence.frameCount : 0,
                    attackEndEffectFrame: sequence.frameCount > 0 ? sequence.unkVar1 / sequence.frameCount : 0,
                    isFaceRotation: (sequence.unkVar4 ?? 1) !== 0,
                    framerate: sequence.framerate
                };

                if (decodeAnimationNotifies)
                    animationNotifies[animName] = this.animation.getSequenceNotifies(builder, sequence);

                skinNotifies[animName] = this.animation.getSequenceSkinNotify(sequence);

                if (!decodeAnimations) continue;

                const move = this.animation.moves[k];
                const framerate = sequence.framerate;
                const keyframes: IKeyframeDecodeInfo_T[] = [];

                // MotionChunk.BoneIndices is never used (UnSkeletalMesh.cpp line 376).
                for (let i = 0; i < boneCount; i++) {
                    const boneMapping = boneMap[i];

                    if (!boneMapping) continue; // mesh bone the animation set does not drive

                    const [boneName, boneIndexAnim] = boneMapping;
                    const track = move.animTracks.getElem(boneIndexAnim);
                    const trackFrameCount = track.keyTime.getElemCount();

                    const lenPos = track.keyPos.byteLength / 12;
                    const lenRot = track.keyQuat.byteLength / 16;

                    const timesPos = new Float32Array(lenPos + 1);
                    const timesRot = new Float32Array(lenRot + 1);

                    const positions = new Float32Array((lenPos + 1) * 3);
                    const rotations = new Float32Array((lenRot + 1) * 4);

                    for (let j = 0; j < trackFrameCount; j++) {
                        const time = track.keyTime.getElem(j);

                        if (j < lenPos) {
                            const idxPos = j * 3;

                            timesPos[j] = time / framerate;

                            positions[idxPos + 0] = track.keyPos.getFloat32(j * 12 + 0, true);
                            positions[idxPos + 1] = track.keyPos.getFloat32(j * 12 + 4, true);
                            positions[idxPos + 2] = track.keyPos.getFloat32(j * 12 + 8, true);

                        }

                        if (j < lenRot) {
                            const idxRot = j * 4;
                            const x = track.keyQuat.getFloat32(j * 16 + 0, true);
                            const y = track.keyQuat.getFloat32(j * 16 + 4, true);
                            const z = track.keyQuat.getFloat32(j * 16 + 8, true);

                            timesRot[j] = time / framerate;

                            rotations[idxRot + 0] = boneIndexAnim > 0 ? -x : x;
                            rotations[idxRot + 1] = boneIndexAnim > 0 ? -y : y;
                            rotations[idxRot + 2] = boneIndexAnim > 0 ? -z : z;
                            rotations[idxRot + 3] = track.keyQuat.getFloat32(j * 16 + 12, true);
                        }
                    }

                    // a sequence keys frames 0..frameCount-1 and loops back over the interval past the last one, which three only interpolates if the closing key is there
                    const wrapTime = sequence.frameCount / framerate;

                    timesPos[lenPos] = wrapTime;
                    positions.copyWithin(lenPos * 3, 0, 3);

                    timesRot[lenRot] = wrapTime;
                    rotations.copyWithin(lenRot * 4, 0, 4);

                    keyframes.push({ name: `${boneName}.position`, times: timesPos, values: positions, type: "Vector" });
                    keyframes.push({ name: `${boneName}.quaternion`, times: timesRot, values: rotations, type: "Quaternion" });
                }

                animations[animName] = keyframes;
            }
        }

        return {
            object: {
                uuid: this.uuid,
                type: "SkinnedMesh",
                name: this.objectName,
                geometry: this.uuid,
                materials: this.uuid,
                skeleton,
                animations,
                animationSequences,
                animationNotifies,
                skinNotifies,
                meshScale: this.meshScale.getElements(),
                meshOrigin: this.meshOrigin.getElements(),
                tagAliases: this.attachAliases,
                tagNames: this.attachBoneNames,
                tagOrigins: this.attachCoords.map(coords => [coords.origin.x, coords.origin.y, coords.origin.z]),
                meshRotOrigin: this.meshRotOrigin.toArray(),
                meshRotOriginQuaternion: this.meshRotOrigin.getQuaternionElements(),
                boneSimulationType: this.boneSimulationType || 0,
                reducedModels: this.getReducedModels(),
                sk_unkArr11: Array.from(this.sk_unkArr11.iter()),
                weaponLength: this.sk_unkArr11.getElemCount() ? this.sk_unkArr11.getElem(0) : 30 // SpawnNTransientEffect 0x7993dc: USkeletalMesh+0x150, default 30.
            } as ISkinnedMeshObjectDecodeInfo,
            geometry: geometryInfo,
            material: materialInfo
        };
    }
}

export default USkeletalMesh;

const MAX_BONES = 4;
const MAX_EXTENDED_INFLUENCES = 8;

function buildIndices(faces: FTriangle[], materialCount: number) {
    const countFaces = faces.length;
    const TypedIndicesArray = getTypedArrayConstructor(countFaces * 3);
    const indicesByMaterial: number[][] = new Array(materialCount);

    for (let i = 0; i < materialCount; i++)
        indicesByMaterial[i] = [];

    for (let i = 0; i < countFaces; i++) {
        const tri = faces[i];
        const matIndex = tri.materialIndex;
        const constainer = indicesByMaterial[matIndex]

        constainer.push(...tri.indices);
    }

    const indices = new TypedIndicesArray(indicesByMaterial.flat());
    const groups: ArrGeometryGroup[] = new Array(materialCount);

    let firstIndex = 0;

    for (let i = 0; i < materialCount; i++) {
        const indexCount = indicesByMaterial[i].length;

        groups[i] = [firstIndex, indexCount, i];

        firstIndex = firstIndex + indexCount;
    }

    return { indices, groups };
}

const tmpStreamBits = new Uint32Array(1);
const tmpStreamFloat = new Float32Array(tmpStreamBits.buffer);

function readStreamFloat(stream: FPrimitiveArray<"uint32">, index: number) {
    tmpStreamBits[0] = stream.getElem(index);

    return tmpStreamFloat[0];
}

// skinning stream commands, one per soft wedge: 0xF fetches a previously stored vertex, 0x8 stores this one
const SKIN_FETCH_DUPE = 0xf0000000;
const SKIN_STORE_DUPE = 0x80000000;
const SKIN_WEIGHT_SCALE = Math.fround(1 / (65535 * 4096)); // ComputeSkinVerts 0x954504, float at 0xae0d88.

function getSkinningStreamMaxInfluences(lod: FStaticModelLOD) {
    const stream = lod.skinningData;
    let cursor = 0, numInfs = 0;

    for (let wedge = 0; wedge < lod.numSoftWedges; wedge++) {
        const command = stream.getElem(cursor) >>> 0;

        if (command >= SKIN_FETCH_DUPE) {
            cursor += 1;
        } else {
            const influenceCount = ((command >>> 28) & 0x7) + 1;

            numInfs = Math.max(numInfs, influenceCount);
            cursor += influenceCount;
        }

        cursor += 2;
    }

    return numInfs;
}

function convertSkinningStream(lod: FStaticModelLOD, positions: Float32Array, normals: Float32Array, uvs: Float32Array, bones: SkinIndexArray_T, weights: Float32Array, bones2: SkinIndexArray_T | null, weights2: Float32Array | null, maxBoneInfluences: number) {
    const stream = lod.skinningData;
    const wedgeCount = lod.numSoftWedges;
    const dupes: number[] = [];
    const arrBones = new Array(MAX_EXTENDED_INFLUENCES);
    const arrWeights = new Array(MAX_EXTENDED_INFLUENCES);

    let cursor = 0, pointIndex = 0;

    for (let wedge = 0; wedge < wedgeCount; wedge++) {
        const command = stream.getElem(cursor) >>> 0;
        const offsetVertex = 3 * wedge, offsetUv = 2 * wedge, offsetBone = MAX_BONES * wedge;

        if (command >= SKIN_FETCH_DUPE) {
            const source = dupes[(command & 0x0fffffff) / 6];

            positions.copyWithin(offsetVertex, 3 * source, 3 * source + 3);
            normals.copyWithin(offsetVertex, 3 * source, 3 * source + 3);
            bones.copyWithin(offsetBone, MAX_BONES * source, MAX_BONES * source + MAX_BONES);
            weights.copyWithin(offsetBone, MAX_BONES * source, MAX_BONES * source + MAX_BONES);

            if (bones2) bones2.copyWithin(offsetBone, MAX_BONES * source, MAX_BONES * source + MAX_BONES);
            if (weights2) weights2.copyWithin(offsetBone, MAX_BONES * source, MAX_BONES * source + MAX_BONES);

            cursor += 1;
        } else {
            const influenceCount = ((command >>> 28) & 0x7) + 1;
            const vertex = lod.skinPoints[pointIndex++], point = vertex.point, normal = vertex.normal.v;

            positions[offsetVertex + 0] = point.x;
            positions[offsetVertex + 1] = point.y;
            positions[offsetVertex + 2] = point.z;

            // ComputeSkinVerts 0x954390..0x954404 unpacks the normal before blending bone transforms.
            normals[offsetVertex + 0] = (normal & 1023) - 511;
            normals[offsetVertex + 1] = ((normal >>> 10) & 1023) - 511;
            normals[offsetVertex + 2] = ((normal >>> 20) & 1023) - 511;

            for (let i = 0; i < influenceCount; i++) {
                const influence = stream.getElem(cursor + i) >>> 0;

                arrBones[i] = (influence & 0xfff) / 6;
                arrWeights[i] = influenceCount === 1 ? 1 : (influence & 0x0fffffff) * SKIN_WEIGHT_SCALE;
            }

            for (let i = 1; i < influenceCount; i++) {
                const bone = arrBones[i], weight = arrWeights[i];
                let j = i;

                while (j > 0 && weight > arrWeights[j - 1]) {
                    arrBones[j] = arrBones[j - 1];
                    arrWeights[j] = arrWeights[j - 1];
                    j--;
                }

                arrBones[j] = bone;
                arrWeights[j] = weight;
            }

            const storedInfluenceCount = Math.min(influenceCount, maxBoneInfluences);
            let total = 0;

            for (let i = 0; i < storedInfluenceCount; i++)
                total += arrWeights[i];

            if (storedInfluenceCount === influenceCount) total = 1;

            for (let i = 0; i < storedInfluenceCount; i++) {
                const targetIndex = offsetBone + i % MAX_BONES;

                if (i < MAX_BONES) {
                    bones[targetIndex] = arrBones[i];
                    weights[targetIndex] = arrWeights[i] / total;
                } else {
                    bones2![targetIndex] = arrBones[i];
                    weights2![targetIndex] = arrWeights[i] / total;
                }
            }

            if (command & SKIN_STORE_DUPE) dupes.push(wedge);

            cursor += influenceCount;
        }

        uvs[offsetUv + 0] = readStreamFloat(stream, cursor);
        uvs[offsetUv + 1] = readStreamFloat(stream, cursor + 1);

        cursor += 2;
    }

    if ((stream.getElem(cursor) >>> 0) !== 0xffffffff)
        throw new Error(`Skinning stream stopped at ${cursor} of ${stream.getElemCount()} instead of its terminator after ${wedgeCount} wedges.`);
}

// cooked rigid sections never carry their joint index; the head parts that kept raw influences bind every vertex to Bip01_head
function findRigidBone(section: FSkelMeshSection, refSkeleton: FMeshBone[]) {
    if (section.boneIndex !== 0) return section.boneIndex;

    for (let i = 0, len = refSkeleton.length; i < len; i++) {
        if (/^bip01[ _]head$/i.test(refSkeleton[i].boneName)) return i;
    }

    return 0;
}

type SkinnedModel_T = Pick<ReturnType<typeof convertLodModel>, "positions" | "normals" | "uvs" | "bones" | "weights" | "bones2" | "weights2" | "indices" | "groups">;

function convertLodModel(lod: FStaticModelLOD, materialCount: number, refSkeleton: FMeshBone[], maxBoneInfluences: number) {
    const rigidStream = lod.skinVertexStream.vertices;
    const softCount = lod.numSoftWedges, rigidCount = rigidStream.length;
    const vertexCount = softCount + rigidCount;
    const numInfs = softCount > 0 ? getSkinningStreamMaxInfluences(lod) : 0;
    const useExtendedBoneInfluences = maxBoneInfluences > MAX_BONES && numInfs > MAX_BONES;

    const positions = new Float32Array(3 * vertexCount);
    const normals = new Float32Array(3 * vertexCount);
    const uvs = new Float32Array(2 * vertexCount);
    const BoneIndexConstructor = getTypedArrayConstructor(refSkeleton.length);
    const bones = new BoneIndexConstructor(MAX_BONES * vertexCount);
    const weights = new Float32Array(MAX_BONES * vertexCount);
    const bones2 = useExtendedBoneInfluences ? new BoneIndexConstructor(MAX_BONES * vertexCount) : null;
    const weights2 = useExtendedBoneInfluences ? new Float32Array(MAX_BONES * vertexCount) : null;

    if (softCount > 0)
        convertSkinningStream(lod, positions, normals, uvs, bones, weights, bones2, weights2, maxBoneInfluences);

    for (let i = 0; i < rigidCount; i++) {
        const vertex = rigidStream.getElem(i);
        const offsetVertex = 3 * (softCount + i), offsetUv = 2 * (softCount + i);

        positions[offsetVertex + 0] = vertex.position.x;
        positions[offsetVertex + 1] = vertex.position.y;
        positions[offsetVertex + 2] = vertex.position.z;

        normals[offsetVertex + 0] = vertex.normal.x;
        normals[offsetVertex + 1] = vertex.normal.y;
        normals[offsetVertex + 2] = vertex.normal.z;

        uvs[offsetUv + 0] = vertex.texU;
        uvs[offsetUv + 1] = vertex.texV;
    }

    const softBuffer = lod.softIndices.indices, rigidBuffer = lod.rigidIndices.indices;
    const softIndexCount = softBuffer.getElemCount(), rigidIndexCount = rigidBuffer.getElemCount();
    const IndexConstructor = getTypedArrayConstructor(vertexCount);
    const indices = new IndexConstructor(softIndexCount + rigidIndexCount);

    for (let i = 0; i < softIndexCount; i++)
        indices[i] = softBuffer.getElem(i);

    for (let i = 0; i < rigidIndexCount; i++)
        indices[softIndexCount + i] = softCount + rigidBuffer.getElem(i);

    const groups: Vector3Arr[] = [];

    for (let i = 0, len = lod.softSections.length; i < len; i++) {
        const section = lod.softSections[i];

        groups.push([3 * section.firstFace, 3 * section.numFaces, Math.min(section.materialIndex, materialCount - 1)]);
    }

    // rigid sections reuse the influence-count slot to name the single bone every vertex in the section binds to
    for (let i = 0, len = lod.rigidSections.length; i < len; i++) {
        const section = lod.rigidSections[i];
        const boneIndex = findRigidBone(section, refSkeleton);

        for (let vertex = section.minWedgeIndex; vertex <= section.maxWedgeIndex && vertex < rigidCount; vertex++) {
            bones[MAX_BONES * (softCount + vertex)] = boneIndex;
            weights[MAX_BONES * (softCount + vertex)] = 1;
        }

        groups.push([softIndexCount + 3 * section.firstFace, 3 * section.numFaces, Math.min(section.materialIndex, materialCount - 1)]);
    }

    return { positions, normals, uvs, bones, weights, bones2, weights2, indices, groups, numInfs };
}

function convertWedges(points: FMeshVector[], wedges: FMeshWedge[], influences: FVertexInfluence[], boneCount: number, maxBoneInfluences: number) {
    const vertexInfos: VertexInfo_T[] = new Array(points.length);

    for (let i = 0, len = points.length; i < len; i++) {
        vertexInfos[i] = {
            numInfs: 0,
            bones: new Array(MAX_EXTENDED_INFLUENCES).fill(0),
            weights: new Array(MAX_EXTENDED_INFLUENCES).fill(0)
        }
    }

    let numInfs = 0;

    // collect influences per vertex
    for (const infl of influences) {
        const vinfo = vertexInfos[infl.iPoint];

        const idx = vinfo.numInfs++;

        numInfs = Math.max(numInfs, vinfo.numInfs);

        // if (numInfs >= MAX_BONES) {
        //     console.warn(`Too many bone influences: ${numInfs} >= ${MAX_BONES}`);
        //     // debugger;
        // }

        // add the influence
        vinfo.bones[idx] = infl.iBone;
        vinfo.weights[idx] = infl.weight;
    }

    // normalize influences
    for (const V of vertexInfos) {
        if (!V || V.numInfs === 0) {
            // debugger;
            continue;
        }

        for (let i = 1; i < V.numInfs; i++) {
            const bone = V.bones[i], weight = V.weights[i];
            let j = i;

            while (j > 0 && weight > V.weights[j - 1]) {
                V.bones[j] = V.bones[j - 1];
                V.weights[j] = V.weights[j - 1];
                j--;
            }

            V.bones[j] = bone;
            V.weights[j] = weight;
        }

        const influenceCount = Math.min(V.numInfs, maxBoneInfluences);
        let s = 0;

        for (let j = 0; j < influenceCount; j++)     // count sum
            s += V.weights[j];

        s = 1.0 / s;

        for (let j = 0; j < influenceCount; j++)     // adjust weights
            V.weights[j] *= s;
    }

    const wedgeCount = wedges.length
    const positions = new Float32Array(3 * wedgeCount);
    const uvs = new Float32Array(2 * wedgeCount);
    const BoneIndexConstructor = getTypedArrayConstructor(boneCount);
    const bones = new BoneIndexConstructor(MAX_BONES * wedgeCount);
    const weights = new Float32Array(MAX_BONES * wedgeCount);
    const useExtendedBoneInfluences = maxBoneInfluences > MAX_BONES && numInfs > MAX_BONES;
    const bones2 = useExtendedBoneInfluences ? new BoneIndexConstructor(MAX_BONES * wedgeCount) : null;
    const weights2 = useExtendedBoneInfluences ? new Float32Array(MAX_BONES * wedgeCount) : null;

    // create vertices
    for (let i = 0; i < wedgeCount; i++) {
        const wedge = wedges[i];
        const vinfo = vertexInfos[wedge.iVertex];

        const point = points[wedge.iVertex];
        const texU = wedge.texU, texV = wedge.texV;

        const offsetUv = 2 * i, offsetVertex = 3 * i, offsetBone = MAX_BONES * i;

        positions[offsetVertex + 0] = point.x;
        positions[offsetVertex + 1] = point.y;
        positions[offsetVertex + 2] = point.z;

        uvs[offsetUv + 0] = texU;
        uvs[offsetUv + 1] = texV;

        for (let j = 0, len = Math.min(vinfo.numInfs, maxBoneInfluences); j < len; j++) {
            const off = offsetBone + j % MAX_BONES;

            if (j < MAX_BONES) {
                bones[off] = vinfo.bones[j];
                weights[off] = vinfo.weights[j];
            } else {
                bones2![off] = vinfo.bones[j];
                weights2![off] = vinfo.weights[j];
            }
        }
    }

    return { positions, uvs, bones, weights, bones2, weights2, numInfs };
}

// bodyparts of one character disagree on the casing of shared bones, so one part's clip only binds to the others once names are canonical
function normalizeBoneName(name: string) {
    return name.replaceAll(" ", "_").toLowerCase();
}

function collectSkeleton(refSkeleton: FMeshBone[]): IBoneDecodeInfo[] {
    const boneCount = refSkeleton.length;
    const boneInfos = new Array<IBoneDecodeInfo>(boneCount)
    // const boneCoords = new Array<FBoneCoord>(boneCount);
    // const matrices = [];

    for (let boneIndex = 0; boneIndex < boneCount; boneIndex++) {
        const bone = refSkeleton[boneIndex];

        let bonePos = bone.bonePos.position.clone();
        let boneRot = bone.bonePos.rotation.clone();

        if (boneIndex > 0)
            boneRot = boneRot.conjugate();

        bonePos = makeVector(bonePos);
        boneRot = makeQuaternion(boneRot);

        boneInfos[boneIndex] = {
            type: "Bone",
            uuid: generateUUID(),
            name: normalizeBoneName(bone.boneName),
            parent: bone.parentIndex,
            position: [bonePos.x, bonePos.y, bonePos.z],
            quaternion: [boneRot.x, boneRot.y, boneRot.z, boneRot.w]
        } as IBoneDecodeInfo;

        // boneRot.w = -boneRot.w;

        // let bc = boneCoords[boneIndex] = new FBoneCoord();
        // bc.origin = bonePos;
        // bc.axis = boneRot.toAxis();

        // if (boneIndex > 0) {
        //     bc = boneCoords[boneIndex] = boneCoords[bone.parentIndex].untransformCoords(bc);
        // }

        // const invCoords = bc.invert();

        // matrices.push(invCoords.toElements());
    }

    return boneInfos;
}

type VertexInfo_T = {
    numInfs: number;
    bones: number[]
    weights: number[]
}

// class FBoneCoord {
    // public origin: FVector = FVector.make();
    // public axis: FAxis = new FAxis();

    // public invert() {
        // const out = new FBoneCoord();

        // // negate inverse rotated origin
        // out.origin = this.axis.transformVector(this.origin).negate();

        // // transpose axis
        // out.axis.x.x = this.axis.x.x;
        // out.axis.x.y = this.axis.y.x;
        // out.axis.x.z = this.axis.z.x;
        // out.axis.y.x = this.axis.x.y;
        // out.axis.y.y = this.axis.y.y;
        // out.axis.y.z = this.axis.z.y;
        // out.axis.z.x = this.axis.x.z;
        // out.axis.z.y = this.axis.y.z;
        // out.axis.z.z = this.axis.z.z;

        // return out;
    // }


    // public untransformPoint(src: FVector) {
        // let tmp = this.origin;

        // tmp = this.axis.x.multiplyScalar(src.x).add(tmp);
        // tmp = this.axis.y.multiplyScalar(src.y).add(tmp);
        // tmp = this.axis.z.multiplyScalar(src.z).add(tmp);

        // return tmp;
    // }

    // public untransformCoords(src: FBoneCoord) {
        // const out = new FBoneCoord();

        // out.origin = this.untransformPoint(src.origin);
        // out.axis = this.axis.untransformAxis(src.axis);

        // return out;
    // }

    // toElements() {
        // return [
            // this.axis.x.x, this.axis.x.y, this.axis.x.z, 0,
            // this.axis.y.x, this.axis.y.y, this.axis.y.z, 0,
            // this.axis.z.x, this.axis.z.y, this.axis.z.z, 0,
            // this.origin.x, this.origin.y, this.origin.z, 1
        // ];
    // }
// }

function makeVector(v: { x: number, y: number, z: number }) { return FVector.make(v.x, v.y, v.z); }
function makeQuaternion(v: { x: number, y: number, z: number, w: number }) { return FQuaternion.make(v.x, v.y, v.z, v.w); }
