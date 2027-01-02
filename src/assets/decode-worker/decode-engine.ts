import { getCacheVersion, hashSettings, isCacheEnabled } from "./cache-storage";
import requestWebLock from "../web-lock";
import { refreshSoundBlobUris } from "../sound-uris";
import { DDSConstants } from "../unreal/dds/dds-constants";
import type { APackage, UClass } from "@l2js/core";
import AssetLoader from "../asset-loader";
import UConfigEnv from "@chronicle/assets/unreal/conf-files/un-conf-env";
import { ETextureFormat } from "@l2js/engine/un-tex-format";
import UDataFile from "@chronicle/assets/unreal/datafile/un-datafile";
import * as SchemasC4 from "@chronicle/assets/unreal/datafile/schema/schema-types";
import type { ISchemaValue } from "../unreal/datafile/schema/dat-schema";
import { buildStaticMeshBatchData } from "../decoders/batch-data";
import { convertDDSMaterialsToRGBA, dxt1ToRgba, dxt3ToRgba, dxt5ToRgba } from "@l2js/engine/dds/dxt-decode";
import PackageCache from "./package-cache";
import { isStorageError, isStorageFull } from "../storage-error";
import { startLoadingStep } from "../../loading-profile";
import buildDecodeLibrary from "./build-decode-library";
import prepareLibraryForTransfer, { collectTransferables } from "./collect-transferables";
import * as DecodeCache from "./decode-cache";
import { openAssetCatalog } from "./asset-catalog";
import { serializeLibrary, serializeLibraryBlob, serializeLibraryBuffer, openLibraryFile, hydrateLibraryFile, getLibraryChunkBlob, type SeekableLibrary_T } from "./library-serializer";
import { dumpObjectClass, dumpObjectScriptProperties } from "@l2js/engine/script-dump-loader";
import { ItemConsumeType_T, ItemEtcType_T, ItemArmorType_T, CrystalGrade_T, getSharedScriptKey } from "@chronicle/assets/decode-worker/decode-protocol";
import type { GameStrings_T, IntrinsicAlpha_T, SkillInfo_T, ItemInfo_T, MatineeScene_T, MatineeAction_T, UITexture_T, PlayerSkillInfo_T, PrecacheResult_T, WorkerMemoryStats_T, ClientConfig_T, ConfirmSharedScriptMessage_T } from "./decode-protocol";
import DecodeLibrary, { mergeLibraryScripts } from "@l2js/engine/decode-library";
import DecodeLibraryBuilder from "@chronicle/assets/unreal/decode-library-builder";
import getNpcBundleName, { isNpcMeshPackage } from "@chronicle/assets/decode-worker/npc-bundle";
import characterBundleCacheName from "./character-bundle";
import UConfigAudio, { SwimSoundSet_T } from "@l2js/engine/conf-files/un-conf-audio";
import decodeSkillVisuals, { applyEffectSkinDefaults, getSkillVisualCacheKey, validatePlayerSkillSource } from "../unreal/skills/skill-visual-decoder";
import { attackImpactEffects } from "@chronicle/assets/unreal/skills/attack-impact-effects";
import mobSkillTable from "@chronicle/assets/decode-worker/mob-skill-table";
import { WeaponType, PawnMeshType_T, type UPawn } from "@l2js/engine/un-pawn";
import UConfigHair from "@l2js/engine/conf-files/un-conf-hair";
import UConfigWarrior, { WarriorAnimations_T } from "@l2js/engine/conf-files/un-conf-warrior";
import UConfigLocalization, { LocalizationProperty_T } from "@l2js/engine/conf-files/un-conf-localization";
import UConfigBigHead from "@l2js/engine/conf-files/un-conf-bighead";
import UConfigIni from "@l2js/engine/conf-files/un-conf-ini";
import UConfigTTFontInfo from "@l2js/engine/conf-files/un-conf-ttfont-info";
import UL2Text from "@l2js/engine/conf-files/un-l2text";
import { consumeTuple } from "@l2js/engine/conf-files/conf-parser";
import UConfigSystem, { getUserConfig } from "@chronicle/assets/unreal/conf-files/un-conf-system";
import { getRotatorQuaternionElements } from "@l2js/engine/utils/rotator";
import type { IAnimationNotifyDecodeInfo, ISkinNotifyDecodeInfo, ISkinNotifyEntryDecodeInfo, IAnimationSwimSoundSetDecodeInfo, IAnimationSwimSoundNotifyDecodeInfo } from "@l2js/engine/contracts/anim-notify";
import type { LoadSettings_T } from "@l2js/engine/contracts/config";
import type { IBaseMaterialDecodeInfo, IMaterialGroupDecodeInfo } from "@l2js/engine/contracts/material";
import type { ICharacterArmorSelection, INpcDefinition, NpcSkillAttack_T, NpcSkillEffectPhase_T, ICharacterGroup, ICharacterArmorOptions, ICharacterEquipment, INpcEquipment, IPawnEquipmentDecodeInfo, IPawnSoundsDecodeInfo, IPawnSoundSetDecodeInfo } from "@l2js/engine/contracts/pawn";
import type { IKeyframeDecodeInfo_T, IAnimationSequenceDecodeInfo, ISkinnedMeshObjectDecodeInfo } from "@l2js/engine/contracts/skeletal-mesh";
import type { UEmitter } from "@l2js/engine/un-emitter";
import type UTexture from "@l2js/engine/un-texture";
import type { IAnimatedSpriteDecodeInfo, IDataTextureDecodeInfo, ITextureDecodeInfo } from "@l2js/engine/contracts/texture";
import type { UMaterial } from "@l2js/engine/un-material";
import type { USound } from "@l2js/engine/un-sound";
import type { UStaticMesh } from "@l2js/engine/static-mesh/un-static-mesh";
import type { USkeletalMesh } from "@l2js/engine/skeletal-mesh/un-skeletal-mesh";
import { EPathStyle_T, type USceneManager, type UActionMoveCamera } from "@l2js/engine/un-scene-manager";
import fetchAsset, { getAssetSourceId } from "../asset-source";
import { isFirefox } from "../../browser";
import { allCharacterCreationRacesEnabled, enableCloaks } from "../../build-settings";

const minPickupCollisionHeight = Math.fround(0.2);

type BinarySector_T = { buffer: ArrayBuffer, fromCache: boolean };
type SoundPath_T = { name: string, scriptObject: DecodeLibrary["scriptObjects"][string], sound: { uri: string, data: Uint8Array | Blob, mimeType: string, assetName?: string } };
type CharacterBundle_T = {
    name: string;
    animationSet: string;
    animations: Record<string, IKeyframeDecodeInfo_T[]>;
    animationSequences: Record<string, IAnimationSequenceDecodeInfo>;
    animationNotifies: Record<string, IAnimationNotifyDecodeInfo[]>;
    skinNotifies: Record<string, ISkinNotifyDecodeInfo>;
    meshes: Record<string, string>;
    materials: Record<string, string>;
};
type CharacterHairPieces_T = Map<number, Map<number, [string, string][]>>;
export type CharacterPartPaths_T = [string, string];
type NpcBundleEntry_T = { meshIndex: number, materials: string, scriptClassId: string | null, effectSpawnBoneIndex: number | null, damageEffect: string | null };
type NpcBundleManifest_T = { actors: Record<number, NpcBundleEntry_T> };
type CachedBundle_T = { library: DecodeLibrary, seekable?: SeekableLibrary_T };
type SkillTables_T = { skills: Record<string, any>[], names: Record<string, any>[], sounds: Record<string, any>[], animations: Record<string, any>[], animationNames: Map<number, string>, skillRows: Map<string, Record<string, any>[]>, nameRows: Map<string, Record<string, any>>, soundRows: Map<string, Record<string, any>> };
type StoredAssets_T = { entries: Record<string, any>, seekable: SeekableLibrary_T | null, settings: LoadSettings_T, writesLeft: number, replace: Set<string> };

const dynamicHairTypes = new Set([2, 5, 6, 7, 9]);
const SCRIPT_KEYS = ["scriptClasses", "scriptFunctions", "scriptStates", "scriptObjects"] as const;
const SKILL_VOICE_GROUPS: [PawnMeshType_T, string][] = [
    [PawnMeshType_T.MFighter, "mfighter"],
    [PawnMeshType_T.FFighter, "ffighter"],
    [PawnMeshType_T.MDarkElf, "mdarkelf"],
    [PawnMeshType_T.FDarkElf, "fdarkelf"],
    [PawnMeshType_T.MDwarf, "mdwarf"],
    [PawnMeshType_T.FDwarf, "fdwarf"],
    [PawnMeshType_T.MElf, "melf"],
    [PawnMeshType_T.FElf, "felf"],
    [PawnMeshType_T.MMagic, "mmagic"],
    [PawnMeshType_T.FMagic, "fmagic"],
    [PawnMeshType_T.MOrc, "morc"],
    [PawnMeshType_T.FOrc, "forc"],
    [PawnMeshType_T.MShaman, "mshaman"],
    [PawnMeshType_T.FShaman, "fshaman"]
];

async function hydrateLibraryAssets(seekable: SeekableLibrary_T, library: DecodeLibrary = seekable.library): Promise<DecodeLibrary> {
    if (library === null) return null;

    const assets: Record<string, any> = Object.assign({}, library);

    for (const key of SCRIPT_KEYS) delete assets[key];
    await hydrateLibraryFile(seekable, assets);

    return Object.assign(library, assets);
}

export function copyLibraryAssets(target: DecodeLibrary, source: DecodeLibrary): void {
    mergeLibraryScripts(target, source);
    for (const key of ["geometries", "geometryInstances", "materials", "materialModifiers", "effectTemplates", "actorTemplates", "scriptMeshes", "scriptMaterials", "sounds"] as const)
        for (const [id, value] of Object.entries(source[key])) {
            if (id in target[key]) continue;

            if (key === "materials") {
                const material = Object.assign({}, value) as any;

                if (material.materialType === "sprite") material.sprites = material.sprites.map((texture: ITextureDecodeInfo) => Object.assign({}, texture));
                (target[key] as any)[id] = material;
            } else (target[key] as any)[id] = value;
        }

    for (const [name, sound] of source.soundBlobCache)
        if (!target.soundBlobCache.has(name)) target.soundBlobCache.set(name, Object.assign({}, sound));
}

function isThrownWeapon(weapon: Record<string, any>): boolean { return weapon.handness === WeaponType.WT_THROW && !!weapon.projectile; }

function findMissingCharacterPart(bundle: DecodeLibrary, meshPaths: string[], texturePaths: string[]): string {
    const manifest = (bundle as any).characterBundle as CharacterBundle_T;

    for (const path of meshPaths) if (!manifest?.meshes?.[path]) return `mesh '${path}'`;
    for (const path of texturePaths) if (!manifest?.materials?.[path]) return `material '${path}'`;

    return null;
}

function copyCharacterMaterial(target: DecodeLibrary, source: DecodeLibrary, root: string) {
    const seenMaterials = new Set<string>();
    const seenModifiers = new Set<string>();

    function copyReferences(value: any) {
        if (typeof value === "string") {
            if (value in source.materials) copyMaterial(value);
            if (value in source.materialModifiers) copyModifier(value);
            return;
        }

        if (!value || typeof value !== "object" || value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return;

        if (Array.isArray(value)) {
            for (const entry of value) copyReferences(entry);
            return;
        }

        for (const entry of Object.values(value)) copyReferences(entry);
    }

    function copyMaterial(uuid: string) {
        if (seenMaterials.has(uuid)) return;

        const info = source.materials[uuid];

        if (!info) throw new Error(`Character material '${uuid}' not found in its bundle.`);

        seenMaterials.add(uuid);
        target.materials[uuid] = Object.assign({}, info);
        copyReferences(info);
    }

    function copyModifier(uuid: string) {
        if (seenModifiers.has(uuid)) return;

        const info = source.materialModifiers[uuid];

        if (!info) throw new Error(`Character material modifier '${uuid}' not found in its bundle.`);

        seenModifiers.add(uuid);
        target.materialModifiers[uuid] = Object.assign({}, info);
        copyReferences(info);
    }

    copyMaterial(root);
}

async function copyAnimationSounds(target: DecodeLibrary, source: DecodeLibrary, animationNotifies: Record<string, IAnimationNotifyDecodeInfo[]>, seekable: SeekableLibrary_T): Promise<void> {
    function copySound(name: string): void {
        if (!name || target.soundBlobCache.has(name)) return;

        const sound = source.soundBlobCache.get(name);

        if (!sound) throw new Error(`Asset bundle has no decoded sound '${name}'.`);

        target.soundBlobCache.set(name, sound);
        target.scriptObjects[name.toLowerCase()] = source.scriptObjects[name.toLowerCase()];
    }

    const soundsToCopy = [
        "defaultWalkSounds",
        "defaultRunSounds",
        "grassWalkSounds",
        "grassRunSounds",
        "waterWalkSounds",
        "waterRunSounds",
        "defaultActorWalkSounds",
        "defaultActorRunSounds"
    ] as const;

    for (const notifications of Object.values(animationNotifies)) {
        for (const notify of notifications) {
            const object = notify.object;

            if (!object) continue;

            if (object.type === "swimSound") {
                if (!object.surface || !object.underwater) throw new Error(`Swim sound notify '${object.objectName}' has no audio profile.`);

                for (const name of object.surface.sounds) copySound(name);
                for (const name of object.underwater.sounds) copySound(name);
                continue;
            }

            if (object.type !== "sound") continue;

            copySound(object.sound);

            for (const soundKey of soundsToCopy)
                for (const name of object[soundKey])
                    copySound(name);
        }
    }

    if (seekable) await hydrateLibraryFile(seekable, target.soundBlobCache);
}

function copyScriptClass(target: DecodeLibrary, source: DecodeLibrary, classId: string): void {
    function copyFunction(id: string): void {
        if (id in target.scriptFunctions) return;

        const fn = source.scriptFunctions[id];

        if (!fn) throw new Error(`NPC bundle has no script function '${id}'.`);

        target.scriptFunctions[id] = fn;
    }

    function copyState(id: string): void {
        if (id in target.scriptStates) return;

        const state = source.scriptStates[id];

        if (!state) throw new Error(`NPC bundle has no script state '${id}'.`);

        target.scriptStates[id] = state;

        if (state.superStateId) {
            if (state.superStateId in source.scriptClasses) copyClass(state.superStateId);
            else copyState(state.superStateId);
        }

        for (const functionId of state.functionIds) copyFunction(functionId);
    }

    function copyClass(id: string): void {
        if (id in target.scriptClasses) return;

        const cls = source.scriptClasses[id];

        if (!cls) throw new Error(`NPC bundle has no script class '${id}'.`);

        target.scriptClasses[id] = cls;

        if (cls.superClassId) copyClass(cls.superClassId);
        if (cls.withinClassId in source.scriptClasses) copyClass(cls.withinClassId);
        for (const functionId of cls.functionIds) copyFunction(functionId);
        for (const stateId of cls.stateIds) copyState(stateId);
    }

    copyClass(classId);
}

export function splitObjectPath(path: string): [string, string] {
    const index = path.indexOf(".");

    return [path.slice(0, index), path.slice(index + 1)];
}

function getSkinNotifyIndices(skinNotifies: Record<string, ISkinNotifyDecodeInfo>): Set<number> {
    const indices = new Set<number>();

    function addTimeline(timeline: ISkinNotifyEntryDecodeInfo[]): void {
        for (const entry of timeline) {
            if (entry.skinIndex < 0) throw new Error(`Invalid skin notify index '${entry.skinIndex}'.`);
            indices.add(entry.skinIndex);
        }
    }

    for (const info of Object.values(skinNotifies)) {
        if (info.mode === "grouped") {
            for (const group of info.groups) addTimeline(group.timeline);
        } else addTimeline(info.timeline);
    }

    indices.add(0);

    return indices;
}

function getSkinMaterialPath(path: string, index: number): string {
    if (index === 0) return path;

    const [packageName, objectName] = splitObjectPath(path);

    if (!/_f$/i.test(objectName)) throw new Error(`Skin notify base material '${path}' does not end in '_f'.`);

    return `${packageName}.${objectName}${String.fromCharCode(48 + index)}`;
}

export function getCharacterRow(rows: Record<string, any>[], charIndex: number): Record<string, any> {
    const row = rows[charIndex];

    if (!row || row.face_mesh.length === 0) throw new Error(`Character group '${charIndex}' does not exist.`);

    return row;
}

function getCharacterArmorGroup(row: Record<string, any>): string {
    const name = splitObjectPath(row.face_mesh[0] as string)[1].replace(/_m\d+_f$/, "").toLowerCase();
    const group = SchemasC4.CHARACTER_ARMOR_GROUPS[name];

    if (!group) throw new Error(`Character armor group '${name}' does not exist.`);

    return group;
}

export function getCharacterArmorPaths(row: Record<string, any>, armor: Record<string, any>): CharacterPartPaths_T[] {
    const group = getCharacterArmorGroup(row);
    const meshes = armor[`${group}_mesh`] as string[];
    const textures = armor[`${group}_texture`] as string[];
    const additionalMeshes = armor[`${group}_additional_mesh`] as string[];
    const additionalTextures = armor[`${group}_additional_texture`] as string[];

    if (meshes.length !== textures.length)
        throw new Error(`Armor '${armor.id}' has ${meshes.length} meshes and ${textures.length} textures for '${group}'.`);
    if (additionalMeshes.length !== additionalTextures.length)
        throw new Error(`Armor '${armor.id}' has ${additionalMeshes.length} additional meshes and ${additionalTextures.length} additional textures for '${group}'.`);

    return [...meshes.map((mesh, i) => [mesh, textures[i]] as CharacterPartPaths_T), ...additionalMeshes.map((mesh, i) => [mesh, additionalTextures[i]] as CharacterPartPaths_T)].filter(part => part[0] && part[1]);
}

function getCharacterUnderwearPaths(row: Record<string, any>, armor: Record<string, any>): CharacterPartPaths_T[] {
    const group = getCharacterArmorGroup(row);
    const meshes = armor[`${group}_mesh`] as string[];
    const textures = armor[`${group}_texture`] as string[];

    if (!meshes.some(Boolean)) return []; // Stock Cotton has textures without meshes for m_orc_mystic.
    if (meshes.length !== textures.length)
        throw new Error(`Underwear '${armor.id}' has ${meshes.length} meshes and ${textures.length} textures for '${group}'.`);
    if (meshes.length > row.body_mesh.length)
        throw new Error(`Underwear '${armor.id}' has too many body parts for '${group}'.`);

    return meshes.map((mesh, i) => [mesh, textures[i]]);
}

function isUpperBodyPart([mesh]: CharacterPartPaths_T): boolean { return /_u$/i.test(mesh); }

function resolveCharacterPartPaths(row: Record<string, any>, headParts: CharacterPartPaths_T[], armorRows: Record<string, any>[], faceVariant: number, armor: ICharacterArmorSelection): [string[], string[]] {
    const faceMesh = row.face_mesh[0] as string;
    const faceTexture = row.face_tex[faceVariant % row.face_tex.length] as string;
    const bodyParts = (row.body_mesh as string[]).map((mesh, i) => [[mesh, row.body_tex[i]]] as CharacterPartPaths_T[]);
    const bodyIndices: Record<string, number> = { u: 0, l: 1, g: 2, b: 3 };
    const chest = armorRows.find(row => row.id === armor.chest);
    const isAllDress = chest?.body_part === SchemasC4.CHARACTER_ALLDRESS_SLOT;
    const isFullArmor = isAllDress || chest?.body_part === SchemasC4.CHARACTER_FULL_ARMOR_SLOT;

    if (armor.underwear) {
        const underwear = armorRows.find(row => row.id === armor.underwear);

        if (!underwear || underwear.body_part !== SchemasC4.CHARACTER_UNDERWEAR_SLOT)
            throw new Error(`Armor '${armor.underwear}' does not fit 'underwear'.`);

        // Underwear pairs use the chargrp body order: upper, lower, hands, feet.
        getCharacterUnderwearPaths(row, underwear).forEach((part, i) => {
            if (part[0] && part[1]) bodyParts[i] = [part];
        });
    }

    if (isFullArmor) bodyParts[bodyIndices.l] = []; // User::GetPcMeshName 0x738293: full armor supplies the lower mesh, including an empty entry.
    if (isAllDress) {
        bodyParts[bodyIndices.g] = [];
        bodyParts[bodyIndices.b] = [];
    }

    for (const slot of Object.keys(SchemasC4.CHARACTER_ARMOR_SLOTS)) {
        const id = armor[slot as keyof ICharacterArmorSelection];

        if (!id || slot === "legs" && isFullArmor || slot !== "chest" && isAllDress) continue;

        const armorRow = armorRows.find(row => row.id === id);

        if (!armorRow) throw new Error(`Armor '${id}' does not exist.`);
        if (!SchemasC4.CHARACTER_ARMOR_SLOTS[slot as keyof typeof SchemasC4.CHARACTER_ARMOR_SLOTS].includes(armorRow.body_part))
            throw new Error(`Armor '${id}' does not fit '${slot}'.`);

        const cleared = new Set<number>();

        for (const part of getCharacterArmorPaths(row, armorRow)) {
            const match = /_([ulgb])(?:_ad\d+)?$/i.exec(splitObjectPath(part[0])[1]);
            const index = match ? bodyIndices[match[1].toLowerCase()] : Object.keys(SchemasC4.CHARACTER_ARMOR_SLOTS).indexOf(slot);

            if (!cleared.has(index)) {
                bodyParts[index] = [];
                cleared.add(index);
            } else if (slot === "chest" && isFullArmor && bodyParts[index].some(([mesh, texture]) => mesh === part[0] && texture === part[1]))
                continue; // C1 User::GetPcMeshName 0x10414ab6 returns None for a repeated lower mesh.

            bodyParts[index].push(part);
        }
    }

    const body = bodyParts.flat();

    return [
        [faceMesh, ...headParts.map(piece => piece[0]), ...body.map(piece => piece[0])] as string[],
        [faceTexture, ...headParts.map(piece => piece[1]), ...body.map(piece => piece[1])] as string[]
    ];
}

function decodeTextureRGBA(info: ITextureDecodeInfo, useIntrinsicAlpha: IntrinsicAlpha_T = true): { width: number, height: number, buffer: ArrayBuffer } {
    let width = info.width, height = info.height, buffer: ArrayBuffer;
    let hasAlpha = info.isAlphaTexture || info.isMasked || useIntrinsicAlpha === "always";

    if (info.textureType === "rgba") {
        const data = info as IDataTextureDecodeInfo;

        if (data.format && data.format !== "rgba") throw new Error(`UI texture '${info.name}' has unsupported data format '${data.format}'.`);

        buffer = info.buffer.slice(0, width * height * 4);
    } else {
        if (info.textureType !== "dds") throw new Error(`UI texture '${info.name}' has unsupported type '${info.textureType}'.`);

        const header = new Int32Array(info.buffer, 0, 31);
        const fourCC = header[21], input = new Uint8Array(info.buffer, 128);

        height = header[3];
        width = header[4];

        switch (fourCC) {
            case DDSConstants.FOURCC_DXT1: buffer = dxt1ToRgba(width, height, input).buffer as ArrayBuffer; break;
            case DDSConstants.FOURCC_DXT3:
                buffer = dxt3ToRgba(width, height, input).buffer as ArrayBuffer;
                hasAlpha = hasAlpha || !!useIntrinsicAlpha;
                break;
            case DDSConstants.FOURCC_DXT5:
                buffer = dxt5ToRgba(width, height, input).buffer as ArrayBuffer;
                hasAlpha = hasAlpha || !!useIntrinsicAlpha;
                break;
            default: throw new Error(`UI texture '${info.name}' has unsupported FourCC 0x${(fourCC >>> 0).toString(16)}.`);
        }
    }

    if (!hasAlpha) {
        const pixels = new Uint8Array(buffer);

        for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
    }

    return { width, height, buffer };
}

function createMissingNpc(id: number): INpcDefinition {
    return {
        id, name: "", movementAnimationRate: 1, skillAttacks: [], enterEvent: null, questMark: null, ...MISSING_NPC_CLASS,
        sounds: { defense: { sounds: [], volume: 0, radius: 0 }, damage: { sounds: [], volume: 0, radius: 0, random: 0 }, item: null }
    };
}

function getLanguageValue(localization: UConfigLocalization, key: string): string {
    const languageSet = localization.getProperties("LanguageSet");
    const language = languageSet.find(property => property.name === languageSet.find(property => property.name === "Language").value).value;
    const property = localization.getProperties(language).find(property => property.name.toLowerCase() === `${language}_${key}`.toLowerCase());

    if (!property) throw new Error(`localization.ini has no '${language}_${key}'.`);

    return property.value;
}

function decodePetitionCategories(localization: UConfigLocalization): GameStrings_T["petitionCategories"] {
    const count = localization.getProperties("CategoryNum").find(property => property.name.toLowerCase() === "num");

    if (!count || !Number.isInteger(Number(count.value)) || Number(count.value) < 0) throw new Error(`Invalid petition CategoryNum in localization.ini.`);

    return Array.from({ length: Number(count.value) }, (_, index) => {
        const properties = localization.getProperties(`Category${index + 1}`);
        const title = properties.find(property => property.name.toLowerCase() === "title");
        const link = properties.find(property => property.name.toLowerCase() === "link");

        if (!title || !Number.isInteger(Number(title.value)) || !link || !link.value) throw new Error(`Invalid petition Category${index + 1} in localization.ini.`);

        return { titleId: Number(title.value), link: link.value };
    });
}

// OnNpcInfo loads this class for an NPC without its own (C4 0x10473875).
export const MISSING_NPC_CLASS = { className: "LineageMonster.Rabbit", mesh: "LineageMonsters.rabbit_m00", textures: ["LineageMonstersTex.rabbit_t00"], alternateTextures: [] as string[], isMissingClass: true };

export class DecodeEngine {
    protected assetLoader: AssetLoader = null;
    protected hasSweptCache = false;
    protected cacheCharGrpRows: Record<string, any>[] = null;
    protected cacheMusicInfoRows: Record<string, any>[] = null;
    protected cacheCharGroups: ICharacterGroup[] = null;
    protected cacheArmorGrpRows: Record<string, any>[] = null;
    protected cacheWeaponGrpRows: Record<string, any>[] = null;
    protected cacheEtcItemGrpRows: Record<string, any>[] = null;
    protected cacheItemNameRows: Record<string, any>[] = null;
    protected cacheNpcDefinitions: INpcDefinition[] = null;
    protected cacheSkillTables: Promise<SkillTables_T> = null;
    protected readonly cacheStoredAssets = new Map<string, StoredAssets_T>();
    protected cacheSoundPaths = new Map<string, SoundPath_T>();
    protected readonly cacheSkillSounds = new Map<string, DecodeLibrary>();
    protected cacheCharacterBundles = new Map<number, CachedBundle_T>();
    protected cacheCharacterPawnEffects = new Map<string, Promise<DecodeLibrary>>();
    protected cacheCharacterHairPieces = new Map<number, CharacterHairPieces_T>();
    protected cacheCharacterHairTables = new Map<string, Record<string, any>[]>();
    protected cacheNpcBundles = new Map<string, CachedBundle_T>();
    protected readonly cachePawnCombatEffects = new Map<string, Promise<DecodeLibrary>>();
    protected readonly sentScriptIds = { scriptClasses: new Set<string>(), scriptFunctions: new Set<string>(), scriptStates: new Set<string>(), scriptObjects: new Set<string>() };
    protected readonly sentSoundIds = new Set<string>();
    protected readonly cacheTextureBuffers = new Map<string, ArrayBuffer>();
    protected readonly sentTextureIds = new Set<string>();
    protected readonly confirmedTextureIds = new Set<string>();
    protected readonly cacheDecodePackages = new Map<APackage, number>();
    protected readonly cacheDecodePackageLoads = new Map<APackage, Promise<APackage>>();
    protected cacheAudioConfig: UConfigAudio = null;
    protected cacheHairConfig: UConfigHair = null;
    protected cacheEnchantConfig: Record<string, string> = null;
    protected readonly localizationFiles = new Map<string, string>();
    protected readonly configFiles = new Map<string, string>();
    protected readonly scriptLocalizations = new Map<string, Promise<UConfigLocalization>>();

    public setLoadSettings(settings: LoadSettings_T): void {
        this.assetLoader.packageCacheSettings = settings;
    }

    protected async sweepCache(settings: LoadSettings_T): Promise<void> {
        if (this.hasSweptCache) return;

        await DecodeCache.sweepDecodeCache(settings);
        this.hasSweptCache = true;
    }

    public async initialize(): Promise<void> {
        const assetList = await (await fetchAsset("asset-list.json")).json();

        for (const path of assetList.unsupported) {
            if (path.toLowerCase().endsWith(".int")) this.localizationFiles.set(path.toLowerCase(), path);
            if (/^system\/[^/]+\.ini$/i.test(path)) this.configFiles.set(path.slice(7).toLowerCase(), path);
        }

        this.assetLoader = await AssetLoader.Instantiate(assetList.supported);

        await this.assetLoader.using(this.assetLoader.getNativePackage(), { neverUnload: true });
        const pkgCore = await this.assetLoader.using(this.assetLoader.getCorePackage(), { neverUnload: true });
        const pkgEngine = await this.assetLoader.using(this.assetLoader.getEnginePackage(), { neverUnload: true });

        pkgCore.loadNativeClasses();
        // Material.DefaultMaterial references a Texture while the class defaults are loading.
        pkgEngine.fetchObjectByType<UClass>("Class", "Texture").loadSelf().buildClass(this.assetLoader.getNativePackage());
    }

    public async decodeClientConfig(settings: LoadSettings_T = {}): Promise<ClientConfig_T> {
        this.setLoadSettings(settings);
        const cacheSettings = { cache: settings.cache };
        const cached = await DecodeCache.loadCachedLibrary("client_config", cacheSettings);

        if (cached && cached.scriptLocalizationProperties) return cached;

        const config = await this.buildClientConfig();

        await DecodeCache.storeCachedLibraryDurable("client_config", cacheSettings, config);
        return config;
    }

    protected async buildClientConfig(): Promise<ClientConfig_T> {
        const defaults = new UConfigSystem(`assets/${this.configFiles.get("l2.ini") ?? "system/l2.ini"}`).decode();
        const user = new UConfigSystem(`assets/${this.configFiles.get("user.ini") ?? "system/user.ini"}`).decode();
        const [userConfig, warriorFile, scriptLocalization, scriptConfig] = await Promise.all([
            getUserConfig(defaults, user),
            new UConfigWarrior("assets/system/lineagewarrior.int").decode(),
            this.decodeLocalizationStrings(),
            this.decodeConfigFiles(new Map([["l2.ini", defaults], ["user.ini", user]]))
        ]);
        const warriorConfig = await warriorFile.load();
        const warriorAnimations: Record<string, WarriorAnimations_T> = {};

        for (const className of warriorConfig.getClassNames())
            warriorAnimations[className] = warriorConfig.getAnimations(className);

        const scriptLocalizationProperties = new Map<string, Map<string, LocalizationProperty_T[]>>();

        for (const [name, file] of this.scriptLocalizations)
            scriptLocalizationProperties.set(name, (await file).getSections());

        return { userConfig, warriorAnimations, scriptLocalization, scriptConfig, scriptLocalizationProperties };
    }

    protected async decodeConfigFiles(files: Map<string, Promise<UConfigIni>>): Promise<Map<string, Map<string, [string, string][]>>> {
        const entries = await Promise.all(Array.from(this.configFiles, async ([name, path]): Promise<[string, Map<string, [string, string][]>]> => {
            const file = await (files.get(name) ?? new UConfigIni(`assets/${path}`).decode());

            return [name, file.getSections()];
        }));

        return new Map(entries);
    }

    public async decodeBigHeadScales(settings: LoadSettings_T = {}): Promise<Record<string, number>> {
        const cacheSettings = { cache: settings.cache };
        const cached = await DecodeCache.loadCachedLibrary("big_head_scales", cacheSettings);

        if (cached) return cached;

        const config = await new UConfigBigHead("assets/system/bighead.int").decode();

        await config.load();
        await DecodeCache.storeCachedLibraryDurable("big_head_scales", cacheSettings, config.scales);

        return config.scales;
    }

    public async decodeL2Text(name: string): Promise<string> {
        if (!/^[\w-]+\.htm$/i.test(name)) throw new Error(`Invalid l2text name '${name}'.`);

        return (await new UL2Text(`assets/l2text/${name}`).decode()).getText();
    }

    public async decodeScriptLocalization(scriptClassPath: string): Promise<LocalizationProperty_T[]> {
        const separator = scriptClassPath.indexOf(".");

        if (separator < 1 || separator === scriptClassPath.length - 1) throw new Error(`Invalid UnrealScript class path '${scriptClassPath}'.`);

        const packageName = scriptClassPath.slice(0, separator).toLowerCase();
        const className = scriptClassPath.slice(separator + 1);
        const config = await this.getLocalizationFile(packageName);

        return config ? config.getProperties(className) : [];
    }

    protected async getLocalizationFile(packageName: string): Promise<UConfigLocalization> {
        const path = this.localizationFiles.get(`system/${packageName}.int`);

        if (!path) return null;
        if (!this.scriptLocalizations.has(packageName)) this.scriptLocalizations.set(packageName, this.loadLocalizationFile(path));
        return await this.scriptLocalizations.get(packageName);
    }

    protected async loadLocalizationFile(path: string): Promise<UConfigLocalization> {
        const config = await new UConfigLocalization(`assets/${path}`).decode();

        return await config.load();
    }

    protected async decodeLocalizationStrings(): Promise<Map<string, Map<string, Map<string, string>>>> {
        const packages = Array.from(this.localizationFiles.keys()).filter(path => path.startsWith("system/")).map(path => path.slice(7, -4));
        const files = await Promise.all(packages.map(name => this.getLocalizationFile(name)));

        return new Map(packages.map((name, index) => [name, files[index].getStrings()]));
    }

    protected collectPackageBuffers(): Set<ArrayBuffer> {
        const buffers = new Set<ArrayBuffer>();

        for (const packages of (this.assetLoader as any).packages.values()) {
            for (const pkg of packages.values()) {
                const buffer = (pkg as any).buffer;

                if (buffer instanceof ArrayBuffer) buffers.add(buffer);
            }
        }

        return buffers;
    }

    public async decodeSector(sectorName: string, settings: LoadSettings_T, onCache?: (fromCache: boolean) => void): Promise<{ library: any, fromCache: boolean }> {
        this.setLoadSettings(settings);
        await this.sweepCache(settings);

        console.log(`[decode] decoding sector '${sectorName}'`);

        const start = performance.now();
        const result = await this.decodeSectorCore(sectorName, settings, true, onCache);

        console.log(`[decode] sector '${sectorName}' decoded in ${(performance.now() - start).toFixed(0)}ms${result.fromCache ? " (from cache)" : ""}`);

        return result;
    }

    public async decodeSectorBinary(sectorName: string, settings: LoadSettings_T, onCache?: (fromCache: boolean) => void): Promise<BinarySector_T> {
        this.setLoadSettings(settings);
        await this.sweepCache(settings);

        const cached = !(settings as any).isSkyLevel ? await DecodeCache.openCachedLibrary(sectorName, settings, (value, name, uuid) => this.prepareCachedPackageAsset(value, name, uuid)) : null;
        let library: DecodeLibrary, fromCache = true;
        if (cached) {
            if (onCache) onCache(true);
            library = cached.library;
            this.prepareCachedSector(library);
            await hydrateLibraryFile(cached, library.materials);
        } else ({ library, fromCache } = await this.decodeSectorCore(sectorName, settings, false, onCache));

        const { transfer, fresh } = this.prepareTransfer(library);
        const buffer = await serializeLibraryBuffer(transfer, cached);

        for (const [sent, id] of fresh) sent.add(id);
        return { buffer, fromCache };
    }

    public async decodeSectorTransfer(sectorName: string, settings: LoadSettings_T, onCache?: (fromCache: boolean) => void): Promise<{ library: DecodeLibrary, buffers: ArrayBuffer[], forgetSent: () => void }> {
        this.setLoadSettings(settings);
        await this.sweepCache(settings);
        const cached = !(settings as any).isSkyLevel ? await DecodeCache.openCachedLibrary(sectorName, settings, (value, name, uuid) => this.prepareCachedPackageAsset(value, name, uuid)) : null;
        if (cached && onCache) onCache(true);

        if (cached)
            for (const sound of cached.library.soundBlobCache.values())
                if (!sound.assetName || !this.sentSoundIds.has(sound.assetName.toLowerCase()))
                    sound.data = (sound.data as any).isLibraryChunk === true ? await getLibraryChunkBlob(cached, sound.data, sound.mimeType) : new Blob([sound.data], { type: sound.mimeType });

        const library = cached ? await this.hydrateSectorTransfer(cached) : (await this.decodeSectorCore(sectorName, settings, false, onCache)).library;
        const { transfer, fresh } = this.prepareTransfer(library);
        const retained = new Set(this.cacheTextureBuffers.values());

        for (const cached of this.cacheSoundPaths.values())
            if (ArrayBuffer.isView(cached.sound.data)) retained.add(cached.sound.data.buffer as ArrayBuffer);

        const buffers = new Set<ArrayBuffer>();

        if (cached) {
            for (const value of cached.values.values())
                buffers.add(ArrayBuffer.isView(value) ? value.buffer as ArrayBuffer : value);
            for (const buffer of cached.packageBuffers) buffers.add(buffer);
        } else {
            for (const buffer of collectTransferables(transfer, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => transfer[key]))) buffers.add(buffer);
        }

        for (const [sent, id] of fresh) sent.add(id);
        return { library: transfer, buffers: Array.from(buffers).filter(buffer => !retained.has(buffer)), forgetSent: () => { for (const [sent, id] of fresh) sent.delete(id); } };
    }

    protected prepareCachedPackageAsset(value: any, name: string, uuid: string): any {
        if ((name === "scriptFunctions" || name === "scriptStates") && this.sentScriptIds[name].has(uuid)) return null;
        if (name === "soundBlobCache" && value.assetName && this.sentSoundIds.has(value.assetName.toLowerCase())) value.data = null;
        if (name !== "materials") return value;
        if (value.materialType === "sprite") value.sprites = value.sprites.map((texture: ITextureDecodeInfo) => ({ ...texture }));
        this.prepareCachedMaterialTextures(uuid, value);
        return value;
    }

    protected prepareCachedMaterialTextures(id: string, material: any): void {
        const textures = material.materialType === "texture" ? [material as ITextureDecodeInfo] : material.materialType === "sprite" ? (material as IAnimatedSpriteDecodeInfo).sprites : [];
        textures.forEach((texture, index) => {
            const key = (texture as any).sharedTextureKey || `${texture.name ? texture.name.toLowerCase() : `${id}:${index}`}:${texture.textureType}:${texture.buffer.byteLength}`;
            if (this.confirmedTextureIds.has(key)) {
                (texture as any).sharedTextureKey = key;
                texture.buffer = null;
                return;
            }
            const buffer = this.cacheTextureBuffers.get(key);
            if (buffer) texture.buffer = buffer;
        });
    }

    protected prepareCachedSector(library: DecodeLibrary): void {
        for (const key of ["scriptFunctions", "scriptStates"] as const)
            for (const id of Object.keys(library[key]))
                if (this.sentScriptIds[key].has(id)) library[key][id] = null;

        for (const [id, material] of Object.entries(library.materials))
            this.prepareCachedMaterialTextures(id, material);

        for (const sound of library.soundBlobCache.values())
            if (sound.assetName && this.sentSoundIds.has(sound.assetName.toLowerCase())) sound.data = null;
    }

    protected async hydrateSectorTransfer(cached: SeekableLibrary_T): Promise<DecodeLibrary> {
        this.prepareCachedSector(cached.library);
        return hydrateLibraryAssets(cached);
    }

    public async precacheSector(sectorName: string, settings: LoadSettings_T): Promise<PrecacheResult_T> {
        this.setLoadSettings(settings);
        await this.sweepCache(settings);

        if (await DecodeCache.hasCachedLibrary(sectorName, settings))
            return { cached: true, bytes: 0 };
        if (isStorageFull()) return { cached: false, bytes: 0 };

        try {
            const pkg = await this.usingDecodePackage(this.assetLoader.getPackage(sectorName, "Level"));
            const packageCache = await this.openPackageCache(pkg, settings);
            const library = await packageCache.withReaders(() => buildDecodeLibrary(pkg, sectorName, settings, packageCache));

            await this.pullSectorScriptAssets(sectorName, library, settings, packageCache);
            await packageCache.flush();
            buildStaticMeshBatchData(library);
            prepareLibraryForTransfer(library, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => library[key]));
            if (settings.rgbaTextures !== false) convertDDSMaterialsToRGBA(library);

            return { cached: false, bytes: await DecodeCache.storeCachedLibraryDurable(sectorName, settings, await packageCache.externalize(library)) };
        } finally {
            this.freeSector(sectorName);
        }
    }

    protected async decodeSectorCore(sectorName: string, settings: LoadSettings_T, withSoundUris: boolean = true, onCache?: (fromCache: boolean) => void): Promise<{ library: any, fromCache: boolean }> {
        const convertToRGBA = (settings as any).rgbaTextures !== false; // false = client uploads DDS as-is (s3tc)

        // Sky-level material UUIDs are session-random.
        const cacheable = !(settings as any).isSkyLevel;

        const cached = cacheable ? await DecodeCache.loadCachedLibrary(sectorName, settings) : null;
        if (onCache) onCache(!!cached);

        if (cached) {
            if (withSoundUris) refreshSoundBlobUris(cached);

            return { library: cached, fromCache: true };
        }

        const pkg = await this.usingDecodePackage(this.assetLoader.getPackage(sectorName, "Level"));
        const packageCache = await this.openPackageCache(pkg, settings);
        const library = await packageCache.withReaders(() => buildDecodeLibrary(pkg, sectorName, settings, packageCache));

        await this.pullSectorScriptAssets(sectorName, library, settings, packageCache);
        await packageCache.flush();
        buildStaticMeshBatchData(library);

        prepareLibraryForTransfer(library, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => library[key]));

        if (convertToRGBA) convertDDSMaterialsToRGBA(library);
        this.freeSector(sectorName);
        if (cacheable) await DecodeCache.storeCachedLibraryDurable(sectorName, settings, await packageCache.externalize(library));

        // Main-thread decode owns these blob URLs.
        if (withSoundUris) refreshSoundBlobUris(library);

        return { library, fromCache: false };
    }

    protected createDecodeBuilder(library: DecodeLibrary, settings: LoadSettings_T, packageCache: PackageCache = new PackageCache(settings)): DecodeLibraryBuilder {
        return new DecodeLibraryBuilder(library, settings, packageCache);
    }

    protected async openPackageCache(pkg: APackage, settings: LoadSettings_T, buildDependencies: boolean = true, lockedPath: string = null): Promise<PackageCache> {
        const cache = new PackageCache(settings);
        const packages = this.assetLoader.getDependencies(pkg).filter(path => path !== this.assetLoader.getNativePackage().path).map(path => this.assetLoader.getPackage(path));
        await cache.open(packages);
        await cache.build(buildDependencies ? packages : [pkg], lockedPath);
        return cache;
    }

    public async getSectorPackages(sectorName: string, settings: LoadSettings_T, ready: (packages: string[]) => void = null): Promise<string[]> {
        return this.getPackageDependencies(this.assetLoader.getPackage(sectorName, "Level").path, settings, ready);
    }

    public async getPackageDependencies(path: string, settings: LoadSettings_T, ready: (packages: string[]) => void = null, characterNames: string[] = null): Promise<string[]> {
        this.setLoadSettings(settings);
        const pkg = this.assetLoader.getPackage(path), packages: string[] = [];
        const cache = new PackageCache(settings);

        let meshPackages: APackage[] = null;
        if (characterNames) {
            meshPackages = [];
            for (const row of await this.decodeCharGrp()) {
                if (!row.face_mesh.length) continue;
                const [name, mesh] = splitObjectPath(row.face_mesh[0]);
                if (!characterNames.includes(mesh.replace(/_m\d+_f$/, ""))) continue;

                const meshPackage = this.assetLoader.getPackage(name, "SkeletalMesh");
                if (!meshPackages.includes(meshPackage)) meshPackages.push(meshPackage);
            }
        }

        await this.assetLoader.preparePackages(pkg, 4, async entries => {
            const convertible = entries.filter(entry => /\.(usx|utx|uax)$/i.test(entry.path));
            for (const entry of convertible) await this.assetLoader.load(entry);
            await cache.open(convertible);
            const paths = convertible.filter(entry => !cache.isComplete(entry.path)).map(entry => entry.path);
            packages.push(...paths);
            if (ready && paths.length) ready(paths);
        }, meshPackages);
        await this.usingDecodePackage(pkg);
        return packages;
    }

    public async precachePackage(path: string, settings: LoadSettings_T, buildDependencies: boolean = true, lockHeld: boolean = false): Promise<{ exports: number, hits: number, misses: number }> {
        this.setLoadSettings(settings);
        const pkg = await this.usingDecodePackage(this.assetLoader.getPackage(path));
        const cache = await this.openPackageCache(pkg, settings, buildDependencies, lockHeld ? pkg.path : null);
        return { exports: Object.keys((cache as any).packages.get(pkg.path)?.entries || {}).filter(key => !key.endsWith(":frame")).length, hits: cache.hits, misses: cache.misses };
    }

    public freeSector(sectorName: string) {
        const pkg = this.assetLoader.getPackage(sectorName, "Level");

        if (!this.cacheDecodePackages.delete(pkg)) return;

        this.assetLoader.free(pkg);
    }

    public async decodeEnvConfig(settings: LoadSettings_T = {}): Promise<any> {
        this.setLoadSettings(settings);
        const cacheSettings = { cache: settings.cache };
        const cached = await DecodeCache.loadCachedLibrary("environment", cacheSettings);

        if (cached) return cached;

        const config = await this.buildEnvConfig();

        await DecodeCache.storeCachedLibraryDurable("environment", cacheSettings, config);
        return config;
    }

    protected async buildEnvConfig(): Promise<any> {
        const pkgL2Skies = await this.assetLoader.using(this.assetLoader.getPackage("l2_skies", "Texture"), { neverUnload: true });
        const envFile = await (new UConfigEnv("assets/system/env.int").asReadable()).decode();
        const envConfig = await envFile.load(this.assetLoader.getNativePackage(), this.assetLoader.getEnginePackage(), pkgL2Skies);

        return envConfig.getDecodeInfo();
    }

    // one counted ref per package, handed back once nothing decoded from it for a while
    protected async usingDecodePackage<T extends APackage>(pkg: T): Promise<T> {
        const finish = startLoadingStep("dependencies", pkg.path);
        try {
            if (!this.cacheDecodePackages.has(pkg)) {
                let pending = this.cacheDecodePackageLoads.get(pkg);

                if (!pending) this.cacheDecodePackageLoads.set(pkg, pending = this.assetLoader.using(pkg));

                try {
                    await pending;
                } finally {
                    if (this.cacheDecodePackageLoads.get(pkg) === pending) this.cacheDecodePackageLoads.delete(pkg);
                }
            }

            else await this.assetLoader.load(pkg);

            this.cacheDecodePackages.set(pkg, performance.now());

            return pkg;
        } finally {
            finish();
        }
    }

    public forgetCachedFiles(): void {
        this.cacheNpcBundles.clear();
        this.cacheCharacterBundles.clear();
        this.cachePawnCombatEffects.clear();
        this.releaseDecodePackages(0);
    }

    public releaseDecodePackages(idleMs: number): void {
        const now = performance.now();

        for (const [pkg, lastUsed] of this.cacheDecodePackages) {
            if (now - lastUsed < idleMs) continue;

            this.cacheDecodePackages.delete(pkg);
            this.assetLoader.free(pkg);
        }
    }

    public getMemoryStats(): WorkerMemoryStats_T {
        let buffers = 0, packages = 0;

        for (const byExt of (this.assetLoader as any).packages.values()) for (const pkg of byExt.values()) {
            if (!pkg.buffer && !pkg.source) continue;

            buffers += (pkg.buffer ? pkg.buffer.byteLength : 0) + (pkg.source ? pkg.source.getMemorySize() : 0);
            packages++;
        }

        return { buffers, packages };
    }

    protected async prepareCharacterPackage(pkg: APackage, builder: DecodeLibraryBuilder, prepared: Set<APackage>): Promise<void> {
        if (prepared?.has(pkg)) return;
        await this.usingDecodePackage(pkg);
        await builder.preparePackageCache(pkg);
        if (prepared) prepared.add(pkg);
    }

    protected async fetchSkeletalMesh(path: string, builder: DecodeLibraryBuilder, required = true, prepared: Set<APackage> = null): Promise<USkeletalMesh | null> {
        const [packageName, objectName] = splitObjectPath(path);

        if (!required && !this.assetLoader.hasPackage(packageName, "Animation")) return null;

        const pkg = this.assetLoader.getPackage(packageName, "Animation");
        await this.prepareCharacterPackage(pkg, builder, prepared);
        const lowerName = objectName.toLowerCase();
        const entry = pkg.exportGroups.SkeletalMesh.find(entry => (entry.export.objectName as string).toLowerCase() === lowerName);

        if (!entry && required) throw new Error(`Skeletal mesh '${objectName}' not found in '${packageName}'.`);

        return entry ? pkg.fetchObject<USkeletalMesh>(entry.index + 1) : null;
    }

    protected async fetchCharacterMaterial(path: string, builder: DecodeLibraryBuilder, required = true, prepared: Set<APackage> = null): Promise<UMaterial | null> {
        const [packageName, objectName] = splitObjectPath(path);

        if (!required && !this.assetLoader.hasPackage(packageName, "Texture")) return null;

        const pkg = this.assetLoader.getPackage(packageName, "Texture");
        await this.prepareCharacterPackage(pkg, builder, prepared);
        const lowerName = objectName.toLowerCase();
        const entry = pkg.exports.find(entry => objectName.includes(".") ? pkg.getObjectPath(entry).toLowerCase() === path.toLowerCase() : (entry.objectName as string).toLowerCase() === lowerName);

        if (!entry && required) throw new Error(`Material '${objectName}' not found in '${packageName}'.`);

        return entry ? pkg.fetchObject<UMaterial>(entry.index + 1) : null;
    }

    protected async pullCharacterSkinMaterials(builder: DecodeLibraryBuilder, skinNotifies: Record<string, ISkinNotifyDecodeInfo>, basePath: string, baseMaterial: string): Promise<Record<number, string>> {
        const materials: Record<number, string> = { 0: baseMaterial };

        for (const index of getSkinNotifyIndices(skinNotifies)) {
            if (index === 0) continue;

            const path = getSkinMaterialPath(basePath, index);

            materials[index] = builder.pullMaterial(await this.fetchCharacterMaterial(path, builder));
        }

        return materials;
    }

    protected async fetchScriptClass(path: string): Promise<[APackage, UClass]> {
        const [packageName, objectName] = splitObjectPath(path);
        const lowerName = objectName.toLowerCase();
        const pkg = this.assetLoader.getPackage(packageName, "Script");

        if (!allCharacterCreationRacesEnabled && packageName.toLowerCase() === "lineagewarrior") {
            const rows = await this.decodeCharGrp();
            const row = rows.find(row => row.face_mesh.length && splitObjectPath(row.face_mesh[0])[1].replace(/_m\d+_f$/, "").toLowerCase() === lowerName);

            if (row) {
                const [meshPackage] = splitObjectPath(row.face_mesh[0]);

                // LineageWarrior imports every race's default skeletal meshes.
                await Promise.all([
                    this.assetLoader.preparePackages(pkg, 4, null, []),
                    this.usingDecodePackage(this.assetLoader.getPackage(meshPackage, "SkeletalMesh"))
                ]);
            }
        }

        await this.usingDecodePackage(pkg);
        const actualName = (pkg.exports.find(entry => (entry.objectName as string).toLowerCase() === lowerName)?.objectName as string) || objectName;
        const cls = pkg.fetchObjectByType<UClass>("Class", actualName);

        if (!cls) throw new Error(`Script class '${path}' not found.`);

        return [pkg, cls.loadSelf()];
    }

    protected async getAudioConfig(): Promise<UConfigAudio> {
        if (!this.cacheAudioConfig) this.cacheAudioConfig = (await new UConfigAudio("assets/system/alaudio.int").decode()).load();

        return this.cacheAudioConfig;
    }

    protected async pullPawnSounds(library: DecodeLibrary, builder: DecodeLibraryBuilder, profile: IPawnSoundsDecodeInfo): Promise<void> {
        const config = await this.getAudioConfig();

        library.pawnSounds = { ...profile };

        for (const [key, sound] of [["critical", config.getCriticalSound()], ["soulshot", config.getSoulshotSound()]] as const)
            library.pawnSounds[key] = { ...sound, sound: sound.sound && sound.sound.toLowerCase() !== "none" ? await this.pullSoundPath(builder, sound.sound, false) : null };

        for (const key of ["attack", "defense", "damage", "item", "shield"] as const) {
            const set = profile[key];

            if (!set) continue;

            const arrSounds = await Promise.all(set.sounds.map(path => path && path.toLowerCase() !== "none" ? this.pullSoundPath(builder, path, false) : null));

            library.pawnSounds[key] = { ...set, sounds: arrSounds } as any;
        }
    }

    protected async pullCharacterSounds(library: DecodeLibrary, builder: DecodeLibraryBuilder, row: Record<string, any>, chestId: number = 0, leftHandId: number = 0, bootsId: number = 0): Promise<void> {
        const key = JSON.stringify([row.face_mesh[0], chestId, leftHandId, bootsId, "attack-item"]);
        const sounds = await this.getStoredAssets("character_sounds", key, builder.getSettings(), async () => {
            const sounds = new DecodeLibrary();

            await this.decodeCharacterSounds(sounds, this.createDecodeBuilder(sounds, builder.getSettings()), row, chestId, leftHandId, bootsId);
            prepareLibraryForTransfer(sounds, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => sounds[key]));

            return sounds;
        });

        copyLibraryAssets(library, sounds);
        library.pawnSounds = sounds.pawnSounds;
    }

    protected async decodeCharacterSounds(library: DecodeLibrary, builder: DecodeLibraryBuilder, row: Record<string, any>, chestId: number, leftHandId: number, bootsId: number): Promise<void> {
        const audio = await this.getAudioConfig();
        const config = audio.getPawnSound("CharSound");
        const itemConfig = audio.getPawnSound("ItemSound");
        const armor = chestId ? (await this.decodeArmorGrp()).find(item => item.id === chestId) : null;
        const shield = leftHandId ? (await this.decodeWeaponGrp()).find(item => item.id === leftHandId) : null;
        const boots = bootsId ? (await this.decodeArmorGrp()).find(item => item.id === bootsId) : null;

        if (chestId && !armor) throw new Error(`Defense item '${chestId}' was not found in armorgrp.`);
        if (bootsId && !boots) throw new Error(`Boots item '${bootsId}' was not found in armorgrp.`);

        // Engine.dll CharDataLoad 0x70ce21/0x70ce83 caps defense/damage lists at 5/3 without removing NAME_None slots.
        await this.pullPawnSounds(library, builder, {
            attack: { sounds: row.snd_att, volume: config.volume, radius: config.radius },
            defense: { sounds: row.snd_def.slice(0, 5), volume: config.volume, radius: config.radius },
            damage: { sounds: row.snd_dmg.slice(0, 3), volume: config.volume, radius: config.radius, random: config.random },
            // Engine.dll OnUserInfo 0x74b965..0x74b974; SetPawnResource 0x73bf72..0x73bfcc: DefenseItemClassID is chest slot2.
            item: armor && armor.tag === 1 ? { sounds: armor.item_sound, volume: itemConfig.volume, radius: itemConfig.radius } : null,
            shield: shield && shield.tag === 0 ? { sounds: shield.item_sound, volume: itemConfig.volume, radius: itemConfig.radius } : null
        });

        library.pawnSounds.attackVoice = await Promise.all(["voice_snd_hand", "voice_snd_1hs", "voice_snd_2hs", "voice_snd_dual", "voice_snd_pole", "voice_snd_bow", "voice_snd_throw", "voice_snd_fist"].map(async field => {
            const paths = row[field] as string[];

            return await Promise.all(paths.map(path => path && path.toLowerCase() !== "none" ? this.pullSoundPath(builder, path, false) : null));
        }));

        if (boots && boots.tag === 1)
            library.pawnSounds.boots = await Promise.all(boots.item_sound.map((path: string) => path && path.toLowerCase() !== "none" ? this.pullSoundPath(builder, path, false) : null));
    }

    protected async pullSoundPath(builder: DecodeLibraryBuilder, path: string, required: boolean = true, isMetadataOnly = false): Promise<string> {
        const key = path.toLowerCase(), cached = this.cacheSoundPaths.get(key);

        if (cached) {
            if (!isMetadataOnly && !builder.library.soundBlobCache.has(cached.name)) builder.library.soundBlobCache.set(cached.name, Object.assign({}, cached.sound));
            builder.library.sounds[cached.name] = cached.name;
            builder.library.scriptObjects[key] = builder.library.scriptObjects[cached.name.toLowerCase()] = cached.scriptObject;
            return cached.name;
        }

        const [packageName, objectName] = splitObjectPath(path);

        if (!required && !this.assetLoader.hasPackage(packageName, "Sound")) return null;

        const pkg = await this.usingDecodePackage(this.assetLoader.getPackage(packageName, "Sound"));
        const lowerName = objectName.toLowerCase();
        const entry = pkg.exportGroups.Sound.find(entry => objectName.includes(".") ? pkg.getObjectPath(entry.export).toLowerCase() === key : (entry.export.objectName as string).toLowerCase() === lowerName);

        if (!entry) {
            if (!required) return null;
            throw new Error(`Sound '${objectName}' not found in '${packageName}'.`);
        }

        await builder.preparePackageCache(pkg);
        const sound = pkg.fetchObject<USound>(entry.index + 1);
        const soundName = sound.name;

        if (isMetadataOnly) {
            builder.library.sounds[soundName] = soundName;
            builder.library.scriptObjects[key] = builder.library.scriptObjects[soundName.toLowerCase()] = dumpObjectClass(sound);
            return soundName;
        }
        const decoded = builder.pullSound(sound);

        if (!decoded) throw new Error(`Sound '${path}' has no audio data.`);

        decoded.data = decoded.data.slice();
        builder.library.scriptObjects[key] = builder.library.scriptObjects[soundName.toLowerCase()];
        this.cacheSoundPaths.set(key, { name: soundName, scriptObject: builder.library.scriptObjects[key], sound: { uri: null, data: decoded.data, mimeType: decoded.mimeType, assetName: decoded.assetName } });

        return soundName;
    }

    protected async pullSwimSoundSet(builder: DecodeLibraryBuilder, config: SwimSoundSet_T): Promise<IAnimationSwimSoundSetDecodeInfo> {
        return {
            sounds: await Promise.all(config.sounds.map(path => this.pullSoundPath(builder, path))),
            volume: config.volume,
            radius: config.radius,
            random: config.random
        };
    }

    protected async pullAnimationNotifyAssets(builder: DecodeLibraryBuilder, animationNotifies: Record<string, IAnimationNotifyDecodeInfo[]>): Promise<void> {
        const swimNotifies: IAnimationSwimSoundNotifyDecodeInfo[] = [];

        for (const notifications of Object.values(animationNotifies))
            for (const notify of notifications)
                if (notify.object?.type === "swimSound") swimNotifies.push(notify.object);

        if (swimNotifies.length === 0) return;

        const config = (await this.getAudioConfig()).getSwimSound();
        const [surface, underwater] = await Promise.all([this.pullSwimSoundSet(builder, config.surface), this.pullSwimSoundSet(builder, config.underwater)]);

        for (const notify of swimNotifies) {
            notify.surface = surface;
            notify.underwater = underwater;
        }
    }

    protected async pullScriptEffectTemplates(library: DecodeLibrary, builder: DecodeLibraryBuilder): Promise<void> {
        const paths = new Set<string>();
        const programs = [...Object.values(library.scriptFunctions), ...Object.values(library.scriptStates), ...Object.values(library.scriptClasses)];

        for (const info of programs)
            for (const entry of info.program.entries)
                if (typeof entry.value === "string" && /^LineageEffect\./i.test(entry.value)) paths.add(entry.value);

        if (paths.size === 0) return;

        for (const path of paths) await this.pullEffectTemplate(library, builder, path);
    }

    protected async pullAnimationNotifyEffects(builder: DecodeLibraryBuilder, animationNotifies: Record<string, IAnimationNotifyDecodeInfo[]>): Promise<void> {
        const paths = new Set<string>();

        for (const notifications of Object.values(animationNotifies))
            for (const notify of notifications)
                if (notify.object?.type === "effect" && notify.object.effectClass) paths.add(notify.object.effectClass);

        for (const path of paths)
            if (!builder.library.effectTemplates[path]) await this.pullEffectTemplate(builder.library, builder, path);
    }

    protected async pullSkillVisuals(library: DecodeLibrary, builder: DecodeLibraryBuilder, attacks: readonly NpcSkillAttack_T[]): Promise<void> {
        await decodeSkillVisuals(library, attacks, async packageName => {
            const pkg = await this.usingDecodePackage(this.assetLoader.getPackage(packageName, "Effect"));

            await builder.preparePackageCache(pkg);
            return pkg;
        }, (path, pullScript, weaponId) => this.pullEffectTemplate(library, builder, path, pullScript, weaponId), (path, required) => this.pullSoundPath(builder, path, required));
    }

    protected async pullScriptActorTemplates(library: DecodeLibrary, builder: DecodeLibraryBuilder): Promise<void> {
        const paths = new Set<string>();
        const programs = [...Object.values(library.scriptFunctions), ...Object.values(library.scriptStates), ...Object.values(library.scriptClasses)];

        for (const program of programs)
            for (const entry of program.program.entries)
                if (entry.type === "objectRef" && typeof entry.value === "string" && /^LineageNpc\./i.test(entry.value)) paths.add(entry.value);

        for (const path of paths) {
            const [, cls] = await this.fetchScriptClass(path);
            const properties = dumpObjectScriptProperties(cls);
            const meshPath = properties.Mesh;

            if (typeof meshPath !== "string" || meshPath.toLowerCase() === "none") continue;

            const info = Object.assign({}, builder.pullSkeletalMesh(await this.fetchSkeletalMesh(meshPath, builder), false));

            builder.pullScriptClassFunctions([cls]);
            info.scriptClassId = cls.name;
            info.scriptProperties = properties;
            library.actorTemplates[path] = info;
            library.actorTemplates[cls.name] = info;
        }
    }

    protected async pullEffectTemplate(library: DecodeLibrary, builder: DecodeLibraryBuilder, path: string, pullScript: boolean = false, weaponId?: number): Promise<void> {
        const [pkg, cls] = await this.fetchScriptClass(path);
        await builder.preparePackageCache(pkg);
        const emitter = pkg.newObject<UEmitter>(cls);

        emitter.objectName = cls.objectName;

        const info = emitter.getTemplateDecodeInfo(builder);

        info.scriptClassId = cls.name;
        info.scriptProperties = dumpObjectScriptProperties(emitter);
        library.effectTemplates[path] = info;
        library.effectTemplates[cls.name] = info;

        if (pullScript || info.drawType === "mesh") {
            builder.pullScriptClasses([cls]);

            for (let current = library.scriptClasses[cls.name]; current; current = library.scriptClasses[current.superClassId])
                for (const [name, value] of Object.entries(current.defaults))
                    if (!(name in info.scriptProperties)) info.scriptProperties[name] = value;
        } else builder.pullScriptClassFunctions([cls]);

        applyEffectSkinDefaults(cls.name, info.scriptProperties);

        if (weaponId !== undefined) {
            const row = (await this.decodeWeaponGrp()).find(row => row.id === weaponId);

            if (!row || row.wpn_mesh.length !== 1 || info.drawType !== "mesh") throw new Error(`Native effect '${path}' cannot load weapon '${weaponId}'.`);

            info.scriptProperties.Mesh = row.wpn_mesh[0];
            info.scriptProperties.Skins = row.wpn_tex.slice();
        }

        await this.pullScriptAssets(library, builder, cls.name, info.scriptProperties);
    }

    protected async pullScriptAssets(library: DecodeLibrary, builder: DecodeLibraryBuilder, classId: string, properties: Record<string, any>, animations = false, useBaseMesh = false): Promise<void> {
        const meshes = new Set<string>();
        const materials = new Set<string>();
        const sounds = new Set<string>();

        if (properties.Mesh && properties.Mesh.toLowerCase() !== "none") meshes.add(properties.Mesh);
        for (const skin of properties.Skins || [])
            if (skin && skin.toLowerCase() !== "none") materials.add(skin);

        const functions = Object.values(library.scriptFunctions);

        for (let cls = library.scriptClasses[classId]; cls; cls = library.scriptClasses[cls.superClassId])
            for (const fn of functions) {
                if (fn.owner !== cls.id) continue;

                const entries = fn.program.entries;

                for (let i = 0; i < entries.length - 4; i++) {
                    if (entries[i].type !== "functionRef" || (entries[i].value as string).toLowerCase() !== "core.object.dynamicloadobject") continue;
                    if (entries[i + 2].type !== "string" || entries[i + 4].type !== "objectRef") continue;

                    const path = entries[i + 2].value as string;
                    const type = (entries[i + 4].value as string).toLowerCase();

                    if (type === "engine.skeletalmesh") meshes.add(path);
                    else if (type === "engine.texture" || type === "engine.material") materials.add(path);
                    else if (type === "engine.sound") sounds.add(path);
                }
            }

        for (const path of meshes)
            if (!library.scriptMeshes[path.toLowerCase()]) {
                const mesh = await this.fetchSkeletalMesh(path, builder);

                library.scriptMeshes[path.toLowerCase()] = builder.pullSkeletalMesh(mesh, animations, true, animations, useBaseMesh);
                library.scriptObjects[path.toLowerCase()] = dumpObjectClass(mesh);
            }
        for (const path of materials)
            if (!library.scriptMaterials[path.toLowerCase()]) {
                const material = await this.fetchCharacterMaterial(path, builder);
                const object = dumpObjectClass(material), uuid = builder.pullMaterial(material);

                library.scriptMaterials[path.toLowerCase()] = uuid;
                library.scriptMaterials[object.path.toLowerCase()] = uuid;
                if (!library.scriptObjects[path.toLowerCase()]?.properties) library.scriptObjects[path.toLowerCase()] = object;
            }
        for (const path of sounds)
            if (!(path in library.sounds)) {
                library.sounds[path] = await this.pullSoundPath(builder, path, false, builder.getSettings().loadAudio === false);
                if (library.sounds[path] === null) console.warn(`[decode] Script sound '${path}' does not exist.`);
            }
    }

    protected async pullSectorScriptAssets(sectorName: string, library: DecodeLibrary, settings: LoadSettings_T, packageCache: PackageCache = null): Promise<void> {
        const [, cls] = await this.fetchScriptClass("Engine.DefaultPhysicsVolume"), [, modifier] = await this.fetchScriptClass("Engine.L2ColorModifier");
        const builder = this.createDecodeBuilder(library, settings, packageCache);

        builder.pullScriptClasses([cls, modifier]);
        const sounds = new Set<string>();

        for (const actor of library.levelActors) {
            if (!actor) continue;
            let cls = library.scriptClasses[actor.scriptClassId];

            while (cls && cls.id !== "engine.Mover") cls = library.scriptClasses[cls.superClassId];
            if (!cls) continue;
            const properties = actor.sharedScriptProperties ? { ...actor.sharedScriptProperties, ...actor.scriptProperties } : actor.scriptProperties;

            for (const field of ["OpeningSound", "OpenedSound", "ClosingSound", "ClosedSound"]) {
                let sound = properties[field];

                if (sound === undefined)
                    for (let cls = library.scriptClasses[actor.scriptClassId]; cls && sound === undefined; cls = library.scriptClasses[cls.superClassId]) sound = cls.defaults[field];
                if (typeof sound === "string" && sound.toLowerCase() !== "none") sounds.add(sound);
            }
        }
        for (const sound of sounds) library.sounds[sound] = await this.pullSoundPath(builder, sound, false, settings.loadAudio === false);
        await this.pullStepSounds(library, builder, settings);
        if (sectorName.toLowerCase() !== "lobby") await this.pullWaterVolumeEffects(library, settings);
    }

    protected async pullStepSounds(library: DecodeLibrary, builder: DecodeLibraryBuilder, settings: LoadSettings_T): Promise<void> {
        if (settings.loadAudio === false) return;

        const ids = new Set<number>();

        for (const actor of library.levelActors) {
            if (!actor) continue;

            let cls = library.scriptClasses[actor.scriptClassId];

            while (cls && cls.id !== "engine.PhysicsVolume") cls = library.scriptClasses[cls.superClassId];
            if (!cls) continue;

            const properties = actor.sharedScriptProperties ? { ...actor.sharedScriptProperties, ...actor.scriptProperties } : actor.scriptProperties;
            let enabled = properties.bL2StepVolume, id = properties.StepSoundID as number;

            for (let cls = library.scriptClasses[actor.scriptClassId]; cls && (enabled === undefined || id === undefined); cls = library.scriptClasses[cls.superClassId]) {
                if (enabled === undefined) enabled = cls.defaults.bL2StepVolume;
                if (id === undefined) id = cls.defaults.StepSoundID as number;
            }
            if (enabled && Number.isInteger(id) && id >= 1 && id <= 1000) ids.add(id);
        }
        if (!ids.size) return;

        const rows = await this.getMusicInfoRows();

        for (const row of rows) {
            if (!ids.has(row.id)) continue;

            const names = row.sounds as string[];

            if (names.length < 1 || names.length > 10) throw new Error(`Invalid step sound count '${row.id}/${names.length}'.`);
            library.stepSounds[row.id] = await Promise.all(names.map(name => {
                if (!name || name.toLowerCase() === "none" || !name.includes(".")) return null;

                return this.pullSoundPath(builder, name, false);
            }));
        }
    }

    protected async pullWaterVolumeEffects(library: DecodeLibrary, settings: LoadSettings_T): Promise<void> {
        const paths = new Set<string>();

        for (const volume of library.waterVolumes) {
            if (volume.waitHitEffect) paths.add(volume.waitHitEffect);
            if (volume.runHitEffect) paths.add(volume.runHitEffect);
        }

        if (paths.size === 0) return;

        const builder = this.createDecodeBuilder(library, settings);

        for (const path of paths) await this.pullEffectTemplate(library, builder, path, true);
    }

    protected async pullNpcSkins(builder: DecodeLibraryBuilder, textures: string[], materialNames: string[], textureIds: Map<string, string>): Promise<void> {
        for (let i = 0; i < textures.length; i++) {
            const path = textures[i];
            const key = path.toLowerCase();
            let material = textureIds.get(key);

            if (!material) {
                material = builder.pullMaterial(await this.fetchCharacterMaterial(path, builder));
                textureIds.set(key, material);
            }

            materialNames[i] = material;
        }
    }

    protected async buildNpcBundle(settings: LoadSettings_T, bundleName: string, npcId: number = null): Promise<DecodeLibrary> {
        const definitions = (npcId === null ? await this.decodeNpcDefinitions(settings) : [await this.resolveNpc(npcId, settings)]).filter(npc => {
            if (!npc.mesh.includes(".")) return false;

            const [packageName] = splitObjectPath(npc.mesh);

            return isNpcMeshPackage(packageName) && getNpcBundleName(packageName) === bundleName;
        });
        const library = new DecodeLibrary();
        const builder = this.createDecodeBuilder(library, settings);
        const manifest: NpcBundleManifest_T = { actors: {} };
        const meshIndices = new Map<string, number>();
        const materialIds = new Map<string, string>();
        const textureIds = new Map<string, string>();
        const classIds = new Map<string, string | null>();
        const pawnDefaults = new Map<string, { effectSpawnBoneIndex: number, damageEffect: string | null }>();
        const classes: UClass[] = [];

        library.name = bundleName;

        for (const npc of definitions) {
            const meshPath = npc.mesh.toLowerCase();

            if (meshIndices.has(meshPath)) continue;

            const mesh = await this.fetchSkeletalMesh(npc.mesh, builder);
            let info: ISkinnedMeshObjectDecodeInfo;

            try {
                info = builder.pullSkeletalMesh(mesh, true);
                library.scriptObjects[meshPath] = dumpObjectClass(mesh);
                mesh.exp.object = null; // the parsed source is far larger than its decode info
            } catch (e) {
                throw new Error(`NPC mesh '${npc.mesh}' failed to decode: ${(e as Error).message}`);
            }

            if (Object.keys(info.animations).length > 0) info.animationSet = `${bundleName}_${meshPath}`;
            meshIndices.set(meshPath, library.pawnActors.length);
            library.pawnActors.push(info);
        }

        for (const info of library.pawnActors) await this.pullAnimationNotifyAssets(builder, info.animationNotifies);

        for (const npc of definitions) {
            const classPath = npc.className.toLowerCase();

            if (classIds.has(classPath)) continue;

            let pkg: APackage, cls: UClass;

            try {
                [pkg, cls] = await this.fetchScriptClass(npc.className);
            } catch (e) {
                if (!(e as Error).message.endsWith("not found.")) throw e;

                classIds.set(classPath, null);
                continue;
            }

            classIds.set(classPath, cls.name);
            classes.push(cls);

            const pawn = pkg.newObject<UPawn>(cls);
            const effectSpawnBoneIndex = this.getPawnEffectSpawnBoneIndex(pawn, npc.className);
            const damageEffect = pawn.damageEffect;

            if (damageEffect === undefined) throw new Error(`Pawn '${npc.className}' has no DamageEffect default.`);

            pawnDefaults.set(classPath, { effectSpawnBoneIndex, damageEffect: damageEffect ? damageEffect.name : null });
        }

        builder.pullScriptClasses(classes);

        for (const npc of definitions) {
            const meshIndex = meshIndices.get(npc.mesh.toLowerCase());
            const meshInfo = library.pawnActors[meshIndex];
            const materialKey = `${meshInfo.materials}|${npc.textures.map(path => path.toLowerCase()).join("|")}`;
            let materials = meshInfo.materials;

            if (npc.textures.length > 0) {
                materials = materialIds.get(materialKey);

                if (!materials) {
                    // USkeletalMeshInstance::GetMaterial (retail 0x949851): absent nonzero skins retain mesh Materials[index].
                    const materialNames = (library.materials[meshInfo.materials] as IMaterialGroupDecodeInfo).materials.slice();

                    await this.pullNpcSkins(builder, npc.textures, materialNames, textureIds);

                    materials = `${bundleName}.materials.${materialKey}`;
                    materialIds.set(materialKey, materials);
                    library.materials[materials] = { name: materials, materialType: "group", materials: materialNames } as IMaterialGroupDecodeInfo;
                }
            }

            const defaults = pawnDefaults.get(npc.className.toLowerCase());

            manifest.actors[npc.id] = { meshIndex, materials, scriptClassId: classIds.get(npc.className.toLowerCase()), effectSpawnBoneIndex: defaults ? defaults.effectSpawnBoneIndex : null, damageEffect: defaults ? defaults.damageEffect : null };
        }

        (library as any).npcBundle = manifest;

        prepareLibraryForTransfer(library, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => library[key]));
        if (settings.rgbaTextures !== false) convertDDSMaterialsToRGBA(library);

        return library;
    }

    public async precacheNpcBundle(settings: LoadSettings_T, packageName: string): Promise<void> {
        this.setLoadSettings(settings);
        if (!isStorageFull()) await this.getNpcBundle(settings, packageName);
    }

    protected async getNpcBundle(settings: LoadSettings_T, packageName: string, npcId: number = null): Promise<CachedBundle_T> {
        const bundleName = getNpcBundleName(packageName);
        let bundle = this.cacheNpcBundles.get(bundleName);

        if (bundle) {
            if (npcId !== null && !(bundle.library as any).npcBundle.actors[npcId]) await this.extendNpcBundle(bundle, bundleName, npcId, settings);
            return bundle;
        }

        const seekable = await DecodeCache.openCachedLibrary(bundleName, settings);

        if (seekable) {
            bundle = { library: seekable.library as DecodeLibrary, seekable };
        } else {
            const library = await this.buildNpcBundle(settings, bundleName, npcId);

            await DecodeCache.storeCachedLibraryDurable(bundleName, settings, library);

            // the built bundle holds every mesh and texture of its packages, keep the file-backed copy instead
            const stored = await DecodeCache.openCachedLibrary(bundleName, settings);

            bundle = stored ? { library: stored.library as DecodeLibrary, seekable: stored } : { library };
        }

        if (npcId !== null && !(bundle.library as any).npcBundle.actors[npcId]) await this.extendNpcBundle(bundle, bundleName, npcId, settings);
        this.cacheNpcBundles.set(bundleName, bundle);

        return bundle;
    }

    protected async extendNpcBundle(bundle: CachedBundle_T, name: string, npcId: number, settings: LoadSettings_T): Promise<void> {
        const source = await this.buildNpcBundle(settings, name, npcId);
        const entry = (source as any).npcBundle.actors[npcId] as NpcBundleEntry_T;
        const mesh = source.pawnActors[entry.meshIndex];
        let meshIndex = bundle.library.pawnActors.findIndex(info => info.uuid === mesh.uuid);

        copyLibraryAssets(bundle.library, source);
        if (meshIndex < 0) {
            meshIndex = bundle.library.pawnActors.length;
            bundle.library.pawnActors.push(mesh);
        }
        (bundle.library as any).npcBundle.actors[npcId] = { ...entry, meshIndex };
    }

    protected async getDefaultMaterial(): Promise<UMaterial> {
        const [, cls] = await this.fetchScriptClass("Engine.Material");

        (cls as any).loadDefaults();
        const material = (cls as any).propertyDict.get("DefaultMaterial") as UMaterial;

        if (!material) throw new Error(`Engine.Material has no DefaultMaterial.`);

        return material;
    }

    protected async decodeNpc(settings: LoadSettings_T, npcId: number, includeAnimations: boolean, equipment: INpcEquipment | null): Promise<DecodeLibrary> {
        const library = await this.getStoredAssets(
            "npc_runtime",
            JSON.stringify([npcId, equipment]),
            settings,
            () => this.decodeNpcAssets(settings, npcId, equipment),
            source => Object.assign(
                new DecodeLibrary(),
                source,
                { pawnActors: source.pawnActors.map(info => Object.assign({}, info, { animations: includeAnimations ? info.animations : {}, animationSequences: includeAnimations ? info.animationSequences : {}, animationNotifies: includeAnimations ? info.animationNotifies : {} })) }
            )
        );
        const groups = Object.entries(library.materials).filter(([, material]) => material.materialType === "group" && (material as IMaterialGroupDecodeInfo).materials.includes(null));

        if (!groups.length) return library;

        // D3DDrv::SetMaterial 0x1001e827 uses UMaterial's default object field+0x38 for null.
        const defaults = await this.getStoredAssets("npc_runtime", "default-material", settings, async () => {
            const library = new DecodeLibrary();
            const builder = this.createDecodeBuilder(library, settings);
            library.scriptMaterials.defaultMaterial = builder.pullMaterial(await this.getDefaultMaterial());
            prepareLibraryForTransfer(library, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => library[key]));
            if (settings.rgbaTextures !== false) convertDDSMaterialsToRGBA(library);
            return library;
        });
        const material = defaults.scriptMaterials.defaultMaterial;

        if (!material || !defaults.materials[material]) throw new Error(`Stored default material has not been decoded.`);

        library.materials = Object.assign({}, library.materials, defaults.materials);
        for (const [id, info] of groups)
            library.materials[id] = Object.assign({}, info, { materials: (info as IMaterialGroupDecodeInfo).materials.map(id => id === null ? material : id) });

        return library;
    }

    protected async decodeNpcAssets(settings: LoadSettings_T, npcId: number, equipment: INpcEquipment | null): Promise<DecodeLibrary> {
        const includeAnimations = true;
        const npc = await this.resolveNpc(npcId, settings);

        if (!npc.mesh) return this.decodeMeshlessNpc(settings, npc);

        const [packageName] = splitObjectPath(npc.mesh);
        const cached = await this.getNpcBundle(settings, packageName, npcId);
        const bundle = cached.library;
        const manifest = (bundle as any).npcBundle as NpcBundleManifest_T;
        const entry = manifest.actors[npcId];

        if (!entry) throw new Error(`NPC '${npcId}' is not in '${bundle.name}'.`);
        if (!entry.scriptClassId) throw new Error(`NPC '${npcId}' references missing script class '${npc.className}'.`);

        const sourceInfo = bundle.pawnActors[entry.meshIndex];
        const info = Object.assign({}, sourceInfo, {
            uuid: `${sourceInfo.uuid}.${npcId}`,
            name: npc.name,
            materials: entry.materials,
            scriptClassId: entry.scriptClassId,
            animations: includeAnimations ? sourceInfo.animations : {},
            animationSequences: includeAnimations ? sourceInfo.animationSequences : {},
            animationNotifies: includeAnimations ? sourceInfo.animationNotifies : {}
        });
        const library = new DecodeLibrary();
        const builder = this.createDecodeBuilder(library, settings);

        library.name = `${npc.id}_${npc.name}`;
        library.geometries[info.geometry] = bundle.geometries[info.geometry];
        const meshPath = npc.mesh.toLowerCase(), meshObject = bundle.scriptObjects[meshPath];

        if (!meshObject) throw new Error(`NPC bundle '${bundle.name}' has no script object '${npc.mesh}'.`);

        library.scriptObjects[meshPath] = meshObject;
        copyCharacterMaterial(library, bundle, info.materials);
        await copyAnimationSounds(library, bundle, sourceInfo.animationNotifies, cached.seekable);
        copyScriptClass(library, bundle, entry.scriptClassId);
        const [, controller] = await this.fetchScriptClass("Engine.Controller");
        builder.pullScriptClasses([controller]);
        // the bundle carries the pawn defaults so a spawn never has to load LineageMonster.u and the mesh packages it imports
        library.effectSpawnBoneIndex = entry.effectSpawnBoneIndex;
        library.damageEffect = entry.damageEffect;
        await this.pullPawnCombatEffects(library, settings);
        await this.pullAnimationNotifyEffects(builder, sourceInfo.animationNotifies);
        await this.pullScriptAssets(library, builder, entry.scriptClassId, {});
        await this.pullScriptEffectTemplates(library, builder);
        await this.pullScriptActorTemplates(library, builder);
        library.npcSkillAttacks.push(...npc.skillAttacks.map(attack => Object.assign({}, attack, { sounds: attack.sounds.slice() })));
        await this.pullNpcEquipment(library, builder, equipment);
        await this.pullPawnSounds(library, builder, npc.sounds);

        if (npc.enterEvent?.effect && npc.enterEvent.effect.toLowerCase() !== "none")
            await this.pullEffectTemplate(library, builder, npc.enterEvent.effect);

        if (npc.enterEvent?.sound && npc.enterEvent.sound.toLowerCase() !== "none")
            library.sounds[npc.enterEvent.sound] = await this.pullSoundPath(builder, npc.enterEvent.sound);

        library.pawnActors.push(info);

        if (cached.seekable) await hydrateLibraryAssets(cached.seekable, library);

        prepareLibraryForTransfer(library, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => library[key]));

        if ((settings as any).rgbaTextures !== false) convertDDSMaterialsToRGBA(library);

        return library;
    }

    protected async decodeMeshlessNpc(settings: LoadSettings_T, npc: INpcDefinition): Promise<DecodeLibrary> {
        const [, cls] = await this.fetchScriptClass(npc.className);
        const library = new DecodeLibrary();
        const builder = this.createDecodeBuilder(library, settings);
        const emitterClass = dumpObjectScriptProperties(cls).EmitterClass; // teleport_npc_sm PostBeginPlay spawns DynamicLoadObject(EmitterClass)

        library.name = `${npc.id}_${npc.name}`;
        library.npcScriptClassId = cls.name;
        builder.pullScriptClasses([cls]);
        await this.pullPawnEffects(library, builder, npc.className);
        await this.pullScriptEffectTemplates(library, builder);
        await this.pullPawnSounds(library, builder, npc.sounds);

        if (typeof emitterClass === "string") await this.pullEffectTemplate(library, builder, emitterClass);

        if (npc.enterEvent?.effect && npc.enterEvent.effect.toLowerCase() !== "none")
            await this.pullEffectTemplate(library, builder, npc.enterEvent.effect);

        if (npc.enterEvent?.sound && npc.enterEvent.sound.toLowerCase() !== "none")
            library.sounds[npc.enterEvent.sound] = await this.pullSoundPath(builder, npc.enterEvent.sound);

        prepareLibraryForTransfer(library, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => library[key]));

        if ((settings as any).rgbaTextures !== false) convertDDSMaterialsToRGBA(library);

        return library;
    }

    public async decodeSkeletalMesh(settings: LoadSettings_T, packageName: string, meshName: string, scriptClassPath: string = null, texturePaths: string[] = [], npcId: number = null, includeAnimations: boolean = true, equipment: INpcEquipment | null = null): Promise<DecodeLibrary> {
        this.setLoadSettings(settings);
        if (npcId !== null) return this.decodeNpc(settings, npcId, includeAnimations, equipment);

        if (!packageName && scriptClassPath) {
            const [, cls] = await this.fetchScriptClass(scriptClassPath);
            const meshPath = dumpObjectScriptProperties(cls).Mesh;

            if (typeof meshPath !== "string" || meshPath.toLowerCase() === "none") throw new Error(`Pawn '${scriptClassPath}' has no skeletal mesh default.`);
            [packageName, meshName] = splitObjectPath(meshPath);
        }

        const library = new DecodeLibrary();
        const builder = this.createDecodeBuilder(library, settings);
        const mesh = await this.fetchSkeletalMesh(`${packageName}.${meshName}`, builder);
        const meshInfo = builder.pullSkeletalMesh(mesh, true);

        await this.pullAnimationNotifyAssets(builder, meshInfo.animationNotifies);
        await this.pullAnimationNotifyEffects(builder, meshInfo.animationNotifies);

        library.name = mesh.objectName;
        library.pawnActors.push(meshInfo);

        if (texturePaths.length > 0) {
            const material = library.materials[meshInfo.materials] as IMaterialGroupDecodeInfo;

            if (!material || material.materialType !== "group") throw new Error(`Skeletal mesh '${packageName}.${meshName}' has no material group.`);

            const skins = await Promise.all(texturePaths.map(async path => builder.pullMaterial(await this.fetchCharacterMaterial(path, builder))));

            skins.forEach((skin, i) => material.materials[i] = skin);
        }

        if (scriptClassPath) {
            const [, cls] = await this.fetchScriptClass(scriptClassPath);

            meshInfo.scriptClassId = cls.name;
            builder.pullScriptClasses([cls]);
            await this.pullPawnEffects(library, builder, scriptClassPath);
            await this.pullScriptEffectTemplates(library, builder);
            await this.pullScriptActorTemplates(library, builder);
        }

        prepareLibraryForTransfer(library, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => library[key]));

        if ((settings as any).rgbaTextures !== false) convertDDSMaterialsToRGBA(library);

        return library;
    }

    public async decodeItem(settings: LoadSettings_T, id: number): Promise<DecodeLibrary> {
        this.setLoadSettings(settings);
        const tables = await Promise.all([this.decodeEtcItemGrp(), this.decodeWeaponGrp(), this.decodeArmorGrp()]);
        const row = tables.flat().find(row => row.id === id);

        if (!row) throw new Error(`Missing item '${id}'.`);

        const library = new DecodeLibrary();
        const builder = this.createDecodeBuilder(library, settings);
        const meshes = [row.drop_mesh1 ?? row.drop_mesh_1, row.drop_mesh2 ?? row.drop_mesh_2, row.drop_mesh3 ?? row.drop_mesh_3];
        const skins = [row.drop_tex1 ?? row.drop_texture_1, row.drop_tex2 ?? row.drop_texture_2, row.drop_tex3 ?? row.drop_texture_3];

        library.name = `Item_${id}`;
        library.pickup = {
            items: [],
            dropSound: row.drop_sound ?? row.item_sound,
            dropType: row.drop_type,
            dropAnimType: row.drop_anim_type,
            collisionRadius: Math.fround(row.drop_radius | 0),
            collisionHeight: Math.max(minPickupCollisionHeight, Math.fround(row.drop_height | 0))
        };

        let collisionRadius = Math.fround(row.drop_radius | 0), collisionHeight = Math.fround(row.drop_height | 0);

        // UGameEngine::OnSpawnItem 0x74c895..0x74c8c6: skins following the last mesh belong to that mesh.
        for (let i = 0; i < meshes.length; i++) {
            const path = meshes[i];

            if (!path || path.toLowerCase() === "none") continue;

            const object = await this.fetchSkeletalMesh(path, builder, false);

            if (!object) continue; // OnSpawnItem C4 0x1047c45d

            const mesh = builder.pullSkeletalMesh(object, false), itemSkins: string[] = [];
            const paths = skins.filter((skin, j) => skin && skin.toLowerCase() !== "none" && (i === j || !meshes[i + 1] || meshes[i + 1].toLowerCase() === "none"));

            if (row.drop_type !== 0) {
                collisionRadius = 5;
                if (mesh.sk_unkArr11.length) {
                    collisionHeight = 0;
                    for (const value of mesh.sk_unkArr11) collisionHeight = Math.fround(collisionHeight + value);
                }
            }
            if (row.drop_type === 1 || row.drop_type === 2) collisionHeight = Math.fround(collisionHeight * 0.25);
            else if (row.drop_type === 3 || row.drop_type === 4) collisionHeight = Math.fround(collisionHeight * 0.5);
            collisionHeight = Math.max(minPickupCollisionHeight, collisionHeight);

            for (const skin of paths) {
                const material = await this.fetchCharacterMaterial(skin, builder, false);

                if (!material) continue; // OnSpawnItem C4 0x1047c92d
                library.scriptMaterials[skin.toLowerCase()] = builder.pullMaterial(material);
                itemSkins.push(skin);
            }

            library.scriptMeshes[path.toLowerCase()] = mesh;
            library.pickup.items.push({ mesh: path, skins: itemSkins, meshIndex: i, collisionRadius, collisionHeight });
        }

        prepareLibraryForTransfer(library, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => library[key]));

        if ((settings as any).rgbaTextures !== false) convertDDSMaterialsToRGBA(library);

        return library;
    }

    protected prepareTransfer(library: DecodeLibrary, independent: boolean = false): { transfer: DecodeLibrary, fresh: [Set<string>, string][] } {
        const transfer = Object.assign(Object.create(Object.getPrototypeOf(library)), library);
        const sharedScript: Record<string, string[]> = {};
        const fresh: [Set<string>, string][] = [];

        for (const key of SCRIPT_KEYS) {
            const sent = this.sentScriptIds[key], kept: Record<string, any> = {};

            sharedScript[key] = [];

            for (const [id, value] of Object.entries(library[key])) {
                const cacheKey = getSharedScriptKey(key, id, value);
                if (!independent && sent.has(cacheKey)) sharedScript[key].push(cacheKey);
                else {
                    kept[id] = value;
                    fresh.push([sent, cacheKey]);
                }
            }

            transfer[key] = kept;
        }

        transfer.sharedScript = sharedScript;
        transfer.materials = Object.assign({}, library.materials);
        transfer.sharedTextures = [];

        for (const [id, material] of Object.entries(library.materials)) {
            const textures = material.materialType === "texture" ? [material as ITextureDecodeInfo] : material.materialType === "sprite" ? (material as IAnimatedSpriteDecodeInfo).sprites : [];

            if (!textures.length) continue;

            const copies = textures.map(texture => Object.assign({}, texture));

            transfer.materials[id] = material.materialType === "texture" ? copies[0] : Object.assign({}, material, { sprites: copies });

            copies.forEach((texture, index) => {
                const key = (texture as any).sharedTextureKey || `${texture.name ? texture.name.toLowerCase() : `${id}:${index}`}:${texture.textureType}:${texture.buffer.byteLength}`;

                if (!this.confirmedTextureIds.has(key)) texture.buffer = this.getTextureBuffer(key, texture.buffer);

                transfer.sharedTextures.push([id, index, key]);

                if (this.confirmedTextureIds.has(key) || !independent && this.sentTextureIds.has(key)) texture.buffer = null;
                else fresh.push([this.sentTextureIds, key]);
            });
        }

        transfer.sharedSounds = {};
        transfer.soundBlobCache = new Map();

        for (const [name, sound] of library.soundBlobCache) {
            if (!sound.assetName) throw new Error(`Sound '${name}' has no asset name.`);

            const id = sound.assetName.toLowerCase();

            transfer.sharedSounds[name] = id;

            if (independent || !this.sentSoundIds.has(id)) {
                transfer.soundBlobCache.set(name, sound);
                fresh.push([this.sentSoundIds, id]);
            }
        }

        return { transfer, fresh };
    }

    protected serializeTransfer(library: DecodeLibrary, independent: boolean = false): ArrayBuffer {
        const { transfer, fresh } = this.prepareTransfer(library, independent);
        const buffer = serializeLibrary(transfer).buffer as ArrayBuffer;

        for (const [sent, id] of fresh) sent.add(id);

        return buffer;
    }

    public forgetSharedSounds(keys: readonly string[]): void {
        const forgotten = new Set(keys);

        for (const key of keys) this.sentSoundIds.delete(key);
        for (const [key, cached] of this.cacheSoundPaths)
            if (forgotten.has(cached.sound.assetName.toLowerCase())) this.cacheSoundPaths.delete(key);
        for (const [key, library] of this.cacheSkillSounds)
            for (const sound of library.soundBlobCache.values())
                if (forgotten.has(sound.assetName.toLowerCase())) this.cacheSkillSounds.delete(key);
    }

    public forgetSharedTextures(keys: readonly string[]): void {
        for (const key of keys) {
            this.sentTextureIds.delete(key);
            this.confirmedTextureIds.delete(key);
            this.cacheTextureBuffers.delete(key);
        }
    }

    public confirmSharedTextures(keys: readonly string[]): void {
        for (const key of keys) {
            this.confirmedTextureIds.add(key);
            this.cacheTextureBuffers.delete(key);
        }
    }

    public confirmSharedScript(keys: ConfirmSharedScriptMessage_T["keys"]): void {
        for (const key of SCRIPT_KEYS)
            for (const id of keys[key]) this.sentScriptIds[key].add(id);
    }

    protected getTextureBuffer(key: string, buffer: ArrayBuffer): ArrayBuffer {
        if (this.confirmedTextureIds.has(key)) return buffer;

        const cached = this.cacheTextureBuffers.get(key);

        if (cached === buffer) return cached;

        if (cached) {
            const a = new Uint8Array(cached), b = new Uint8Array(buffer);

            if (a.length !== b.length) throw new Error(`Texture '${key}' changed its byte length.`);
            for (let i = 0; i < a.length; i++)
                if (a[i] !== b[i]) throw new Error(`Texture '${key}' changed its pixels.`);

            return cached;
        }

        this.cacheTextureBuffers.set(key, buffer);
        return buffer;
    }

    public async decodeItemBinary(settings: LoadSettings_T, id: number): Promise<ArrayBuffer> {
        this.setLoadSettings(settings);
        return this.serializeTransfer(await this.decodeItem(settings, id));
    }

    public async decodeVehicle(settings: LoadSettings_T): Promise<DecodeLibrary> {
        this.setLoadSettings(settings);
        const [, cls] = await this.fetchScriptClass("LineageVehicle.PassengerShip");
        const library = new DecodeLibrary(), builder = this.createDecodeBuilder(library, settings);

        library.name = "PassengerShip";
        builder.pullScriptClasses([cls]);
        await this.pullScriptAssets(library, builder, cls.name, {});

        for (const name of ["StaticMesh", "StaticVehicleMast"]) {
            let path: string;

            for (let current = library.scriptClasses[cls.name]; current; current = library.scriptClasses[current.superClassId]) {
                if (!(name in current.defaults)) continue;

                path = current.defaults[name] as string;
                break;
            }

            if (!path) throw new Error(`Vehicle '${cls.name}' has no '${name}'.`);

            const [packageName, objectName] = splitObjectPath(path);
            const pkg = await this.usingDecodePackage(this.assetLoader.getPackage(packageName, "StaticMesh"));
            const entry = pkg.exports.find(entry => pkg.getPackageName(entry.idClass)?.toLowerCase() === "staticmesh"
                && (objectName.includes(".") ? pkg.getObjectPath(entry).toLowerCase() === path.toLowerCase() : entry.objectName.toLowerCase() === objectName.toLowerCase()));

            if (!entry) throw new Error(`Vehicle mesh '${path}' does not exist.`);

            await builder.preparePackageCache(pkg);
            const mesh = builder.pullStaticMesh(pkg.fetchObject<UStaticMesh>(pkg.exports.indexOf(entry) + 1));

            library.leafActors.push([{ ...mesh, name }]);
        }

        prepareLibraryForTransfer(library, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => library[key]));

        if ((settings as any).rgbaTextures !== false) convertDDSMaterialsToRGBA(library);

        return library;
    }

    public async decodeVehicleBinary(settings: LoadSettings_T): Promise<ArrayBuffer> {
        this.setLoadSettings(settings);
        return this.serializeTransfer(await this.decodeVehicle(settings));
    }

    public decodeEffectTemplates(settings: LoadSettings_T, classPaths: string[], soundPaths: string[] = [], scriptClassPaths: string[] = [], requiredSounds: boolean = true, staticMeshPaths: string[] = []): Promise<DecodeLibrary> {
        const key = JSON.stringify(staticMeshPaths.length ? [classPaths, soundPaths, scriptClassPaths, requiredSounds, staticMeshPaths] : requiredSounds ? [classPaths, soundPaths, scriptClassPaths] : [classPaths, soundPaths, scriptClassPaths, false]);

        return this.getStoredAssets("effect_templates", key, settings, () => this.decodeEffectTemplateAssets(settings, classPaths, soundPaths, scriptClassPaths, requiredSounds, staticMeshPaths));
    }

    protected async decodeEffectTemplateAssets(settings: LoadSettings_T, classPaths: string[], soundPaths: string[], scriptClassPaths: string[], requiredSounds: boolean, staticMeshPaths: string[]): Promise<DecodeLibrary> {
        const library = new DecodeLibrary();
        const builder = this.createDecodeBuilder(library, settings);

        library.name = "EffectTemplates";

        for (const path of classPaths) await this.pullEffectTemplate(library, builder, path, scriptClassPaths.includes(path));
        if (classPaths.some(path => path.toLowerCase() === "lineageeffect.e_u091_aura")) await this.pullHeroMesh(library, builder);
        for (const path of soundPaths) library.sounds[path] = await this.pullSoundPath(builder, path, requiredSounds);
        for (const path of staticMeshPaths) {
            const [packageName, objectName] = splitObjectPath(path);
            const pkg = await this.usingDecodePackage(this.assetLoader.getPackage(packageName, "StaticMesh"));
            const entry = pkg.exports.find(entry => pkg.getPackageName(entry.idClass)?.toLowerCase() === "staticmesh"
                && (objectName.includes(".") ? pkg.getObjectPath(entry).toLowerCase() === path.toLowerCase() : entry.objectName.toLowerCase() === objectName.toLowerCase()));

            if (!entry) throw new Error(`Static mesh '${path}' does not exist.`);

            await builder.preparePackageCache(pkg);
            const mesh = builder.pullStaticMesh(pkg.fetchObject<UStaticMesh>(pkg.exports.indexOf(entry) + 1));
            library.leafActors.push([{ ...mesh, name: path }]);
        }
        for (const path of scriptClassPaths) {
            if (classPaths.includes(path)) continue;
            const [, cls] = await this.fetchScriptClass(path);

            builder.pullScriptClasses([cls]);
            await this.pullScriptAssets(library, builder, cls.name, {});
        }

        prepareLibraryForTransfer(library, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => library[key]));

        if ((settings as any).rgbaTextures !== false) convertDDSMaterialsToRGBA(library);

        return library;
    }

    protected async decodeSkillTables(): Promise<SkillTables_T> {
        if (!this.cacheSkillTables) this.cacheSkillTables = this.loadSkillTables();

        return this.cacheSkillTables;
    }

    public async decodeMatineeScenes(levelName: string): Promise<MatineeScene_T[]> {
        const pkg = await this.usingDecodePackage(this.assetLoader.getPackage(levelName, "Level"));
        const scenes: MatineeScene_T[] = [];

        for (const { index } of pkg.exportGroups.SceneManager || []) {
            const manager = pkg.fetchObject<USceneManager>(index + 1).loadSelf();
            const actions: MatineeAction_T[] = [];

            for (const ref of manager.actions || []) {
                if (!ref) continue;

                const action = ref.loadSelf(), point = action.intPoint.loadSelf();
                const { location, rotation } = point, start = action.startControlPoint, end = action.endControlPoint;
                const pathStyle = action.constructor.friendlyName === "ActionMoveCamera" ? (action as UActionMoveCamera).pathStyle : EPathStyle_T.PATHSTYLE_Linear;

                if (pathStyle !== EPathStyle_T.PATHSTYLE_Linear && pathStyle !== EPathStyle_T.PATHSTYLE_Bezier)
                    throw new Error(`Unsupported Matinee path style ${pathStyle}.`);

                actions.push({
                    action: action.constructor.friendlyName,
                    duration: action.duration,
                    pathStyle: pathStyle === EPathStyle_T.PATHSTYLE_Linear ? "linear" : "bezier",
                    startControlPoint: [start.x, start.y, start.z],
                    endControlPoint: [end.x, end.y, end.z],
                    constantPathVelocity: action.isConstantPathVelocity,
                    pathVelocity: action.pathVelocity,
                    location: [location.x, location.y, location.z],
                    rotation: [rotation.pitch, rotation.yaw, rotation.roll]
                });
            }

            scenes.push({ tag: manager.tag, actions });
        }

        return scenes;
    }

    public async decodeUITextures(settings: LoadSettings_T, paths: string[], useIntrinsicAlpha: IntrinsicAlpha_T = true): Promise<UITexture_T[]> {
        this.setLoadSettings(settings);
        const library = new DecodeLibrary();
        const textureSettings = { ...settings, rgbaTextures: false } as LoadSettings_T;
        const packageCache = new PackageCache(textureSettings);
        const builder = this.createDecodeBuilder(library, textureSettings, packageCache);
        const prepared = new Set<APackage>();
        const texturesToDecode: { pkg: APackage, path: string, ref: number }[] = [];
        const textures: UITexture_T[] = [];

        library.loadMipmaps = false;

        const packages = new Map<string, boolean>();
        const requests = paths.filter(path => !path.startsWith("?") || /^[^.]+(\.[^.]+){1,2}$/.test(path.slice(1))).map(request => { // NCButton's implicit '%s_over' is optional. A page may name anything.
            const isOptional = request.startsWith("?");
            const path = isOptional ? request.slice(1) : request;
            const parts = path.split(".");

            if (parts.length < 2 || parts.length > 3) throw new Error(`UI texture path '${path}' is not Package[.Group].Name.`);

            const name = parts[0].toLowerCase();
            packages.set(name, !isOptional || packages.get(name) === true);

            return { path, parts, name, isOptional };
        });
        const absentPackages = new Set<string>();

        await Promise.all([...packages].map(async ([name, required]) => {
            if (!required && !this.assetLoader.hasPackage(name, "Texture")) {
                absentPackages.add(name);
                return;
            }

            await this.usingDecodePackage(this.assetLoader.getPackage(name, "Texture"));
        }));

        for (const { path, parts, name, isOptional } of requests) {
            if (absentPackages.has(name)) continue;

            const pkg = this.assetLoader.getPackage(parts[0], "Texture");
            const objectName = parts[parts.length - 1];
            const ref = pkg.findObjectRef("Texture", objectName, parts.length === 3 ? parts[1] : "None") || pkg.findObjectRef("Texture", objectName); // ULinkerLoad::Create finds the name in any group

            if (ref === 0) {
                if (isOptional) continue;

                throw new Error(`UI texture '${path}' does not exist.`);
            }

            if (!prepared.has(pkg)) {
                await builder.preparePackageCache(pkg);
                prepared.add(pkg);
            }
            texturesToDecode.push({ pkg, path, ref });
        }

        await packageCache.withReaders(() => {
            for (const { pkg, path, ref } of texturesToDecode) {
                const uuid = builder.pullMaterial(pkg.fetchObject(ref) as UTexture);
                const info = library.materials[uuid] as ITextureDecodeInfo | IAnimatedSpriteDecodeInfo;

                if (info.materialType === "sprite") {
                    const frames = (info as IAnimatedSpriteDecodeInfo).sprites.map(sprite => decodeTextureRGBA(sprite as ITextureDecodeInfo, useIntrinsicAlpha));

                    textures.push({ path, width: frames[0].width, height: frames[0].height, frames: frames.map(frame => frame.buffer), frameTime: (info as IAnimatedSpriteDecodeInfo).framerate });
                } else if (info.materialType === "texture") {
                    const frame = decodeTextureRGBA(info as ITextureDecodeInfo, useIntrinsicAlpha);

                    textures.push({ path, width: frame.width, height: frame.height, frames: [frame.buffer], frameTime: 0 });
                } else throw new Error(`UI texture '${path}' decoded to unsupported material '${(info as IBaseMaterialDecodeInfo).materialType}'.`);
            }
        });

        return textures;
    }

    protected async decodeZoneNameMasks(): Promise<GameStrings_T["zoneNameMasks"]> {
        const pkg = await this.usingDecodePackage(this.assetLoader.getPackage("L2ZoneName", "Texture"));
        const library = new DecodeLibrary();
        const builder = this.createDecodeBuilder(library, this.assetLoader.packageCacheSettings);
        await builder.preparePackageCache(pkg);
        const masks: GameStrings_T["zoneNameMasks"] = {};

        for (const entry of pkg.exportGroups.Texture) {
            const name = entry.export.objectName;

            if (!/^\d+_\d+$/.test(name)) continue;

            const texture = builder.getTextureSource(pkg.fetchObject<UTexture>(entry.index + 1));
            if (texture.format !== ETextureFormat.TEXF_P8 || !texture.data || texture.data.byteLength !== texture.width * texture.height)
                throw new Error(`Zone name mask '${name}' is not an indexed texture.`);
            masks[name] = { width: texture.width, height: texture.height, pixels: texture.data.slice() };
        }

        return masks;
    }

    public async decodeGameStrings(settings: LoadSettings_T = {}): Promise<GameStrings_T> {
        this.setLoadSettings(settings);
        const cacheSettings = { cache: settings.cache };
        const cached = await DecodeCache.loadCachedLibrary("game_strings", cacheSettings);

        if (cached && cached.staticObjectNames) return cached;

        const strings = await this.buildGameStrings();

        await DecodeCache.storeCachedLibraryDurable("game_strings", cacheSettings, strings);
        return strings;
    }

    protected async decodeGameStringConfig(): Promise<Pick<GameStrings_T, "petitionCategories" | "trueFonts" | "bitmapFonts">> {
        const trueFontInfo = new UConfigTTFontInfo("assets/system/ttfontinfo.ini");

        await trueFontInfo.decode();
        await trueFontInfo.load();

        const localization = new UConfigLocalization("assets/system/localization.ini");

        await localization.decode();
        await localization.load();

        return {
            petitionCategories: decodePetitionCategories(localization),
            trueFonts: trueFontInfo.fonts,
            bitmapFonts: {
                small: { texture: getLanguageValue(localization, "Font"), glyph: getLanguageValue(localization, "Glyph") },
                large: { texture: getLanguageValue(localization, "Font2"), glyph: getLanguageValue(localization, "Glyph2") }
            }
        };
    }

    protected async decodeZoneNames(): Promise<GameStrings_T["zoneNames"]> {
        const zones = await new UDataFile(SchemasC4.SCHEMA_ZONENAME_E_DAT, "assets/system/zonename-e.dat").asReadable().decode();

        return zones.datarows.map(row => ({ id: row.nbr, color: row.zone_color_id, sectorX: row.x_world_grid, sectorY: row.y_world_grid, top: row.top_z, bottom: row.bottom_z, name: row.zone_name }));
    }

    protected async decodeGameStringRows(schema: readonly ISchemaValue[], name: string): Promise<Record<string, any>[]> {
        const file = await new UDataFile(schema, `assets/system/${name}.dat`).asReadable().decode();

        return file.datarows;
    }

    protected createItemInfo(addName = "", description = "", popup = -1): ItemInfo_T {
        return {
            templateClass: null,
            addName, description, popup,
            isRecipe: false,
            isArrowOrLure: false,
            crystallizable: false,
            canShowEnchant: true,
            equipSound: "",
            meshTextures: [],
            equipmentIcons: [],
            weight: 0,
            crystalType: CrystalGrade_T.None,
            consumeType: ItemConsumeType_T.Normal,
            etcType: ItemEtcType_T.NotEtc,
            weaponType: 0,
            handness: WeaponType.WT_HAND,
            pAtk: 0,
            mAtk: 0,
            speed: 0,
            soulshots: 0,
            spiritshots: 0,
            mpConsume: 0,
            shieldPDef: 0,
            shieldRate: 0,
            avoidModify: 0,
            armorType: ItemArmorType_T.None,
            bodyPart: 0,
            pDef: 0,
            mDef: 0,
            mpBonus: 0
        };
    }

    protected getEquipmentItemInfo(items: Record<number, ItemInfo_T>, id: number): ItemInfo_T {
        const info = items[id];

        if (!info) throw new Error(`Equipment '${id}' has no item name row.`);

        return info;
    }

    protected getQuestData(quests: UDataFile["datarows"]): Pick<GameStrings_T, "quests"> {
        return {
            quests: quests.map(row => ({
                tag: row.tag,
                id: row.quest_id,
                progressId: row.quest_prog | 0,
                title: row.main_name,
                progressTitle: row.prog_name,
                description: row.description.replace(/\\n/g, "\n"),
                itemIds: row.tab1,
                itemCounts: row.tab2,
                minLevel: row.min_level | 0,
                maxLevel: row.max_level | 0,
                classification: row.classification | 0,
                entityName: row.entity_name,
                questX: row.quest_x,
                questY: row.quest_y,
                questZ: row.quest_z,
                isHuntingTarget: row.is_hunting_target !== 0,
                showsProgressComplete: row.shows_progress_complete !== 0,
                showsItemsComplete: row.shows_items_complete !== 0,
                startNpcId: row.start_npc_id,
                entityX: row.entity_x,
                entityY: row.entity_y,
                entityZ: row.entity_z,
                raceRestriction: row.race_restricion,
                shortDescription: row.short_description,
                searchZoneId: row.search_zoneid
            }))
        };
    }

    protected async buildGameStrings(): Promise<GameStrings_T> {
        const config = await this.decodeGameStringConfig();

        const [messages, sysStrings, servers, actions, logon, classes, tables, items, weapons, armor, etcItems, symbols, commands, npcNames, obscene, quests, residences, recipes, hennas, zoneNames, zoneNameMasks, npcGroups, staticObjectNames, credits] = await Promise.all([
            (new UDataFile(SchemasC4.SCHEMA_SYSTEMMSG_E_DAT, "assets/system/systemmsg-e.dat").asReadable()).decode(),
            (new UDataFile(SchemasC4.SCHEMA_SYSSTRING_E_DAT, "assets/system/sysstring-e.dat").asReadable()).decode(),
            this.decodeGameStringRows(SchemasC4.SCHEMA_SERVERNAME_E_DAT, "servername-e"),
            (new UDataFile(SchemasC4.SCHEMA_ACTIONNAME_E_DAT, "assets/system/actionname-e.dat").asReadable()).decode(),
            (new UDataFile(SchemasC4.SCHEMA_LOGONGRP_DAT, "assets/system/logongrp.dat", SchemasC4.LOGONGRP_RECORD_COUNT).asReadable()).decode(),
            (new UDataFile(SchemasC4.SCHEMA_CLASSINFO_E_DAT, "assets/system/classinfo-e.dat").asReadable()).decode(),
            this.decodeSkillTables(),
            this.decodeItemNames(),
            this.decodeWeaponGrp(),
            this.decodeArmorGrp(),
            this.decodeEtcItemGrp(),
            (new UDataFile(SchemasC4.SCHEMA_SYMBOLNAME_E_DAT, "assets/system/symbolname-e.dat").asReadable()).decode(),
            (new UDataFile(SchemasC4.SCHEMA_COMMANDNAME_E_DAT, "assets/system/commandname-e.dat").asReadable()).decode(),
            (new UDataFile(SchemasC4.SCHEMA_NPCNAME_E_DAT, "assets/system/npcname-e.dat").asReadable()).decode(),
            (new UDataFile(SchemasC4.SCHEMA_OBSCENE_E_DAT, "assets/system/obscene-e.dat").asReadable()).decode(),
            (new UDataFile(SchemasC4.SCHEMA_QUESTNAME_E_DAT, "assets/system/questname-e.dat").asReadable()).decode(),
            (new UDataFile(SchemasC4.SCHEMA_CASTLENAME_E_DAT, "assets/system/castlename-e.dat").asReadable()).decode(),
            this.decodeGameStringRows(SchemasC4.SCHEMA_RECIPE_C_DAT, "recipe-c"),
            this.decodeGameStringRows(SchemasC4.SCHEMA_HENNAGRP_E_DAT, "hennagrp-e"),
            this.decodeZoneNames(),
            this.decodeZoneNameMasks(),
            (new UDataFile(SchemasC4.SCHEMA_NPCGRP_DAT, "assets/system/Npcgrp.dat").asReadable()).decode(),
            this.decodeGameStringRows(SchemasC4.SCHEMA_STATICOBJECT_E_DAT, "staticobject-e"),
            this.decodeGameStringRows(SchemasC4.SCHEMA_CREDITGRP_E_DAT, "creditgrp-e")
        ]);
        const itemInfos: Record<number, ItemInfo_T> = {};

        for (const row of items)
            itemInfos[row.id] = this.createItemInfo(row.add_name, row.description.replace(/\\n/g, "\n"), row.popup); // NWindow 0x1006b130 turns the literal "\n" into line breaks.

        for (const row of weapons) Object.assign(this.getEquipmentItemInfo(itemInfos, row.id), {
            templateClass: "weapon",
            equipmentIcons: row.icon.slice(1),
            crystallizable: row.crystallizable !== 0,
            equipSound: row.equip_sound,
            weight: row.weight,
            crystalType: row.crystal_type,
            weaponType: row.weapon_type,
            handness: row.handness,
            pAtk: row.patt,
            mAtk: row.matt,
            speed: row.speed,
            soulshots: row.SS_count,
            spiritshots: row.SPS_count,
            mpConsume: row.mp_consume,
            shieldPDef: row.shield_pdef,
            shieldRate: row.shield_rate,
            avoidModify: row.avoid_mod
        });
        for (const row of armor) Object.assign(this.getEquipmentItemInfo(itemInfos, row.id), {
            templateClass: "armor",
            equipmentIcons: [row.icon_2, row.icon_3, row.icon_4, row.icon_5],
            crystallizable: row.crystallizable !== 0,
            equipSound: row.equip_sound,
            weight: row.weight,
            crystalType: row.crystal_type,
            armorType: row.armor_type,
            bodyPart: row.body_part,
            pDef: row.physical_defence,
            mDef: row.magical_defence,
            mpBonus: row.mp_bonus
        });
        for (const row of etcItems) Object.assign(this.getEquipmentItemInfo(itemInfos, row.id), {
            templateClass: "etc",
            crystallizable: row.crystallizable !== 0,
            equipSound: row.equip_sound,
            meshTextures: row.mesh_tex_pair[1],
            weight: row.weight,
            crystalType: row.grade,
            consumeType: row.stackable,
            etcType: row.family,
            canShowEnchant: row.family !== ItemEtcType_T.PetCollar && row.family !== ItemEtcType_T.Lotto && row.family !== ItemEtcType_T.RaceTicket,
            isRecipe: row.family === ItemEtcType_T.Recipe,
            isArrowOrLure: row.family === ItemEtcType_T.Arrow || row.family === ItemEtcType_T.Lure
        });

        const skillNames: Record<number, string> = {};
        const skillIcons: Record<number, string> = {};
        const skillInfos: Record<string, SkillInfo_T> = {};
        const skillRecords: Record<string, NpcSkillAttack_T> = {};
        const skillTexts = new Map(tables.names.map(row => [`${row.id}:${row.level}`, row]));

        for (const row of tables.skills) {
            const text = skillTexts.get(`${row.skill_id}:${row.skill_level}`);

            if (text && [0, 1, 3].includes(row.oper_type)) skillRecords[`${row.skill_id}:${row.skill_level}`] = this.getSkillRecord(tables, row.skill_id, row.skill_level);

            if (text)
                skillInfos[`${row.skill_id}:${row.skill_level}`] = {
                    name: text.name,
                    description: text.description.replace(/\\n/g, "\n"),
                    icon: row.icon_name,
                    type: row.is_magic ? 313 : row.oper_type === 2 ? 312 : 311,
                    hpConsume: row.hp_consume,
                    mpConsume: row.mp_consume,
                    range: row.cast_range,
                    isToggle: row.oper_type === 3,
                    isDebuff: row.extra_eff !== 0,
                    isEnchanted: row.is_ench !== 0,
                    enchantName: text.desc_add1,
                    enchantDescription: text.desc_add2.replace(/\\n/g, "\n"),
                    enchantSkillLevel: row.ench_skill_id
                };
        }

        for (const row of tables.names)
            if (!(row.id in skillNames)) skillNames[row.id] = row.name;

        for (const row of tables.skills)
            if (!(row.skill_id in skillIcons)) skillIcons[row.skill_id] = row.icon_name;

        const socialSounds: GameStrings_T["socialSounds"] = {};

        for (const row of tables.sounds) {
            if ((row.skill_id !== 20002 && row.skill_id !== 20004) || row.skill_level !== 1) continue;

            const sounds: GameStrings_T["socialSounds"][number] = socialSounds[row.skill_id] = [];

            for (let i = 1; i <= 3; i++) {
                const sound = row[`spelleffect_sound_${i}`];

                if (sound && sound.toLowerCase() !== "none") sounds.push({ sound, volume: row[`spelleffect_sound_vol_${i}`], radius: row[`spelleffect_sound_rad_${i}`] });
            }
        }

        return {
            ...config,
            credits: credits.map(row => ({ id: row.id, html: row.html, image: row.image, time: row.time, align: row.align })),
            zoneNames,
            zoneNameMasks,
            socialSounds,
            systemMessages: Object.fromEntries(messages.datarows.map((row: any) => [row.id, row.message])),
            systemMessageGroups: Object.fromEntries(messages.datarows.map((row: any) => [row.id, row.group])),
            systemMessageColors: Object.fromEntries(messages.datarows.map((row: any) => [row.id, ((row.alpha & 0xff) << 24 | row.rgb[2] << 16 | row.rgb[1] << 8 | row.rgb[0]) >>> 0])), // NWindow 0x1005c274 uses the record's rgb + alpha bytes verbatim as an 0xAARRGGBB dword.
            systemMessageSounds: Object.fromEntries(messages.datarows.filter((row: any) => row.sound && row.sound !== "None").map((row: any) => [row.id, row.sound])),
            systemMessageVoices: Object.fromEntries(messages.datarows.filter((row: any) => row.voice && row.voice !== "None").map((row: any) => [row.id, row.voice])),
            sysStrings: Object.fromEntries(sysStrings.datarows.map((row: any) => [row.id, row.name])),
            serverNames: Object.fromEntries(servers.map((row: any) => [row.server_id + 1, row.server_name])), // servername-e.dat ids are 0-based; login server ids start at 1 (server 1 = Bartz in the L2.4_20 capture).
            skillIcons,
            skillInfos,
            skillRecords,
            skillCastStyles: Object.fromEntries(tables.skills.map(row => [`${row.skill_id}:${row.skill_level}`, row.cast_style])),
            npcPassiveSkills: Object.fromEntries(npcGroups.datarows.map((row: any) => [row.tag, row.dtab])),
            npcHpShowable: Object.fromEntries(npcGroups.datarows.map((row: any) => [row.tag, row.hpshowable !== 0])),
            npcNames: Object.fromEntries(npcNames.datarows.map((row: any) => [row.id, row.name])),
            staticObjectNames: Object.fromEntries(staticObjectNames.map((row: any) => [row.id, row.name])),
            npcTitles: Object.fromEntries(npcNames.datarows.filter((row: any) => row.description).map((row: any) => [row.id, row.description])),
            npcTitleColors: Object.fromEntries(npcNames.datarows.map((row: any) => [row.id, (row.reserved << 24 | row.blue << 16 | row.green << 8 | row.red) >>> 0])), // Engine.dll 0x718eae: npcname colour is a verbatim four-byte dword.
            obsceneWords: [], // obscene.datarows.map((row: any) => row.text), // don't care tbh
            characterNameFilter: obscene.datarows.map(row => row.text).filter(Boolean),
            residences: Object.fromEntries(residences.datarows.slice().reverse().filter((row: any) => row.tag).map((row: any) => [row.id, row.castle_name])),
            residenceLocations: Object.fromEntries(residences.datarows.slice().reverse().filter((row: any) => row.tag).map((row: any) => [row.id, row.location])),
            residenceDescriptions: Object.fromEntries(residences.datarows.slice().reverse().filter((row: any) => row.tag).map((row: any) => [row.id, row.desc])),
            recipes: recipes.map((row: any) => ({ id: row.id_mk, itemId: row.id_recipe, level: row.level, productId: row.id_item, count: row.count, mpCost: row.mp_cost, successRate: row.success_rate, materials: row.materials })),
            hennas: Object.fromEntries(hennas.map((row: any) => [row.id, { dyeItemId: row.dye_id, name: row.name, icon: row.icon, addName: row.symbol_add_name, description: row.symbol_add_desc.replace(/\\n/g, "\n") }])),
            ...this.getQuestData(quests.datarows),
            actions: Object.fromEntries(actions.datarows.filter((row: any) => row.tag).map((row: any) => [row.id, { name: row.name.replace(/\\n/g, "\n"), icon: row.icon, type: row.type, category: row.category, allowedNpcIds: row.c, command: row.cmd, macroCommand: row.desc, requiresMount: row.c[0] === -1 }])),
            logonSpots: logon.datarows.map((row: any) => [row.x, row.y, row.z, row.yaw]),
            classNames: Object.fromEntries(classes.datarows.map((row: any) => [row.id, row.name])),
            skillNames,
            skillCommands: Object.fromEntries(tables.names.filter(row => row.id >= 1 && row.id <= 1999).map(row => [row.name.toLowerCase(), row.id])),
            commands: Object.fromEntries(commands.datarows.map((row: any) => [row.id, row.name])),
            itemNames: Object.fromEntries(items.map(row => [row.id, row.name])),
            itemIcons: Object.fromEntries([...weapons, ...etcItems].map(row => [row.id, row.icon[0]]).concat(armor.map(row => [row.id, row.icon]))),
            itemInfos,
            symbols: Object.fromEntries(symbols.datarows.map((row: any) => [row.filename, row.alias])) // FL2GameData::GetSymbolTexture matches the backtick token against the first column.
        };
    }

    public async listPlayerSkills(includeAssetVariants: boolean = false): Promise<PlayerSkillInfo_T[]> {
        const tables = await this.decodeSkillTables();
        const rows = new Map<string, Record<string, any>>();

        for (const row of tables.skills) {
            const id = row.skill_id as number;
            if (id < 1 || id >= (includeAssetVariants ? 3000 : 2000) || row.oper_type !== 0 && row.oper_type !== 1) continue;

            let key = String(id);

            if (includeAssetVariants) {
                const name = tables.names.find(entry => entry.id === id && entry.level === row.skill_level);
                const sound = tables.sounds.find(entry => entry.skill_id === id && entry.skill_level === row.skill_level) || tables.sounds.find(entry => entry.skill_id === id && entry.skill_level === 1);

                if (!name) throw new Error(`Player skill '${id}:${row.skill_level}' has no skillname-e row.`);

                key = JSON.stringify([id, name.name, row.desc || "None", sound ? Object.fromEntries(Object.entries(sound).filter(([key]) => key !== "skill_id" && key !== "skill_level")) : null]);
            }

            const current = rows.get(key);
            if (!current || current.skill_level > row.skill_level) rows.set(key, row);
        }

        return [...rows.values()].sort((a, b) => a.skill_id - b.skill_id || a.skill_level - b.skill_level).map(row => {
            const id = row.skill_id as number;
            const level = row.skill_level as number;
            const name = tables.nameRows.get(`${id}:${level}`);

            if (!name) throw new Error(`Player skill '${id}:${level}' has no skillname-e row.`);

            return {
                id,
                level,
                name: name.name as string,
                animationCategory: row.ani_char as string,
                hitTime: row.hit_time as number,
                castRange: row.cast_range as number,
                previewTarget: mobSkillTable.get(id)?.target ? "self" : undefined
            };
        });
    }

    protected async loadSkillTables(): Promise<SkillTables_T> {
        const [skills, names, sounds, animations] = await Promise.all([
            (new UDataFile(SchemasC4.SCHEMA_SKILLGRP_DAT, "assets/system/skillgrp.dat").asReadable()).decode(),
            (new UDataFile(SchemasC4.SCHEMA_SKILLNAME_E_DAT, "assets/system/skillname-e.dat").asReadable()).decode(),
            (new UDataFile(SchemasC4.SCHEMA_SKILLSOUNDGRP_DAT, "assets/system/skillsoundgrp.dat").asReadable()).decode(),
            (new UDataFile(SchemasC4.SCHEMA_MOBSKILLANIMGRP_DAT, "assets/system/mobskillanimgrp.dat").asReadable()).decode()
        ]);

        const skillRows = new Map<string, Record<string, any>[]>();

        for (const row of skills.datarows) {
            const key = `${row.skill_id}:${row.skill_level}`;

            if (!skillRows.has(key)) skillRows.set(key, []);
            skillRows.get(key).push(row);
        }

        const animationNames = new Map<number, string>();

        for (const row of animations.datarows)
            if (row.seq_name && row.seq_name.toLowerCase() !== "none" && !animationNames.has(row.skill_id)) animationNames.set(row.skill_id, row.seq_name);

        return {
            skills: skills.datarows,
            names: names.datarows,
            sounds: sounds.datarows,
            animations: animations.datarows,
            animationNames,
            skillRows,
            nameRows: new Map(names.datarows.map(row => [`${row.id}:${row.level}`, row])),
            soundRows: new Map(sounds.datarows.map(row => [`${row.skill_id}:${row.skill_level}`, row]))
        };
    }

    protected getSkillRecord(tables: SkillTables_T, id: number, level: number): NpcSkillAttack_T {
        if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(level) || level <= 0) throw new Error(`Invalid skill ID/level '${id}:${level}'.`);

        const rows = tables.skillRows.get(`${id}:${level}`) || [];

        if (rows.length !== 1) throw new Error(`Skill '${id}:${level}' has ${rows.length} exact skillgrp rows.`);

        const row = rows[0];
        const visualEffect = String(row.desc || "None");

        validatePlayerSkillSource(id, level, row.oper_type);

        const name = tables.nameRows.get(`${id}:${level}`);

        if (!name) throw new Error(`Player skill '${id}:${level}' has no skillname-e row.`);

        const sounds = tables.soundRows.get(`${id}:${level}`) || tables.soundRows.get(`${id}:1`);
        // Server supplies cast duration; the offline preview uses skillgrp.hit_time.
        const serverSkill = mobSkillTable.get(id);
        const attack: NpcSkillAttack_T = {
            id,
            level,
            name: name.name,
            animation: tables.animationNames.get(id) || "",
            animationCategory: row.ani_char,
            castStyle: row.cast_style,
            isMagic: row.is_magic !== 0,
            castRange: row.cast_range,
            hitTime: row.hit_time,
            isMultiShot: [8, 9, 10].includes(row.cast_style),
            flyingTime: 0,
            visualEffect,
            visual: null,
            passive: serverSkill?.passive === true,
            previewTarget: serverSkill?.target ? "self" : undefined,
            sounds: []
        };

        if (sounds) {
            const phases: [string, NpcSkillEffectPhase_T][] = [["spelleffect", "casting"], ["shoteffect", "shot"], ["expeffect", "explosion"]];

            for (const [prefix, phase] of phases) {
                for (let i = 1; i <= 3; i++) {
                    const sound = sounds[`${prefix}_sound_${i}`] as string;

                    if (sound && sound.toLowerCase() !== "none") attack.sounds.push({ phase, sound, volume: sounds[`${prefix}_sound_vol_${i}`] as number, radius: sounds[`${prefix}_sound_rad_${i}`] as number });
                }

                if (phase === "casting" || phase === "shot") // Engine.dll PlaySkillSound 0x797f3c: after the phase sounds, the _cast (casting) or _magic (shot) voice of the pawn's CharClassID.
                    SKILL_VOICE_GROUPS.forEach(([charClassId, group]) => {
                        const sound = sounds[`${group}_${phase === "casting" ? "cast" : "magic"}`] as string;

                        if (sound && sound.toLowerCase() !== "none") attack.sounds.push({ phase, sound, volume: sounds.cast_volume as number, radius: sounds.cast_rad as number, charClassId });
                    });
            }
        }

        return attack;
    }

    protected async pullSkillSound(library: DecodeLibrary, settings: LoadSettings_T, path: string): Promise<void> {
        const key = path.toLowerCase();
        const source = this.cacheSkillSounds.get(key) || await this.getStoredAssets("skill_visuals", `sound:${key}`, settings, async () => { // the class voices repeat in most skills
            const source = new DecodeLibrary();
            const name = await this.pullSoundPath(this.createDecodeBuilder(source, settings), path, false);

            if (name) source.sounds[path] = name;

            return source;
        });

        this.cacheSkillSounds.set(key, source);
        copyLibraryAssets(library, source);
    }

    public async decodeSkill(settings: LoadSettings_T, id: number, level: number, record: NpcSkillAttack_T = null): Promise<DecodeLibrary> {
        this.setLoadSettings(settings);
        const attack = record || this.getSkillRecord(await this.decodeSkillTables(), id, level);
        const visualEffect = attack.visualEffect;

        const library = new DecodeLibrary();
        const key = visualEffect.toLowerCase() === "none" ? JSON.stringify([id, attack.name, attack.castStyle === 0]) : visualEffect.toLowerCase();
        const visualKey = getSkillVisualCacheKey(key, id, attack.castStyle);
        const assets = await this.getStoredAssets("skill_visuals", visualKey, settings, () => this.decodeSkillAssets(settings, { ...attack, sounds: [] }));
        const prepared = assets.npcSkillAttacks[0];

        library.name = `Skill_${id}_${level}`;
        copyLibraryAssets(library, assets);

        const dependencies = await this.getStoredAssets("skill_visuals", `sound-dependencies:${key}`, settings, async () => {
            const tables = await this.decodeSkillTables();
            const source = new DecodeLibrary();
            const sounds = new Map<string, NpcSkillAttack_T["sounds"][number]>();

            for (const npc of await this.decodeNpcDefinitions(settings))
                for (const skill of npc.skillAttacks) {
                    const matches = visualEffect.toLowerCase() === "none" ? skill.id === id && skill.name === attack.name : skill.visualEffect.toLowerCase() === visualEffect.toLowerCase();

                    if (matches)
                        for (const sound of skill.sounds)
                            if (prepared.visual.actions !== null || prepared.visual.soundPhases.includes(sound.phase)) sounds.set(sound.sound, sound);
                }

            for (const row of tables.skills) {
                if (![0, 1, 3].includes(row.oper_type) || !tables.nameRows.has(`${row.skill_id}:${row.skill_level}`)) continue;
                if (visualEffect.toLowerCase() === "none" ? row.skill_id !== id || tables.nameRows.get(`${row.skill_id}:${row.skill_level}`).name !== attack.name : String(row.desc).toLowerCase() !== visualEffect.toLowerCase())
                    continue;

                for (const sound of this.getSkillRecord(tables, row.skill_id, row.skill_level).sounds)
                    if (prepared.visual.actions !== null || prepared.visual.soundPhases.includes(sound.phase)) sounds.set(sound.sound, sound);
            }

            source.npcSkillAttacks.push({ ...attack, sounds: [...sounds.values()] });
            return source;
        });
        const soundPaths = new Set(dependencies.npcSkillAttacks[0].sounds.map(sound => sound.sound));

        for (const path of soundPaths) await this.pullSkillSound(library, settings, path);

        const sounds = attack.sounds.filter(sound => !!library.sounds[sound.sound]);

        library.npcSkillAttacks.push(Object.assign({}, attack, { visual: prepared.visual, flyingTime: prepared.flyingTime, sounds }));

        return library;
    }

    protected async decodeSkillAssets(settings: LoadSettings_T, attack: NpcSkillAttack_T): Promise<DecodeLibrary> {
        const library = new DecodeLibrary();

        await this.pullSkillVisuals(library, this.createDecodeBuilder(library, settings), [attack]);
        prepareLibraryForTransfer(library, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => library[key]));
        if (settings.rgbaTextures !== false) convertDDSMaterialsToRGBA(library);

        for (const [id, material] of Object.entries(library.materials)) {
            const textures = material.materialType === "texture" ? [material as ITextureDecodeInfo] : material.materialType === "sprite" ? (material as IAnimatedSpriteDecodeInfo).sprites : [];

            textures.forEach((texture, index) => texture.buffer = this.getTextureBuffer(`${texture.name ? texture.name.toLowerCase() : `${id}:${index}`}:${texture.textureType}:${texture.buffer.byteLength}`, texture.buffer));
        }

        return library;
    }

    protected async getStoredAssets(name: string, key: string, settings: LoadSettings_T, decode: () => Promise<DecodeLibrary>, select: (library: DecodeLibrary) => DecodeLibrary = null): Promise<DecodeLibrary> {
        let bundle = this.cacheStoredAssets.get(name);

        if (!bundle) {
            bundle = { entries: {}, seekable: null, settings, writesLeft: 0, replace: new Set() };
            this.cacheStoredAssets.set(name, bundle);
        }

        let library = bundle.entries[key];

        if (!library) {
            const stored = await DecodeCache.readCachedLibrary(name, settings, async file => {
                const catalog = bundle.seekable = await openAssetCatalog(file, bundle.seekable);
                const ref = catalog?.library.entries[key];
                if (!ref) return null;

                const entry = catalog.entries[ref.index];
                let cached: SeekableLibrary_T;
                try {
                    cached = await openLibraryFile(file.slice(entry.offset, entry.offset + entry.length));
                } catch (error) {
                    console.warn(`[decode-cache] failed to read '${key}' from '${name}', re-decoding:`, error);
                    bundle.replace.add(key);
                    return null;
                }

                if (select) cached.library = select(cached.library);

                if (name === "npc_runtime") return this.hydrateSectorTransfer(cached);

                if (name === "skill_visuals" && key.startsWith("sound:"))
                    for (const sound of cached.library.soundBlobCache.values())
                        if (sound.data.isLibraryChunk) sound.data = await getLibraryChunkBlob(cached, sound.data, sound.mimeType);

                return hydrateLibraryAssets(cached);
            });

            if (stored) return stored;

            library = Object.assign({}, await decode());
            bundle.entries[key] = library;
            bundle.writesLeft = 2; // Retry eviction once, without reserializing on every maintenance tick if storage stays unavailable.
        }

        if (select) library = select(library);

        return library;
    }

    public async flushStoredAssets(): Promise<void> {
        for (const [name, bundle] of this.cacheStoredAssets) {
            if (!bundle.writesLeft || !isCacheEnabled(bundle.settings) || isStorageFull()) continue;
            bundle.writesLeft--;

            const entries: Record<string, Blob> = {};

            for (const [key, library] of Object.entries(bundle.entries))
                entries[key] = serializeLibraryBlob(library);

            await DecodeCache.storeCachedLibraryDurable(name, bundle.settings, { entries, replace: bundle.replace });

            const seekable = await DecodeCache.openCachedLibrary(name, bundle.settings);

            if (seekable && Object.keys(entries).every(key => key in seekable.library.entries)) {
                bundle.entries = {};
                bundle.seekable = seekable;
                bundle.replace.clear();
                bundle.writesLeft = 0;
            }
        }

        this.cacheNpcBundles.clear();
        this.cachePawnCombatEffects.clear();
        if (isFirefox) this.cacheCharacterBundles.clear();
    }

    protected async decodeCharacterFromSource(settings: LoadSettings_T, charIndex: number, meshPaths: string[], texturePaths: string[], includeAnimations: boolean, equipment: ICharacterEquipment, hairVariant: number): Promise<DecodeLibrary> {
        const rows = await this.decodeCharGrp();
        const row = getCharacterRow(rows, charIndex);
        const library = new DecodeLibrary();
        const builder = this.createDecodeBuilder(library, settings);

        library.name = splitObjectPath(row.face_mesh[0])[1].replace(/_m\d+_f$/, "");

        for (let i = 0, len = meshPaths.length; i < len; i++) {
            const mesh = await this.fetchSkeletalMesh(meshPaths[i], builder);
            const texture = await this.fetchCharacterMaterial(texturePaths[i], builder);
            const decodeAnimations = i === 0 && includeAnimations || /_l_ad\d+$/i.test(meshPaths[i]);
            const meshInfo = builder.pullSkeletalMesh(mesh, decodeAnimations, false, i === 0);
            const textureUuid = builder.pullMaterial(texture);
            const material = library.materials[meshInfo.materials] as IMaterialGroupDecodeInfo;

            if (!material || material.materialType !== "group")
                throw new Error(`Skeletal mesh '${meshPaths[i]}' has no material group.`);

            material.materials = [textureUuid];
            meshInfo.animations = decodeAnimations ? meshInfo.animations : {};
            meshInfo.animationSequences = decodeAnimations ? meshInfo.animationSequences : {};
            meshInfo.animationNotifies = i === 0 ? meshInfo.animationNotifies : {};

            if (i === 0)
                meshInfo.skinMaterials = await this.pullCharacterSkinMaterials(builder, meshInfo.skinNotifies, texturePaths[i], textureUuid);
            else meshInfo.skinNotifies = {};

            if (i === 0) meshInfo.animationSet = characterBundleCacheName(charIndex, library.name);

            library.pawnActors.push(meshInfo);
        }

        await this.applyCharacterHairConfig(library.pawnActors, meshPaths);
        await this.pullCharacterEquipment(library, builder, row, equipment, hairVariant);

        if (library.pawnActors.length > 0) {
            await this.pullAnimationNotifyAssets(builder, library.pawnActors[0].animationNotifies);
            await this.pullAnimationNotifyEffects(builder, library.pawnActors[0].animationNotifies);
        }

        prepareLibraryForTransfer(library, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => library[key]));

        if ((settings as any).rgbaTextures !== false) convertDDSMaterialsToRGBA(library);

        return library;
    }

    public async decodeCharacter(settings: LoadSettings_T, charIndex: number = 1, faceVariant: number = 0, hairVariant: number = 0, hairColour: number = 0, armor: ICharacterArmorSelection = { chest: 0, legs: 0, gloves: 0, boots: 0 }, includeAnimations: boolean = true, equipment: ICharacterEquipment = null, includeSoundsAndEffects = true): Promise<DecodeLibrary> {
        this.setLoadSettings(settings);
        await this.sweepCache(settings);

        const rows = await this.decodeCharGrp();
        const row = getCharacterRow(rows, charIndex);
        const [meshPaths, texturePaths] = await this.characterPartPaths(charIndex, faceVariant, hairVariant, hairColour, armor, equipment);
        const cacheName = characterBundleCacheName(charIndex, splitObjectPath(row.face_mesh[0])[1].replace(/_m\d+_f$/, ""));

        for (let attempt = 0; ; attempt++) {
            let cached = this.cacheCharacterBundles.get(charIndex);

            if (!cached) {
                const seekable = await DecodeCache.openCachedLibrary(cacheName, settings);

                if (seekable) cached = { library: seekable.library as DecodeLibrary, seekable };
            }

            if (!cached && !includeSoundsAndEffects) return this.decodeCharacterFromSource(settings, charIndex, meshPaths, texturePaths, includeAnimations, equipment, hairVariant);

            if (!cached || findMissingCharacterPart(cached.library, meshPaths, texturePaths)) {
                const library = await this.buildCharacterBundle(settings, charIndex);
                const missing = findMissingCharacterPart(library, meshPaths, texturePaths);

                if (missing) throw new Error(`Character ${missing} missing from rebuilt '${cacheName}'.`);

                await DecodeCache.storeCachedLibraryDurable(cacheName, settings, library, null, bundle => !!findMissingCharacterPart(bundle, meshPaths, texturePaths));
                const seekable = await DecodeCache.openCachedLibrary(cacheName, settings);

                cached = seekable && !findMissingCharacterPart(seekable.library, meshPaths, texturePaths) ? { library: seekable.library as DecodeLibrary, seekable } : { library };
            }

            this.cacheCharacterBundles.set(charIndex, cached);

            try {
                return await this.readCharacterBundle(cached, cacheName, settings, charIndex, row, meshPaths, texturePaths, armor, equipment, hairVariant, includeAnimations, includeSoundsAndEffects);
            } catch (error) {
                if (!cached.seekable || !isStorageError(error)) throw error;
                if (this.cacheCharacterBundles.get(charIndex) === cached) this.cacheCharacterBundles.delete(charIndex);
                if (attempt) throw error;
            }
        }
    }

    protected async readCharacterBundle(cached: CachedBundle_T, cacheName: string, settings: LoadSettings_T, charIndex: number, row: Record<string, any>, meshPaths: string[], texturePaths: string[], armor: ICharacterArmorSelection, equipment: ICharacterEquipment, hairVariant: number, includeAnimations: boolean, includeSoundsAndEffects: boolean): Promise<DecodeLibrary> {
        const bundle = cached.library;
        const manifest = (bundle as any).characterBundle as CharacterBundle_T;

        const library = new DecodeLibrary();
        const actors = new Map(bundle.pawnActors.map(info => [info.uuid, info]));

        library.name = manifest.name;

        await copyAnimationSounds(library, bundle, manifest.animationNotifies, cached.seekable);

        for (let i = 0, len = meshPaths.length; i < len; i++) {
            const actor = actors.get(manifest.meshes[meshPaths[i]]);
            const textureUuid = manifest.materials[texturePaths[i]];

            if (!actor) throw new Error(`Character mesh '${meshPaths[i]}' not found in '${cacheName}'.`);
            if (!textureUuid) throw new Error(`Character material '${texturePaths[i]}' not found in '${cacheName}'.`);

            const info = Object.assign({}, actor);
            const material = bundle.materials[info.materials] as IMaterialGroupDecodeInfo;

            if (!material || material.materialType !== "group")
                throw new Error(`Character mesh '${meshPaths[i]}' has no material group in '${cacheName}'.`);

            library.geometries[info.geometry] = bundle.geometries[info.geometry];
            library.materials[info.materials] = Object.assign({}, material, { materials: [textureUuid] });
            copyCharacterMaterial(library, bundle, textureUuid);

            const isAttached = /_l_ad\d+$/i.test(meshPaths[i]);

            info.animations = i === 0 && includeAnimations ? manifest.animations : isAttached ? actor.animations : {};
            info.animationSequences = i === 0 && includeAnimations ? manifest.animationSequences : isAttached ? actor.animationSequences : {};
            info.animationNotifies = i === 0 ? manifest.animationNotifies : {};

            if (i === 0) {
                info.animationSet = manifest.animationSet;
                info.skinNotifies = manifest.skinNotifies;
                info.skinMaterials = {};

                for (const index of getSkinNotifyIndices(manifest.skinNotifies)) {
                    const path = getSkinMaterialPath(texturePaths[i], index);
                    const uuid = manifest.materials[path];

                    if (!uuid) throw new Error(`Character skin material '${path}' not found in '${cacheName}'.`);

                    info.skinMaterials[index] = uuid;
                    copyCharacterMaterial(library, bundle, uuid);
                }
            } else info.skinNotifies = {};

            library.pawnActors.push(info);
        }

        await this.applyCharacterHairConfig(library.pawnActors, meshPaths);
        if (includeSoundsAndEffects) await this.pullCharacterSoundsAndEffects(library, settings, row, armor, equipment);
        await this.pullCharacterEquipment(library, this.createDecodeBuilder(library, settings), row, equipment, hairVariant);
        const notifyEffects = await this.getStoredAssets("character_effects", `notifies:${charIndex}`, settings, async () => {
            const effects = new DecodeLibrary();

            await this.pullAnimationNotifyEffects(this.createDecodeBuilder(effects, settings), manifest.animationNotifies);
            prepareLibraryForTransfer(effects, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => effects[key]));
            if (settings.rgbaTextures !== false) convertDDSMaterialsToRGBA(effects);

            return effects;
        });

        copyLibraryAssets(library, notifyEffects);

        if (cached.seekable) await hydrateLibraryAssets(cached.seekable, library);

        return library;
    }

    protected async pullCharacterSoundsAndEffects(library: DecodeLibrary, settings: LoadSettings_T, row: Record<string, any>, armor: ICharacterArmorSelection, equipment: ICharacterEquipment) {
        const name = splitObjectPath(row.face_mesh[0])[1].replace(/_m\d+_f$/, "");
        await this.pullCharacterPawnEffects(library, settings, `LineageWarrior.${name}`);
        await this.pullCharacterSounds(library, this.createDecodeBuilder(library, settings), row, armor.chest, equipment?.leftHand || 0, armor.boots);
    }

    public async decodeCharacterSoundsAndEffects(settings: LoadSettings_T, charIndex: number, armor: ICharacterArmorSelection, equipment: ICharacterEquipment): Promise<DecodeLibrary> {
        this.setLoadSettings(settings);
        const library = new DecodeLibrary();
        await this.pullCharacterSoundsAndEffects(library, settings, getCharacterRow(await this.decodeCharGrp(), charIndex), armor, equipment);
        return library;
    }

    public async decodeCharacterSoundsAndEffectsBinary(settings: LoadSettings_T, charIndex: number, armor: ICharacterArmorSelection, equipment: ICharacterEquipment): Promise<ArrayBuffer> {
        return this.serializeTransfer(await this.decodeCharacterSoundsAndEffects(settings, charIndex, armor, equipment));
    }

    protected getCharacterPawnEffects(settings: LoadSettings_T, classPath: string): Promise<DecodeLibrary> {
        const key = classPath.toLowerCase();

        if (!this.cacheCharacterPawnEffects.has(key))
            this.cacheCharacterPawnEffects.set(key, this.getStoredAssets("character_effects", key, settings, () => this.decodeCharacterPawnEffects(settings, classPath)));

        return this.cacheCharacterPawnEffects.get(key);
    }

    protected async decodeCharacterPawnEffects(settings: LoadSettings_T, classPath: string): Promise<DecodeLibrary> {
        const library = new DecodeLibrary();

        await this.pullPawnEffects(library, this.createDecodeBuilder(library, settings), classPath);
        prepareLibraryForTransfer(library, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => library[key]));
        if (settings.rgbaTextures !== false) convertDDSMaterialsToRGBA(library);

        return library;
    }

    protected async pullCharacterPawnEffects(library: DecodeLibrary, settings: LoadSettings_T, classPath: string): Promise<void> {
        const effects = await this.getCharacterPawnEffects(settings, classPath);

        copyLibraryAssets(library, effects);

        library.effectSpawnBoneIndex = effects.effectSpawnBoneIndex;
        library.damageEffect = effects.damageEffect;
    }

    protected getPawnEffectSpawnBoneIndex(pawn: UPawn, classPath: string): number | null {
        const index = pawn.effectSpawnBoneIndex;

        if (!Number.isInteger(index)) throw new Error(`Pawn '${classPath}' has no effect target bone index.`);

        return index;
    }

    protected async pullPawnEffects(library: DecodeLibrary, builder: DecodeLibraryBuilder, classPath: string): Promise<void> {
        const [pkg, cls] = await this.fetchScriptClass(classPath);
        const [, controller] = await this.fetchScriptClass("Engine.Controller");
        builder.pullScriptClasses([controller]);
        const pawn = pkg.newObject<UPawn>(cls);
        const index = this.getPawnEffectSpawnBoneIndex(pawn, classPath);
        const damageEffect = pawn.damageEffect;

        if (damageEffect === undefined) throw new Error(`Pawn '${classPath}' has no DamageEffect default.`);

        library.effectSpawnBoneIndex = index;
        library.damageEffect = damageEffect ? damageEffect.name : null;
        await this.pullPawnCombatEffects(library, builder.getSettings());
    }

    protected async pullPawnCombatEffects(library: DecodeLibrary, settings: LoadSettings_T): Promise<void> {
        if (library.damageEffect) copyLibraryAssets(library, await this.getPawnCombatEffects(settings, library.damageEffect));
        copyLibraryAssets(library, await this.getPawnCombatEffects(settings));
    }

    protected async getPawnCombatEffects(settings: LoadSettings_T, damageEffect: string = null): Promise<DecodeLibrary> {
        const name = damageEffect ? `pawn_damage_${encodeURIComponent(damageEffect)}` : "pawn_attack_impacts";
        const key = `${getAssetSourceId()}:${name}:${getCacheVersion(settings)}:${hashSettings(settings)}`;
        let effects = this.cachePawnCombatEffects.get(key);

        if (!effects) {
            effects = isCacheEnabled(settings) ? requestWebLock(`build:${key}`, async () => {
                const cached = await DecodeCache.loadCachedLibrary(name, settings);
                if (cached) return cached;

                const library = await this.decodePawnCombatEffects(settings, damageEffect);
                await DecodeCache.storeCachedLibraryDurable(name, settings, library);
                return library;
            }) : this.decodePawnCombatEffects(settings, damageEffect);
            this.cachePawnCombatEffects.set(key, effects);
        }

        try {
            return await effects;
        } catch (error) {
            if (this.cachePawnCombatEffects.get(key) === effects) this.cachePawnCombatEffects.delete(key);
            throw error;
        }
    }

    protected async decodePawnCombatEffects(settings: LoadSettings_T, damageEffect: string): Promise<DecodeLibrary> {
        const library = new DecodeLibrary();
        const builder = this.createDecodeBuilder(library, settings);

        if (damageEffect) await this.pullEffectTemplate(library, builder, damageEffect, true);
        else await this.pullAttackImpactEffects(library, builder);
        prepareLibraryForTransfer(library, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => library[key]));
        if (settings.rgbaTextures !== false) convertDDSMaterialsToRGBA(library);
        return library;
    }

    protected async pullAttackImpactEffects(library: DecodeLibrary, builder: DecodeLibraryBuilder): Promise<void> { // SkillEffectPlacement.addAttackImpact spawns these from the attacker's own library
        for (const effect of attackImpactEffects)
            await this.pullEffectTemplate(library, builder, effect, true);
    }

    protected async applyCharacterHairConfig(infos: ISkinnedMeshObjectDecodeInfo[], meshPaths: string[]): Promise<void> {
        if (!infos.some(info => dynamicHairTypes.has(info.boneSimulationType))) return;

        const bodyPath = meshPaths.find(path => /_u$/i.test(splitObjectPath(path)[1]));

        if (!bodyPath) throw new Error(`Character assembly has dynamic hair but no upper-body mesh.`);

        if (!this.cacheHairConfig) {
            const config = await new UConfigHair("assets/system/Hair.int").decode();

            this.cacheHairConfig = config.load();
        }

        const bodyName = splitObjectPath(bodyPath)[1];

        for (let i = 0, len = infos.length; i < len; i++) {
            const info = infos[i];

            if (!dynamicHairTypes.has(info.boneSimulationType)) continue;

            const hairName = splitObjectPath(meshPaths[i])[1];

            info.dynamicHair = { type: info.boneSimulationType, config: this.cacheHairConfig.getDecodeInfo(hairName, bodyName) };
        }
    }

    protected async hasCharacterPart(mesh: string, texture: string): Promise<boolean> {
        const [meshPackage, meshName] = splitObjectPath(mesh);
        const [texturePackage, textureName] = splitObjectPath(texture);

        if (!this.assetLoader.hasPackage(meshPackage, "Animation") || !this.assetLoader.hasPackage(texturePackage, "Texture")) return false;

        const pkgMesh = await this.usingDecodePackage(this.assetLoader.getPackage(meshPackage, "Animation"));
        const pkgTexture = await this.usingDecodePackage(this.assetLoader.getPackage(texturePackage, "Texture"));

        if (!pkgMesh.exportGroups.SkeletalMesh.some(entry => (entry.export.objectName as string).toLowerCase() === meshName.toLowerCase())) return false;
        if (!pkgTexture.exports.some(entry => textureName.includes(".") ? pkgTexture.getObjectPath(entry).toLowerCase() === texture.toLowerCase() : (entry.objectName as string).toLowerCase() === textureName.toLowerCase()))
            return false;

        return true;
    }

    protected async buildCharacterBundle(settings: LoadSettings_T, charIndex: number): Promise<DecodeLibrary> {
        const rows = await this.decodeCharGrp();
        const row = getCharacterRow(rows, charIndex);
        const name = splitObjectPath(row.face_mesh[0])[1].replace(/_m\d+_f$/, "");
        const cacheName = characterBundleCacheName(charIndex, name);
        const meshPaths = new Set<string>();
        const texturePaths = new Set<string>();
        const hairPieces = await this.characterHairPieces(charIndex);
        const bodySlots = [SchemasC4.CHARACTER_UNDERWEAR_SLOT, ...Object.values(SchemasC4.CHARACTER_ARMOR_SLOTS).flat()];
        const hairParts = [...hairPieces.values()].flatMap(colours => [...colours.values()].flat());

        for (const armorRow of await this.decodeArmorGrp()) {
            if (!bodySlots.includes(armorRow.body_part)) continue;

            const parts = (armorRow.body_part === SchemasC4.CHARACTER_UNDERWEAR_SLOT ? getCharacterUnderwearPaths(row, armorRow) : getCharacterArmorPaths(row, armorRow)).filter(([mesh, texture]) => mesh && texture);
            const upper = parts.find(isUpperBodyPart);
            const fitted = upper ? [[row.body_mesh[2], row.body_tex[2]] as CharacterPartPaths_T, ...hairParts].map(part => this.fitPartToUpperBody(row, upper, part)) : [];

            for (const [mesh, texture] of [...parts, ...fitted]) {
                meshPaths.add(mesh);
                texturePaths.add(texture);
            }
        }

        for (let face = 0, len = row.face_tex.length; face < len; face++) {
            for (const colours of hairPieces.values()) {
                for (const colour of colours.keys()) {
                    const [meshes, textures] = resolveCharacterPartPaths(row, colours.get(colour), [], face, { chest: 0, legs: 0, gloves: 0, boots: 0 });

                    for (const path of meshes) meshPaths.add(path);
                    for (const path of textures) texturePaths.add(path);
                }
            }
        }

        const library = new DecodeLibrary();
        const packageCache = new PackageCache(settings);
        const builder = this.createDecodeBuilder(library, settings, packageCache);
        const prepared = new Set<APackage>();
        const manifest: CharacterBundle_T = { name, animationSet: cacheName, animations: {}, animationSequences: {}, animationNotifies: {}, skinNotifies: {}, meshes: {}, materials: {} };
        const faceMesh = row.face_mesh[0] as string;

        library.name = name;

        for (const path of meshPaths) {
            const mesh = await this.fetchSkeletalMesh(path, builder, true, prepared);
            const isAttached = /_l_ad\d+$/i.test(path);
            const info = builder.pullSkeletalMesh(mesh, path === faceMesh || isAttached, false);

            if (path === faceMesh) {
                manifest.animations = info.animations;
                manifest.animationSequences = info.animationSequences;
                manifest.animationNotifies = info.animationNotifies;
                manifest.skinNotifies = info.skinNotifies;
            }

            if (!isAttached) {
                info.animations = {};
                info.animationSequences = {};
            }

            info.animationNotifies = {};
            info.skinNotifies = {};
            manifest.meshes[path] = info.uuid;
            library.pawnActors.push(info);
        }

        for (const path of row.face_tex as string[])
            for (const index of getSkinNotifyIndices(manifest.skinNotifies))
                texturePaths.add(getSkinMaterialPath(path, index));

        const materials = new Map<string, UMaterial>();
        for (const path of texturePaths)
            materials.set(path, await this.fetchCharacterMaterial(path, builder, true, prepared));

        await packageCache.withReaders(() => {
            for (const [path, material] of materials)
                manifest.materials[path] = builder.pullMaterial(material);
        });

        for (const head of await this.decodeArmorGrp()) {
            if (!SchemasC4.CHARACTER_HEAD_ARMOR_SLOTS.includes(head.body_part)) continue;

            for (const [mesh, texture] of getCharacterArmorPaths(row, head)) {
                if (!await this.hasCharacterPart(mesh, texture)) continue;

                await this.pullScriptAssets(library, builder, null, { Mesh: mesh, Skins: [texture] });
            }
        }

        await this.pullAnimationNotifyAssets(builder, manifest.animationNotifies);

        (library as any).characterBundle = manifest;

        prepareLibraryForTransfer(library, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => library[key]));
        if (settings.rgbaTextures !== false) convertDDSMaterialsToRGBA(library);

        return library;
    }

    protected getHelmetMeshType(path: string): number {
        const match = /_m00(\d)/.exec(path);

        return match ? Number(match[1]) : 0; // User::GetHelmMeshType 0x73a950.
    }

    protected async characterPartPaths(charIndex: number, faceVariant: number, hairVariant: number, hairColour: number, armor: ICharacterArmorSelection, equipment: ICharacterEquipment): Promise<[string[], string[]]> {
        const rows = await this.decodeCharGrp();
        const row = getCharacterRow(rows, charIndex);
        const hairPieces = await this.characterHairPieces(charIndex);
        const armorRows = await this.decodeArmorGrp();
        const style = hairPieces.has(hairVariant) ? hairVariant : [...hairPieces.keys()].sort((a, b) => a - b)[0];
        const colours = hairPieces.get(style);
        const colour = colours.has(hairColour) ? hairColour : [...colours.keys()].sort((a, b) => a - b)[0];
        const headId = equipment?.hair || equipment?.head;
        let headMesh: string = null;

        if (headId) {
            const head = armorRows.find(row => row.id === headId);

            if (!head || !SchemasC4.CHARACTER_HEAD_ARMOR_SLOTS.includes(head.body_part)) throw new Error(`Armor '${headId}' does not fit the head.`);

            const parts = getCharacterArmorPaths(row, head);

            if (parts.length > 0) headMesh = parts[0][0];
        }

        const headParts = await this.getCharacterHairParts(charIndex, style, colour, headMesh, !!equipment?.hair);

        const [meshes, textures] = resolveCharacterPartPaths(row, headParts, armorRows, faceVariant, armor);
        const parts = meshes.map((mesh, i) => [mesh, textures[i]] as CharacterPartPaths_T);
        const upper = parts.find(isUpperBodyPart);
        const fitted = upper ? parts.map(part => this.fitPartToUpperBody(row, upper, part)) : parts;

        return [fitted.map(part => part[0]), fitted.map(part => part[1])];
    }

    protected fitPartToUpperBody(row: Record<string, any>, upper: CharacterPartPaths_T, part: CharacterPartPaths_T): CharacterPartPaths_T {
        // User::GetPcMeshName C4 0x1046862a: dark elf women wear shorter hair over tall collars.
        if (/\.fdarkelf_m000_m00_[ab]h$/i.test(part[0])) return /\.fdarkelf_m00[369]_u/i.test(upper[0]) ? [`${part[0]}_u00`, `${part[1]}_u00`] : part;

        const sleeve = /\.(melf_m009|felf_m006)_u/i.exec(upper[0]);

        if (!sleeve || !/_g$/i.test(part[0])) return part;

        // User::GetPcMeshName C4 0x104681c1, 0x10468586: wide elf sleeves keep gloves of their own set only.
        const pattern = new RegExp(`${sleeve[1]}_t(..)`, "i");
        const upperSet = pattern.exec(upper[1]), gloveSet = pattern.exec(part[1]);

        if (upperSet && gloveSet && upperSet[1] === gloveSet[1]) return part;

        return [row.body_mesh[2].replace(/_m\d+_g$/i, "_m000_g"), row.body_tex[2].replace(/_m\d+_t\d+_g$/i, "_m000_t1000_g")];
    }

    protected async getCharacterHairParts(charIndex: number, style: number, colour: number, headMesh: string, accessory: boolean): Promise<CharacterPartPaths_T[]> {
        const hairPieces = await this.characterHairPieces(charIndex);
        const meshType = headMesh ? this.getHelmetMeshType(headMesh) : 0;

        if (!accessory && meshType === 0) return hairPieces.get(style).get(colour);

        const fileName = accessory ? "hairaccessarygrp" : "helmetgrp";
        let tables = this.cacheCharacterHairTables.get(fileName);

        if (!tables) {
            const schema = accessory ? SchemasC4.SCHEMA_HAIRACCESSARYGRP_DAT : SchemasC4.SCHEMA_HELMETGRP_DAT;
            const file = await new UDataFile(schema, `assets/system/${fileName}.dat`).asReadable().decode();

            tables = file.datarows;
            this.cacheCharacterHairTables.set(fileName, tables);
        }

        const table = tables.find(row => row.id === meshType);

        if (!table) throw new Error(`'${fileName}' has no hair mapping for mesh type '${meshType}'.`);

        const parts: CharacterPartPaths_T[] = [];

        for (let i = 0; i < 2; i++) {
            const variant = table.hair[(charIndex * 15 + style) * 2 + i];

            if (variant === -1) continue;
            const suffix = i === 0 ? "_ah" : "_bh";
            const part = hairPieces.get(variant)?.get(colour)?.find(part => part[0].toLowerCase().endsWith(suffix));

            if (!part) throw new Error(`Character '${charIndex}' has no '${suffix}' hair '${variant}' colour '${colour}'.`);

            parts.push(part);
        }

        return parts;
    }

    // hair carries its own style and colour axes - the face texture only ever names the head
    protected async characterHairPieces(charIndex: number): Promise<CharacterHairPieces_T> {
        if (this.cacheCharacterHairPieces.has(charIndex)) return this.cacheCharacterHairPieces.get(charIndex)!;

        const rows = await this.decodeCharGrp();
        const row = getCharacterRow(rows, charIndex);
        const [packageName, faceName] = splitObjectPath(row.face_mesh[0] as string);
        const [texturePackage] = splitObjectPath(row.face_tex[0] as string);
        const pkg = await this.usingDecodePackage(this.assetLoader.getPackage(packageName, "Animation")); // reading the export table only
        const textures = await this.characterTextureNames(row.face_tex[0] as string);
        const pattern = new RegExp(`^${faceName.replace(/_m\d+_f$/, "").toLowerCase()}_m(\\d+)_m00_(ah|bh)$`);
        const styles = new Map<number, Map<number, [string, string][]>>();

        for (const entry of pkg.exportGroups.SkeletalMesh) {
            const name = entry.export.objectName;
            const match = pattern.exec(name.toLowerCase());

            if (!match) continue;

            const style = parseInt(match[1], 10);
            const texturePattern = new RegExp(`^${name.replace(/_m00_(ah|bh)$/i, "_t(\\d+)_m00_$1")}$`, "i");

            for (const texture of textures) {
                const textureMatch = texturePattern.exec(texture);

                // every style ships a mesh for both pieces, but only the pieces it actually wears get a texture
                if (!textureMatch) continue;

                const colour = parseInt(textureMatch[1], 10);

                if (!styles.has(style)) styles.set(style, new Map());

                const colours = styles.get(style);

                if (!colours.has(colour)) colours.set(colour, []);

                colours.get(colour).push([`${packageName}.${name}`, `${texturePackage}.${texture}`]);
            }
        }

        this.cacheCharacterHairPieces.set(charIndex, styles);

        return styles;
    }

    protected async characterTextureNames(faceTexture: string): Promise<string[]> {
        const pkg = await this.usingDecodePackage(this.assetLoader.getPackage(splitObjectPath(faceTexture)[0], "Texture"));

        return pkg.exports.map(entry => entry.objectName as string);
    }

    public async decodeCharacterEquipment(settings: LoadSettings_T, charIndex: number, hairVariant: number, equipment: ICharacterEquipment): Promise<DecodeLibrary> {
        this.setLoadSettings(settings);
        await this.sweepCache(settings);

        const row = getCharacterRow(await this.decodeCharGrp(), charIndex);
        const library = new DecodeLibrary();

        await this.pullCharacterEquipment(library, this.createDecodeBuilder(library, settings), row, equipment, hairVariant);

        return library;
    }

    public async decodeCharacterEquipmentBinary(settings: LoadSettings_T, charIndex: number, hairVariant: number, equipment: ICharacterEquipment): Promise<ArrayBuffer> {
        this.setLoadSettings(settings);
        return this.serializeTransfer(await this.decodeCharacterEquipment(settings, charIndex, hairVariant, equipment), true);
    }

    public async decodeReducedModels(settings: LoadSettings_T, path: string): Promise<DecodeLibrary> {
        this.setLoadSettings(settings);
        await this.sweepCache(settings);

        const library = new DecodeLibrary(), builder = this.createDecodeBuilder(library, settings);
        const mesh = (await this.fetchSkeletalMesh(path, builder)).loadSelf();

        mesh.getReducedGeometries(builder).forEach((geometry, i) => { library.geometries[i + 1] = geometry; });

        return library;
    }

    public async decodeReducedModelsBinary(settings: LoadSettings_T, path: string): Promise<ArrayBuffer> { return this.serializeTransfer(await this.decodeReducedModels(settings, path)); }

    public async decodeCharacterBinary(settings: LoadSettings_T, charIndex: number, faceVariant: number, hairVariant: number, hairColour: number, armor: ICharacterArmorSelection, includeAnimations: boolean, equipment: ICharacterEquipment, includeSoundsAndEffects = true): Promise<ArrayBuffer> {
        this.setLoadSettings(settings);
        return this.serializeTransfer(await this.decodeCharacter(settings, charIndex, faceVariant, hairVariant, hairColour, armor, includeAnimations, equipment, includeSoundsAndEffects));
    }

    public async decodeSkeletalMeshTransfer(settings: LoadSettings_T, packageName: string, meshName: string, scriptClassPath: string = null, texturePaths: string[] = [], npcId: number = null, includeAnimations: boolean = true, equipment: INpcEquipment | null = null): Promise<DecodeLibrary> {
        this.setLoadSettings(settings);
        const { transfer, fresh } = this.prepareTransfer(await this.decodeSkeletalMesh(settings, packageName, meshName, scriptClassPath, texturePaths, npcId, includeAnimations, equipment));

        for (const [sent, id] of fresh) sent.add(id);
        return transfer;
    }

    public async decodeSkeletalMeshBinary(settings: LoadSettings_T, packageName: string, meshName: string, scriptClassPath: string = null, texturePaths: string[] = [], npcId: number = null, includeAnimations: boolean = true, equipment: INpcEquipment | null = null): Promise<ArrayBuffer> {
        this.setLoadSettings(settings);
        return this.serializeTransfer(await this.decodeSkeletalMesh(settings, packageName, meshName, scriptClassPath, texturePaths, npcId, includeAnimations, equipment));
    }

    public async decodeEffectTemplatesBinary(settings: LoadSettings_T, classPaths: string[], soundPaths: string[] = [], scriptClassPaths: string[] = [], requiredSounds: boolean = true, staticMeshPaths: string[] = []): Promise<ArrayBuffer> {
        this.setLoadSettings(settings);
        return this.serializeTransfer(await this.decodeEffectTemplates(settings, classPaths, soundPaths, scriptClassPaths, requiredSounds, staticMeshPaths));
    }

    public async decodeSkillBinary(settings: LoadSettings_T, id: number, level: number, urgent: boolean = false, record: NpcSkillAttack_T = null): Promise<ArrayBuffer> {
        this.setLoadSettings(settings);
        const library = await this.decodeSkill(settings, id, level, record);

        for (const sound of library.soundBlobCache.values())
            if (sound.data instanceof Blob) sound.data = new Uint8Array(await sound.data.arrayBuffer());

        return this.serializeTransfer(library, urgent);
    }

    public async decodeSkillTransfer(settings: LoadSettings_T, id: number, level: number, urgent: boolean = false, record: NpcSkillAttack_T = null): Promise<DecodeLibrary> {
        this.setLoadSettings(settings);
        const { transfer, fresh } = this.prepareTransfer(await this.decodeSkill(settings, id, level, record), urgent);

        for (const [sent, id] of fresh) sent.add(id);
        return transfer;
    }

    public async precacheCharacters(settings: LoadSettings_T, groups: { index: number, name: string }[] = null): Promise<void> {
        this.setLoadSettings(settings);
        if (!isCacheEnabled(settings)) return;

        await this.sweepCache(settings);

        for (const group of groups || await this.decodeCharGroups(settings)) {
            const name = characterBundleCacheName(group.index, group.name);

            if (isStorageFull()) return;
            if (!this.cacheCharacterBundles.has(group.index) && !await DecodeCache.hasCachedLibrary(name, settings))
                await DecodeCache.storeCachedLibraryDurable(name, settings, await this.buildCharacterBundle(settings, group.index));

            const classPath = `LineageWarrior.${group.name}`;

            await this.getStoredAssets("character_effects", classPath.toLowerCase(), settings, () => this.decodeCharacterPawnEffects(settings, classPath));
        }
    }

    public async decodeCharGroups(settings: LoadSettings_T = {}, names: string[] = null): Promise<ICharacterGroup[]> {
        this.setLoadSettings(settings);
        if (this.cacheCharGroups) return names ? this.cacheCharGroups.filter(group => names.includes(group.name)) : this.cacheCharGroups;

        const cacheSettings = { cache: settings.cache };
        const key = names ? `character_groups_${names.join("_")}` : "character_groups";
        let cached: { groups: ICharacterGroup[]; hairPieces: Map<number, CharacterHairPieces_T> } = await DecodeCache.loadCachedLibrary("character_groups", cacheSettings);
        if (cached) this.cacheCharGroups = cached.groups;
        else if (names) cached = await DecodeCache.loadCachedLibrary(key, cacheSettings);

        if (cached) {
            for (const [index, pieces] of cached.hairPieces) this.cacheCharacterHairPieces.set(index, pieces);
            return names ? cached.groups.filter(group => names.includes(group.name)) : cached.groups;
        }

        const groups = await this.buildCharGroups(names);
        await DecodeCache.storeCachedLibraryDurable(key, cacheSettings, { groups, hairPieces: this.cacheCharacterHairPieces });
        if (!names) this.cacheCharGroups = groups;
        return groups;
    }

    protected getCharacterArmorLabel(armor: Record<string, any>, itemNames: Map<number, Record<string, any>>): string {
        const item = itemNames.get(armor.id);

        if (!item || !item.name) throw new Error(`Armor '${armor.id}' has no item name.`);

        const name = (item.name as string).trim();
        const addName = (item.add_name as string).trim();

        return addName ? `${name} ${addName}` : name;
    }

    protected async buildCharGroups(names: string[]): Promise<ICharacterGroup[]> {
        const rows = await this.decodeCharGrp();
        const armorRows = await this.decodeArmorGrp();
        const itemNames = new Map((await this.decodeItemNames()).map(item => [item.id as number, item]));
        const groups: ICharacterGroup[] = [];

        for (let index = 0, len = rows.length; index < len; index++) {
            const row = rows[index];

            if (row.face_mesh.length === 0) {
                if (index !== SchemasC4.CHARGRP_RECORD_COUNT - 1) throw new Error(`Character group '${index}' is unexpectedly empty.`);
                continue;
            }

            const name = splitObjectPath(row.face_mesh[0] as string)[1].replace(/_m\d+_f$/, "");
            if (names && !names.includes(name)) continue;

            const pieces = await this.characterHairPieces(index);
            const armor = { chest: [], legs: [], gloves: [], boots: [] } as ICharacterArmorOptions;

            for (const slot of Object.keys(SchemasC4.CHARACTER_ARMOR_SLOTS) as (keyof typeof SchemasC4.CHARACTER_ARMOR_SLOTS)[]) {
                const items = armorRows
                    .filter(item => SchemasC4.CHARACTER_ARMOR_SLOTS[slot].includes(item.body_part) && getCharacterArmorPaths(row, item).length > 0)
                    .map(item => ({ id: item.id, label: this.getCharacterArmorLabel(item, itemNames), grade: item.crystal_type }))
                    .sort((a, b) => a.grade - b.grade || a.label.localeCompare(b.label) || a.id - b.id);
                const labelCounts = new Map<string, number>();

                for (const item of items)
                    labelCounts.set(item.label, (labelCounts.get(item.label) || 0) + 1);

                armor[slot] = items.map(item => ({ id: item.id, label: labelCounts.get(item.label) > 1 ? `${item.label} (#${item.id})` : item.label }));
            }

            groups.push({
                index,
                name,
                walkAnimationFrames: row.walkanimframe as number,
                faceVariants: (row.face_tex as string[]).length,
                hairStyles: [...pieces.keys()].sort((a, b) => a - b),
                hairColours: Object.fromEntries([...pieces].map(([style, colours]) => [style, [...colours.keys()].sort((a, b) => a - b)])),
                armor
            });
        }

        return groups;
    }

    protected async decodeCharGrp(): Promise<Record<string, any>[]> {
        if (this.cacheCharGrpRows) return this.cacheCharGrpRows;

        const file = await (new UDataFile(SchemasC4.SCHEMA_CHARGRP_DAT, "assets/system/chargrp.dat", SchemasC4.CHARGRP_RECORD_COUNT).asReadable()).decode();

        this.cacheCharGrpRows = file.datarows;

        return this.cacheCharGrpRows;
    }

    protected async decodeArmorGrp(): Promise<Record<string, any>[]> {
        if (this.cacheArmorGrpRows) return this.cacheArmorGrpRows;

        const file = await (new UDataFile(SchemasC4.SCHEMA_ARMORGRP_DAT, "assets/system/armorgrp.dat").asReadable()).decode();

        this.cacheArmorGrpRows = file.datarows;

        return this.cacheArmorGrpRows;
    }

    protected async decodeItemNames(): Promise<Record<string, any>[]> {
        if (this.cacheItemNameRows) return this.cacheItemNameRows;

        const file = await (new UDataFile(SchemasC4.SCHEMA_ITEMNAME_E_DAT, "assets/system/itemname-e.dat").asReadable()).decode();

        this.cacheItemNameRows = file.datarows;

        return this.cacheItemNameRows;
    }

    protected async decodeWeaponGrp(): Promise<Record<string, any>[]> {
        if (this.cacheWeaponGrpRows) return this.cacheWeaponGrpRows;

        const file = await (new UDataFile(SchemasC4.SCHEMA_WEAPONGRP_DAT, "assets/system/Weapongrp.dat").asReadable()).decode();

        this.cacheWeaponGrpRows = file.datarows;

        return this.cacheWeaponGrpRows;
    }

    protected async decodeEtcItemGrp(): Promise<Record<string, any>[]> {
        if (this.cacheEtcItemGrpRows) return this.cacheEtcItemGrpRows;

        const file = await (new UDataFile(SchemasC4.SCHEMA_ETCITEMGRP_DAT, "assets/system/etcitemgrp.dat").asReadable()).decode();

        this.cacheEtcItemGrpRows = file.datarows;

        return this.cacheEtcItemGrpRows;
    }

    protected getEquipmentParts(equipment: ICharacterEquipment): Partial<ICharacterEquipment>[] {
        return [
            { rightHand: equipment.rightHand, enchantLevel: equipment.enchantLevel },
            { leftHand: equipment.leftHand !== equipment.rightHand ? equipment.leftHand : 0 },
            { head: equipment.hair ? 0 : equipment.head, hair: equipment.hair },
            { back: enableCloaks ? equipment.back : 0 }
        ];
    }

    protected async pullCharacterEquipment(library: DecodeLibrary, builder: DecodeLibraryBuilder, row: Record<string, any>, equipment: ICharacterEquipment, hairVariant: number): Promise<void> {
        if (!equipment) return;

        const weapon = equipment.rightHand ? (await this.decodeWeaponGrp()).find(weapon => weapon.id === equipment.rightHand) : null;
        const parts = this.getEquipmentParts(equipment);
        const info: IPawnEquipmentDecodeInfo = { weaponType: WeaponType.WT_HAND, items: [] };

        for (let i = 0; i < parts.length; i++) {
            const part = parts[i];

            if (!part.rightHand && !part.leftHand && !part.head && !part.hair && !part.back) continue;

            const key = `${i === 0 && weapon && weapon.is_hero > -1 ? "hero:" : ""}${JSON.stringify([part, i >= 2 ? row.face_mesh[0] : null, part.hair ? hairVariant : null])}`;
            const assets = await this.getStoredAssets("character_equipment", key, builder.getSettings(), async () => {
                let assets = new DecodeLibrary();

                if (part.head || part.hair) {
                    const entry = [...this.cacheCharacterBundles].find(([, bundle]) => (bundle.library as any).characterBundle.name === splitObjectPath(row.face_mesh[0])[1].replace(/_m\d+_f$/, ""));
                    const head = (await this.decodeArmorGrp()).find(row => row.id === (part.hair || part.head));

                    if (entry) {
                        const [charIndex, bundle] = entry;

                        for (const [mesh, texture] of getCharacterArmorPaths(row, head)) {
                            const info = bundle.library.scriptMeshes[mesh.toLowerCase()];
                            const material = bundle.library.scriptMaterials[texture.toLowerCase()];

                            if (!info || !material) continue;

                            assets.scriptMeshes[mesh.toLowerCase()] = info;
                            assets.geometries[info.geometry] = bundle.library.geometries[info.geometry];
                            assets.scriptMaterials[texture.toLowerCase()] = material;
                            copyCharacterMaterial(assets, bundle.library, info.materials);
                            copyCharacterMaterial(assets, bundle.library, material);
                        }
                        if (bundle.seekable) {
                            try { await hydrateLibraryAssets(bundle.seekable, assets); }
                            catch (error) {
                                if (!isStorageError(error)) throw error;
                                if (this.cacheCharacterBundles.get(charIndex) === bundle) this.cacheCharacterBundles.delete(charIndex);
                                assets = new DecodeLibrary();
                            }
                        }
                    }
                }

                await this.decodeCharacterEquipmentAssets(assets, this.createDecodeBuilder(assets, builder.getSettings()), row, part as ICharacterEquipment, hairVariant);
                prepareLibraryForTransfer(assets, this.collectPackageBuffers(), SCRIPT_KEYS.map(key => assets[key]));
                if (builder.getSettings().rgbaTextures !== false) convertDDSMaterialsToRGBA(assets);

                return assets;
            });

            copyLibraryAssets(library, assets);
            info.items.push(...assets.pawnEquipment.items);
            if (i === 0 || info.weaponType === WeaponType.WT_HAND) info.weaponType = assets.pawnEquipment.weaponType;
            if (assets.npcBow) library.npcBow = assets.npcBow;
        }

        const sounds = await this.getStoredAssets("character_sounds", `attack-item:${equipment.rightHand || 0}`, builder.getSettings(), async () => {
            const sounds = new DecodeLibrary();
            const weapon = equipment.rightHand ? (await this.decodeWeaponGrp()).find(row => row.id === equipment.rightHand) : null;
            const config = (await this.getAudioConfig()).getPawnSound("ItemSound");
            const arrSounds = weapon && weapon.tag === 0 ? await Promise.all(weapon.item_sound.map((path: string) => path && path.toLowerCase() !== "none" ? this.pullSoundPath(this.createDecodeBuilder(sounds, builder.getSettings()), path, false) : null)) : [];

            sounds.pawnEquipment = { weaponType: info.weaponType, items: [], attackSound: arrSounds.length ? { sounds: arrSounds, volume: config.volume, radius: config.radius } : null };
            return sounds;
        });

        copyLibraryAssets(library, sounds);
        info.attackSound = sounds.pawnEquipment.attackSound;
        library.pawnEquipment = info;
    }

    protected async hasWeaponMesh(path: string, builder: DecodeLibraryBuilder): Promise<boolean> {
        return !!path && path.toLowerCase() !== "none" && !!await this.fetchSkeletalMesh(path, builder, false); // FNActorResourceLoader::Load C3 0x10477ea5, C5 0x104a1565
    }

    protected async getWeaponSkins(paths: string[], builder: DecodeLibraryBuilder): Promise<string[]> {
        const skins: string[] = [];

        for (const path of paths) skins.push(path && path.toLowerCase() !== "none" && await this.fetchCharacterMaterial(path, builder, false) ? path : "None"); // C5 0x104a1685

        return skins;
    }

    protected async decodeCharacterEquipmentAssets(library: DecodeLibrary, builder: DecodeLibraryBuilder, row: Record<string, any>, equipment: ICharacterEquipment, hairVariant: number): Promise<void> {
        const rows = await this.decodeWeaponGrp();
        const right = rows.find(row => row.id === equipment.rightHand);
        const left = rows.find(row => row.id === equipment.leftHand);
        const info: IPawnEquipmentDecodeInfo = { weaponType: WeaponType.WT_HAND, items: [] };

        if (equipment.rightHand && !right) throw new Error(`Missing weapon '${equipment.rightHand}'.`);

        if (right) {
            const dual = right.handness === WeaponType.WT_DUAL || right.handness === WeaponType.WT_DUALFIST;
            const bones = dual ? ["RightHandBone", "LeftHandBone"] : [right.handness === WeaponType.WT_BOW ? "LeftHandBone" : right.handness === WeaponType.WT_HAND ? "RightArmBone" : "RightHandBone"];

            // User::GetPcMeshName 0x738171..0x738282: dual weapons split mesh and texture indices.
            for (let i = 0; i < bones.length; i++) {
                if (!await this.hasWeaponMesh(right.wpn_mesh[i], builder)) continue;

                const skins = await this.getWeaponSkins(dual ? [right.wpn_tex[i]] : right.wpn_tex, builder);
                const item: IPawnEquipmentDecodeInfo["items"][number] = { mesh: right.wpn_mesh[i], skins, bone: bones[i], extraMesh: !!right.add_bone };

                await this.pullWeaponEnchant(library, builder, right, equipment.enchantLevel || 0, i, item);
                info.items.push(item);
            }
            info.weaponType = right.handness === WeaponType.WT_HAND ? WeaponType.WT_1HS : right.handness;
            if (right.handness === WeaponType.WT_BOW || isThrownWeapon(right)) await this.pullNpcEquipment(library, builder, { rightHand: right.id, attackRange: 2000 });
        }

        if (left && left.id !== equipment.rightHand) {
            if (await this.hasWeaponMesh(left.wpn_mesh[0], builder))
                info.items.push({ mesh: left.wpn_mesh[0], skins: await this.getWeaponSkins(left.wpn_tex, builder), bone: left.handness === WeaponType.WT_HAND ? "LeftArmBone" : "LeftHandBone", extraMesh: !!left.add_bone });
            if (!right) info.weaponType = WeaponType.WT_1HS;
        } else if (equipment.leftHand && !left) {
            if (!(await this.decodeEtcItemGrp()).some(row => row.id === equipment.leftHand)) throw new Error(`Missing left-hand equipment '${equipment.leftHand}'.`);
        }

        const headId = equipment.hair || equipment.head;

        if (headId) {
            const head = (await this.decodeArmorGrp()).find(row => row.id === headId);

            for (const [mesh, texture] of getCharacterArmorPaths(row, head)) info.items.push({ mesh, skins: await this.getWeaponSkins([texture], builder), bone: "HeadBone" }); // GetSubMaterial 0x1067ea80 keeps the mesh material for a missing texture
        }

        if (equipment.back) {
            const back = (await this.decodeArmorGrp()).find(row => row.id === equipment.back);

            if (!back || back.body_part !== SchemasC4.CHARACTER_BACK_SLOT)
                throw new Error(`Armor '${equipment.back}' does not fit 'back'.`);

            // NCCloakSimul::SetUserForce 0x77e04e resolves cape_bone on the pawn.
            for (const [mesh, texture] of getCharacterArmorPaths(row, back)) info.items.push({ mesh, skins: await this.getWeaponSkins([texture], builder), bone: "cape_bone" });
        }

        // The cloak's rigid LOD omits the cloth weights stored in its base mesh.
        for (const item of info.items) await this.pullScriptAssets(library, builder, null, { Mesh: item.mesh, Skins: item.skins }, item.extraMesh, item.bone === "cape_bone");

        if (equipment.hair) {
            let locations = this.cacheCharacterHairTables.get("hairaccessorylocgrp");

            if (!locations) {
                const file = await new UDataFile(SchemasC4.SCHEMA_HAIRACCESSORYLOCGRP_DAT, "assets/system/hairaccessorylocgrp.dat").asReadable().decode();

                locations = file.datarows;
                this.cacheCharacterHairTables.set("hairaccessorylocgrp", locations);
            }

            for (const item of info.items) {
                if (item.bone !== "HeadBone") continue;

                const path = item.mesh.toLowerCase();
                const location = locations.find(row => row.name.toLowerCase() === path);

                if (!location) continue;

                // User::SetPawnResource 0x73c17e..0x73c1be indexes accessory offsets by hairstyle.
                const suffix = (hairVariant + 1).toString(16);
                const origin = location[`floats_${suffix}`];
                const rotation = location[`ints_${suffix}`];

                if (!origin || !rotation) throw new Error(`Accessory '${item.mesh}' has no offsets for hairstyle '${hairVariant}'.`);
                if (!origin.some((value: number) => value !== 0) && !rotation.some((value: number) => value !== 0)) continue;

                library.scriptMeshes[path] = { ...library.scriptMeshes[path], meshOrigin: origin, meshRotOrigin: rotation, meshRotOriginQuaternion: getRotatorQuaternionElements(rotation[0], rotation[1], rotation[2]) } as ISkinnedMeshObjectDecodeInfo;
            }
        }

        library.pawnEquipment = info;
    }

    protected async getEnchantConfig(): Promise<Record<string, string>> {
        if (!this.cacheEnchantConfig) {
            const file = await new UConfigLocalization("assets/system/env.int").decode();

            await file.load();
            this.cacheEnchantConfig = Object.fromEntries(file.getProperties("EnchantEffect").map(entry => [entry.name.toLowerCase(), entry.value]));
        }
        return this.cacheEnchantConfig;
    }

    protected async pullHeroMesh(library: DecodeLibrary, builder: DecodeLibraryBuilder): Promise<void> {
        const config = await this.getEnchantConfig();
        const path = config.heroauramesh ?? "LineageWeapons.rangesample";
        const skin = config.heroauratex ?? "LineageEffectsTextures.Hero.Hero_Aura000_Shader00";

        library.heroAuraMesh = path;
        await this.pullScriptAssets(library, builder, null, { Mesh: path, Skins: [skin] });
        const mesh = library.scriptMeshes[path.toLowerCase()] as ISkinnedMeshObjectDecodeInfo;
        const material = library.materials[mesh.materials] as IMaterialGroupDecodeInfo;

        if (material.materialType !== "group") throw new Error(`Hero mesh '${path}' has no material group.`);
        material.materials.fill(library.scriptMaterials[skin.toLowerCase()]);
        library.pawnActors.push(mesh);
    }

    protected async pullWeaponEnchant(library: DecodeLibrary, builder: DecodeLibraryBuilder, weapon: Record<string, any>, level: number, index: number, item: IPawnEquipmentDecodeInfo["items"][number], isHero = weapon.is_hero > -1): Promise<void> {
        const config = await this.getEnchantConfig();
        const values = consumeTuple(config[`enchant${level}`] || config.enchant || "()");
        const meshShow = Number(config.enchantmeshshow ?? -1), effectShow = Number(config.enchanteffectshow ?? -1);
        const mesh = weapon.enchantedMesh[index], effect = weapon.enchantedEffect[index];

        // APawn::GetEnchantedWeaponMesh 0x8c2ed0 / UpdateAbnormalState 0x7663c4.
        if (meshShow >= 0 && (isHero || level >= meshShow) && mesh && mesh.toLowerCase() !== "none") {
            const skin = isHero ? config.heroweapontex : config.cubetexname;

            if (!skin) throw new Error(`EnchantEffect has no ${isHero ? "HeroWeaponTex" : "CubeTexName"}.`);

            await this.pullScriptAssets(library, builder, null, { Mesh: mesh, Skins: [skin] });
            item.enchantMesh = { mesh, skin, scale: weapon.enchantedMeshScale[index], offset: weapon.enchantedMeshOffset[index], colors: isHero ? null : [1, 2].map(n => ["r", "g", "b"].map(c => Number(values[`${c}${n}`] ?? 100) / 255)) };
        }

        if (effectShow >= 0 && (isHero || level >= effectShow) && effect && effect.toLowerCase() !== "none") {
            if (!library.effectTemplates[effect]) await this.pullEffectTemplate(library, builder, effect, true);

            item.enchantEffect = {
                path: effect,
                offset: weapon.enchantedEffectOffset[index],
                scale: weapon.enchantedEffectScale[index],
                velocityScale: weapon.enchantedEffectVelocityScale[index],
                opacity: isHero ? 1 : Number(values.opacity ?? 1),
                num: isHero ? 1 : Number(values.num ?? 1)
            };
        }
    }

    protected async pullNpcEquipment(library: DecodeLibrary, builder: DecodeLibraryBuilder, equipment: INpcEquipment | null): Promise<void> {
        if (!equipment) return;

        const rows = await this.decodeWeaponGrp();
        const right = equipment.rightHand ? rows.find(row => row.id === equipment.rightHand) : null;
        const left = equipment.leftHand ? rows.find(row => row.id === equipment.leftHand) : null;
        const armor = equipment.chest ? (await this.decodeArmorGrp()).find(row => row.id === equipment.chest) : null;

        const info: IPawnEquipmentDecodeInfo = { weaponType: WeaponType.WT_HAND, items: [] }; // User::SetPawnResource, client 656 0x1046bb07, 0x1046bbd0 and 0x1046be16 skip an id without a row
        const bow = right && right.handness === WeaponType.WT_BOW;

        if (right) {
            const dual = right.handness === WeaponType.WT_DUAL || right.handness === WeaponType.WT_DUALFIST;
            const bones = dual ? ["RightHandBone", "LeftHandBone"] : [right.handness === WeaponType.WT_BOW ? "LeftHandBone" : right.handness === WeaponType.WT_HAND ? "RightArmBone" : "RightHandBone"];

            for (let i = 0; i < bones.length; i++) {
                if (!await this.hasWeaponMesh(right.wpn_mesh[i], builder)) continue;

                const skins = await this.getWeaponSkins(dual ? [right.wpn_tex[i]] : right.wpn_tex, builder);
                const item = { mesh: right.wpn_mesh[i], skins, bone: bones[i] };

                if (equipment.enchantLevel) await this.pullWeaponEnchant(library, builder, right, equipment.enchantLevel, i, item, false);
                info.items.push(item);
            }

            info.weaponType = right.handness === WeaponType.WT_HAND ? WeaponType.WT_1HS : right.handness;
        }

        if (left && left.id !== equipment.rightHand) {
            if (await this.hasWeaponMesh(left.wpn_mesh[0], builder))
                info.items.push({ mesh: left.wpn_mesh[0], skins: await this.getWeaponSkins(left.wpn_tex, builder), bone: left.handness === WeaponType.WT_HAND ? "LeftArmBone" : "LeftHandBone" });
            if (!right) info.weaponType = WeaponType.WT_1HS;
        }

        if (armor) {
            for (const mesh of armor.npc_mesh) {
                if (!mesh || mesh.toLowerCase() === "none") continue;

                info.items.push({ mesh, skins: armor.npc_texture.slice(), bone: 2 });
            }
        }

        for (const item of info.items) await this.pullScriptAssets(library, builder, null, { Mesh: item.mesh, Skins: item.skins });
        if (right || left || info.items.length) library.pawnEquipment = info;
        if (right && isThrownWeapon(right)) return this.pullThrownWeapon(library, builder, right, equipment.attackRange);
        if (!bow) return;

        const weapon = right;
        if (weapon.wpn_mesh.length !== 1) throw new Error(`Bow '${weapon.id}' has ${weapon.wpn_mesh.length} meshes.`);

        // Engine.dll User::GetArrowItemID 0x73684b..0x736880, grade jump table 0x7368a4.
        const ammo = [17, 1341, 1342, 1343, 1344, 1345][weapon.crystal_type];

        if (!ammo) throw new Error(`Bow '${weapon.id}' has unsupported grade '${weapon.crystal_type}'.`);
        const arrow = (await this.decodeEtcItemGrp()).find(row => row.id === ammo);

        if (!arrow || arrow.mesh_tex_pair[0].length !== 1) throw new Error(`Arrow '${ammo}' has no single mesh.`);

        // Engine.dll APawn::SetAtkArrow 0x8c0322 / 0x8c03a3..0x8c0467.
        await this.pullEffectTemplate(library, builder, "LineageEffect.NArrow", true);
        const template = library.effectTemplates["LineageEffect.NArrow"];

        template.scriptProperties.Mesh = arrow.mesh_tex_pair[0][0];
        template.scriptProperties.Skins = arrow.mesh_tex_pair[1].slice();
        await this.pullScriptAssets(library, builder, template.scriptClassId, template.scriptProperties);
        await this.pullScriptAssets(library, builder, null, { Mesh: weapon.wpn_mesh[0], Skins: weapon.wpn_tex });
        library.npcBow = { weaponMesh: weapon.wpn_mesh[0], weaponSkins: weapon.wpn_tex.slice(), curvature: weapon.curvature, attackRange: equipment.attackRange, ammo };
    }

    protected async pullThrownWeapon(library: DecodeLibrary, builder: DecodeLibraryBuilder, weapon: Record<string, any>, attackRange: number): Promise<void> { // ThrowAttackProcess C4 0x105f53e3..0x105f55ba
        const weaponMesh = weapon.wpn_mesh[0], weaponSkins = weapon.wpn_tex.slice();

        await this.pullEffectTemplate(library, builder, weapon.projectile, true);
        const template = library.effectTemplates[weapon.projectile];

        if (template.scriptProperties.DrawType === 2) {
            template.scriptProperties.Mesh = weaponMesh;
            template.scriptProperties.Skins = weaponSkins.slice();
            await this.pullScriptAssets(library, builder, template.scriptClassId, template.scriptProperties);
        }
        library.npcBow = { weaponMesh, weaponSkins, curvature: weapon.curvature, attackRange, ammo: weapon.id, projectile: weapon.projectile };
    }

    protected async getMusicInfoRows(): Promise<Record<string, any>[]> {
        if (this.cacheMusicInfoRows) return this.cacheMusicInfoRows;

        const file = await (new UDataFile(SchemasC4.SCHEMA_MUSICINFO_DAT, "assets/system/musicinfo.dat").asReadable()).decode();

        this.cacheMusicInfoRows = file.datarows;
        return this.cacheMusicInfoRows;
    }

    public async decodeMusicInfo(): Promise<Record<number, string[]>> {
        const rows = await this.getMusicInfoRows();

        return Object.fromEntries(rows.map((row: any) => [
            row.id,
            (row.sounds as string[]).map(sound => this.assetLoader.getPackage(sound, "Music").path)
        ]));
    }

    public async resolveNpc(selector: string | number, settings: LoadSettings_T): Promise<INpcDefinition> {
        this.setLoadSettings(settings);
        const definitions = await this.decodeNpcDefinitions(settings);

        if (typeof selector === "number") {
            return definitions.find(npc => npc.id === selector) || createMissingNpc(selector);
        }

        const name = selector.trim().toLowerCase();

        if (name.length === 0) throw new Error("NPC name cannot be empty.");

        if (/^\d+$/.test(name)) {
            const id = Number(name);
            const npc = definitions.find(npc => npc.id === id);

            if (!npc) throw new Error(`NPC ID '${selector}' does not exist.`);

            return npc;
        }

        const matches = definitions.filter(npc => npc.name.trim().toLowerCase() === name);

        if (matches.length === 0) throw new Error(`NPC name '${selector}' does not exist.`);
        if (matches.length > 1) console.warn(`NPC name '${selector}' matches IDs ${matches.map(npc => npc.id).join(", ")}; spawning ID ${matches[0].id}.`);

        return matches[0];
    }

    public listNpcs(settings: LoadSettings_T): Promise<INpcDefinition[]> {
        return this.decodeNpcDefinitions(settings);
    }

    protected async decodeNpcDefinitions(settings: LoadSettings_T): Promise<INpcDefinition[]> {
        if (!this.cacheNpcDefinitions) {
            const library = await this.getStoredAssets("npc_runtime", "definitions", settings, async () => Object.assign(new DecodeLibrary(), { npcDefinitions: await this.loadNpcDefinitions() })) as DecodeLibrary & { npcDefinitions: INpcDefinition[] };
            this.cacheNpcDefinitions = library.npcDefinitions;
        }

        return this.cacheNpcDefinitions;
    }

    protected async loadNpcDefinitions(): Promise<INpcDefinition[]> {

        const [groups, names, enterEvents, tables] = await Promise.all([
            (new UDataFile(SchemasC4.SCHEMA_NPCGRP_DAT, "assets/system/Npcgrp.dat").asReadable()).decode(),
            (new UDataFile(SchemasC4.SCHEMA_NPCNAME_E_DAT, "assets/system/npcname-e.dat").asReadable()).decode(),
            (new UDataFile(SchemasC4.SCHEMA_ENTEREVENTGRP_DAT, "assets/system/entereventgrp.dat").asReadable()).decode(),
            this.decodeSkillTables()
        ]);
        const soundsByIdAndLevel = tables.soundRows;
        const namesById = new Map(names.datarows.map(row => [row.id as number, row.name as string]));
        const skillVisualsById = new Map<number, { level: number, hitTime: number, animationCategory: string, castStyle: number, isMagic: boolean, visualEffect: string, isMultiShot: boolean }>();
        const skillAttacksByNpcId = new Map<number, NpcSkillAttack_T[]>();
        const enterEventsById = new Map(enterEvents.datarows.map(row => [row.id as number, {
            sound: row.sound_name as string,
            soundVolume: row.sound_vol as number,
            soundRadius: row.sound_rad as number,
            isRise: row.isrise as number,
            spawnType: row.spawn_type as number,
            effect: row.effect_name as string,
            animation: row.anim_name as string
        }]));

        for (const row of tables.skills) {
            const id = row.skill_id as number;
            const level = row.skill_level as number;
            const current = skillVisualsById.get(id);

            // Engine.dll cast_style -> MagicType: 0x7269dc, 0x79b471; IsCastingMultiShotSkill 0x796f00.
            // mobskillanimgrp has no level; preview the base level until server skill data supplies it.
            if (!current || current.level > level)
                skillVisualsById.set(id, {
                    level,
                    hitTime: row.hit_time as number,
                    animationCategory: row.ani_char as string,
                    castStyle: row.cast_style as number,
                    isMagic: row.is_magic !== 0,
                    visualEffect: (row.desc as string) || "None",
                    isMultiShot: [8, 9, 10].includes(row.cast_style as number)
                });
        }

        for (const row of tables.animations) {
            const npcId = row.npc_id as number;
            const attacks = skillAttacksByNpcId.get(npcId) || [];
            const id = row.skill_id as number;
            const visual = skillVisualsById.get(id);
            const serverSkill = mobSkillTable.get(id);
            const attack: NpcSkillAttack_T = {
                id,
                level: visual ? visual.level : 1,
                name: row.skill_name as string,
                animation: row.seq_name as string,
                animationCategory: visual ? visual.animationCategory : "",
                castStyle: visual ? visual.castStyle : 0,
                isMagic: visual ? visual.isMagic : false,
                hitTime: visual ? visual.hitTime : 0,
                isMultiShot: visual ? visual.isMultiShot : false,
                flyingTime: 0,
                visualEffect: visual ? visual.visualEffect : "None",
                visual: null,
                passive: serverSkill?.passive === true,
                previewTarget: serverSkill?.target ? "self" : undefined,
                sounds: []
            };
            // Engine.dll 0x72e685: GetSkillSoundData matches level, then falls back to level 1.
            const sounds = soundsByIdAndLevel.get(`${id}:${attack.level}`) || soundsByIdAndLevel.get(`${id}:1`);

            if (sounds) {
                const phases: [string, NpcSkillEffectPhase_T][] = [["spelleffect", "casting"], ["shoteffect", "shot"], ["expeffect", "explosion"]];

                for (const [prefix, phase] of phases)
                    for (let i = 1; i <= 3; i++) {
                        const sound = sounds[`${prefix}_sound_${i}`] as string;

                        if (sound && sound.toLowerCase() !== "none") attack.sounds.push({ phase, sound, volume: sounds[`${prefix}_sound_vol_${i}`] as number, radius: sounds[`${prefix}_sound_rad_${i}`] as number });
                    }
            }

            if (!attacks.some(other => other.id === attack.id && other.animation.toLowerCase() === attack.animation.toLowerCase())) attacks.push(attack);
            if (!skillAttacksByNpcId.has(npcId)) skillAttacksByNpcId.set(npcId, attacks);
        }

        return groups.datarows.map(row => ({
            id: row.tag as number,
            name: namesById.get(row.tag as number) || "",
            className: row.class as string,
            movementAnimationRate: row.npc_speed as number,
            mesh: row.mesh as string,
            textures: [...row.tex1 as string[], ...row.tex2 as string[]].filter(path => path && path.toLowerCase() !== "none"),
            alternateTextures: (row.tex2 as string[]).filter(path => path && path.toLowerCase() !== "none"),
            skillAttacks: skillAttacksByNpcId.get(row.tag as number) || [],
            enterEvent: enterEventsById.get(row.tag as number) || null,
            questMark: row.quest_be > 0 ? { minLevel: row.levelLimLo as number, maxLevel: row.levelLimHi as number, classIds: row.class_limit as number[] } : null,
            // Engine.dll NpcDataLoad 0x73205d/0x7320ad and 0x732103..0x732159.
            sounds: {
                defense: { sounds: (row.sound2 as string[]).slice(0, 5), volume: row.soundVolume as number, radius: row.soundRadius as number },
                damage: { sounds: (row.sound3 as string[]).slice(0, 3), volume: row.soundVolume as number, radius: row.soundRadius as number, random: row.soundRandom as number },
                item: null as IPawnSoundSetDecodeInfo
            }
        }));
    }

    public collectTransferables(value: any): ArrayBuffer[] {
        return prepareLibraryForTransfer(value, this.collectPackageBuffers());
    }
}

export default DecodeEngine;
