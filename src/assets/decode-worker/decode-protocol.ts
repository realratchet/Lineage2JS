import type { LoadingPackage_T } from "../../loading-profile";
import { hasScriptStateCode } from "@l2js/engine/decode-library";
import type { WarriorAnimations_T, LocalizationProperty_T, UserConfig_T, LoadSettings_T } from "@l2js/engine/contracts/config";
import type { WeaponType, ICharacterArmorSelection, ICharacterGroup, INpcDefinition, NpcSkillAttack_T, ICharacterEquipment, INpcEquipment } from "@l2js/engine/contracts/pawn";

import type { TrueFont_T } from "../unreal/conf-files/un-conf-ttfont-info";
import type { AssetFiles_T, ServedAssets_T } from "../asset-source";

export type ForgetSharedTexturesMessage_T = { type: "forgetSharedTextures"; keys: string[] };
export type ForgetSharedSoundsMessage_T = { type: "forgetSharedSounds"; keys: string[] };
export type ConfirmSharedTexturesMessage_T = { type: "confirmSharedTextures"; keys: string[] };
export const SCRIPT_KEYS = ["scriptClasses", "scriptFunctions", "scriptStates", "scriptObjects"] as const;
export type ConfirmSharedScriptMessage_T = { type: "confirmSharedScript"; keys: Record<typeof SCRIPT_KEYS[number], string[]> };

export function getSharedScriptKey(group: keyof ConfirmSharedScriptMessage_T["keys"], id: string, value: any): string {
    if (group === "scriptClasses" && hasScriptStateCode(value)) return id + "\0states";
    if (group === "scriptObjects") {
        const path = value.path.toLowerCase();
        return id + "\0" + value.classId.toLowerCase() + (path === id ? "" : "\0" + path) + (value.properties ? "\0properties" : "");
    }
    return id;
}

export type InitMessage_T = { type: "init"; decodeCacheVersion: number; assetFiles: AssetFiles_T; servedAssets: ServedAssets_T; };

export type DecodeMessage_T = {
    type: "decode";
    requestId: number;
    sectorName: string;
    settings: LoadSettings_T;
    flushAssets?: boolean;
};

export type PrecacheMessage_T = { type: "precache"; requestId: number; sectorName: string; settings: LoadSettings_T; };
export type PackageDependenciesMessage_T = { type: "packageDependencies"; requestId: number; path: string; names?: string[]; settings: LoadSettings_T; };
export type SectorPackagesMessage_T = { type: "sectorPackages"; requestId: number; sectorName: string; settings: LoadSettings_T; };
export type SectorPackagesReadyMessage_T = { type: "sectorPackagesReady"; ready: { requestId: number, packages: string[] }; };
export type SectorPackagesListedMessage_T = { type: "sectorPackagesListed"; requestId: number; packages: string[]; };
export type PrecachePackageMessage_T = { type: "precachePackage"; requestId: number; path: string; settings: LoadSettings_T; lockHeld?: boolean; };
export type PackagePrecachedMessage_T = { type: "packagePrecached"; requestId: number; };
export type FreeMessage_T = { type: "free"; sectorName: string; };
export type DecodeEnvMessage_T = { type: "decodeEnv"; requestId: number; settings: LoadSettings_T; };
export type DecodeSkillMessage_T = { type: "decodeSkill"; requestId: number; settings: LoadSettings_T; id: number; level: number; urgent?: boolean; record?: NpcSkillAttack_T; };
export type DecodeVehicleMessage_T = { type: "decodeVehicle"; requestId: number; settings: LoadSettings_T; };
export type DecodeItemMessage_T = { type: "decodeItem"; requestId: number; settings: LoadSettings_T; id: number; };
export type MatineeAction_T = { action: string; duration: number; pathStyle: "linear" | "bezier"; startControlPoint: [number, number, number]; endControlPoint: [number, number, number]; constantPathVelocity: boolean; pathVelocity: number; location: [number, number, number]; rotation: [number, number, number]; };
export type MatineeScene_T = { tag: string; actions: MatineeAction_T[]; };
export type UITexture_T = { path: string; width: number; height: number; frames: ArrayBuffer[]; frameTime: number; };
export enum ItemWeaponType_T { Sword = 1, Blunt = 2, Dagger = 3, Pole = 4, Fist = 5, Bow = 6, Etc = 7, Dual = 8, FishingRod = 10 }
export enum ItemEtcType_T { NotEtc = -1, None = 0, Scroll = 1, Arrow = 2, Potion = 3, Spellbook = 4, Recipe = 5, Material = 6, PetCollar = 7, CastleGuard = 8, Dye = 9, Seed = 10, Seed2 = 11, Harvest = 12, Lotto = 13, RaceTicket = 14, TicketOfLord = 15, Lure = 16 } // Engine.dll etcitem_type table 0x10951540.
export enum ItemConsumeType_T { Normal = 0, Charge = 1, Stackable = 2, Asset = 3 } // Engine.dll consume_type table 0x10946ff8.
export enum ItemArmorType_T { None = 0, Light = 1, Heavy = 2, Robe = 3 }
export enum CrystalGrade_T { None = 0, D = 1, C = 2, B = 3, A = 4, S = 5 }
export enum ActionCategory_T { Basic = 1, Party = 2, Social = 3, Pet = 4, Summon = 5 }
export enum SystemMessageGroup_T { Default = 0, CombatNotice = 1, AlwaysVisible = 2, Damage = 3, Popup = 4, Error = 5, Petition = 6, ItemUse = 7 }

export function isStackableItem(consumeType: ItemConsumeType_T): boolean {
    return consumeType >= ItemConsumeType_T.Charge && consumeType <= ItemConsumeType_T.Asset;
}

export type ItemInfo_T = { templateClass: "weapon" | "armor" | "etc" | null; addName: string; description: string; popup: number; isRecipe: boolean; isArrowOrLure: boolean; crystallizable: boolean; canShowEnchant: boolean; equipSound: string; meshTextures: string[]; equipmentIcons: string[]; weight: number; crystalType: CrystalGrade_T; consumeType: ItemConsumeType_T; etcType: ItemEtcType_T; weaponType: number; handness: WeaponType; pAtk: number; mAtk: number; speed: number; soulshots: number; spiritshots: number; mpConsume: number; shieldPDef: number; shieldRate: number; avoidModify: number; armorType: ItemArmorType_T; bodyPart: number; pDef: number; mDef: number; mpBonus: number; };
export type SkillInfo_T = { name: string; description: string; icon: string; type: number; hpConsume: number; mpConsume: number; range: number; isToggle: boolean; isDebuff: boolean; isEnchanted: boolean; enchantName: string; enchantDescription: string; enchantSkillLevel: number; };
export type QuestInfo_T = { tag: number; id: number; progressId: number; title: string; progressTitle: string; description: string; itemIds: number[]; itemCounts: number[]; minLevel: number; maxLevel: number; classification: number; entityName: string; questX: number; questY: number; questZ: number; isHuntingTarget: boolean; showsProgressComplete: boolean; showsItemsComplete: boolean; startNpcId: number; entityX: number; entityY: number; entityZ: number; raceRestriction: string; shortDescription: string; searchZoneId?: number; };
export type RecipeInfo_T = { id: number; itemId: number; level: number; productId: number; count: number; mpCost: number; successRate: number; materials: [number, number][]; };
export type CreditPage_T = { id: number; html: string; image: string; time: number; align: number; };
export type HennaInfo_T = { dyeItemId: number; name: string; icon: string; addName: string; description: string; };
export type ZoneName_T = { id: number; color: number; sectorX: number; sectorY: number; top: number; bottom: number; name: string; };
export type ZoneNameMask_T = { width: number; height: number; pixels: Uint8Array; };
export type BitmapFontSource_T = { texture: string; glyph: string; };
export type GameStrings_T = { credits: CreditPage_T[]; petitionCategories: { titleId: number; link: string; }[]; trueFonts: Record<string, TrueFont_T>; bitmapFonts: { small: BitmapFontSource_T; large: BitmapFontSource_T; }; zoneNames: ZoneName_T[]; zoneNameMasks: Record<string, ZoneNameMask_T>; socialSounds: Record<number, { sound: string; volume: number; radius: number; }[]>; systemMessages: Record<number, string>; systemMessageColors: Record<number, number>; systemMessageGroups: Record<number, SystemMessageGroup_T>; systemMessageSounds: Record<number, string>; systemMessageVoices: Record<number, string>; sysStrings: Record<number, string>; serverNames: Record<number, string>; npcNames: Record<number, string>; staticObjectNames: Record<number, string>; npcPassiveSkills: Record<number, number[]>; npcHpShowable: Record<number, boolean>; npcTitles: Record<number, string>; npcTitleColors: Record<number, number>; obsceneWords: string[]; characterNameFilter: string[]; residences: Record<number, string>; residenceLocations: Record<number, string>; residenceDescriptions: Record<number, string>; quests: QuestInfo_T[]; recipes: RecipeInfo_T[]; hennas: Record<number, HennaInfo_T>; skillIcons: Record<number, string>; skillCastStyles: Record<string, number>; skillRecords: Record<string, NpcSkillAttack_T>; skillInfos: Record<string, SkillInfo_T>; actions: Record<number, { name: string, icon: string, type: number, category: ActionCategory_T, allowedNpcIds: number[], command: string, macroCommand: string, requiresMount: boolean }>; logonSpots: [number, number, number, number][]; classNames: Record<number, string>; skillNames: Record<number, string>; skillCommands: Record<string, number>; commands: Record<number, string>; itemNames: Record<number, string>; itemIcons: Record<number, string>; itemInfos: Record<number, ItemInfo_T>; symbols: Record<string, string>; };
export type PlayerSkillInfo_T = { id: number; level: number; name: string; animationCategory: string; hitTime: number; castRange: number; previewTarget?: "self"; };

export type DecodeCharacterSoundsAndEffectsMessage_T = { type: "decodeCharacterSoundsAndEffects"; requestId: number; settings: LoadSettings_T; charIndex: number; armor: ICharacterArmorSelection; equipment: ICharacterEquipment | null; };

export type DecodeCharacterEquipmentMessage_T = { type: "decodeCharacterEquipment"; requestId: number; settings: LoadSettings_T; charIndex: number; hairVariant: number; equipment: ICharacterEquipment; };

export type DecodeReducedModelsMessage_T = { type: "decodeReducedModels"; requestId: number; settings: LoadSettings_T; path: string; };

export type DecodeCharacterMessage_T = {
    type: "decodeCharacter";
    requestId: number;
    settings: LoadSettings_T;
    charIndex: number;
    faceVariant: number;
    hairVariant: number;
    hairColour: number;
    armor: ICharacterArmorSelection;
    equipment: ICharacterEquipment | null;
    includeSoundsAndEffects: boolean;
    includeAnimations: boolean;
};

export type DecodeSkeletalMeshMessage_T = {
    type: "decodeSkeletalMesh";
    requestId: number;
    settings: LoadSettings_T;
    packageName: string;
    meshName: string;
    scriptClassPath: string;
    texturePaths: string[];
    npcId: number | null;
    equipment: INpcEquipment | null;
    includeAnimations: boolean;
};

export type DecodeEffectTemplatesMessage_T = {
    type: "decodeEffectTemplates";
    requestId: number;
    settings: LoadSettings_T;
    classPaths: string[];
    soundPaths: string[];
    scriptClassPaths: string[];
    requiredSounds: boolean;
    staticMeshPaths?: string[];
};

export type CharGroupsMessage_T = { type: "charGroups"; requestId: number; settings: LoadSettings_T; names?: string[]; };
export type ResolveNpcMessage_T = { type: "resolveNpc"; requestId: number; selector: string | number; settings: LoadSettings_T; };
export type ListNpcsMessage_T = { type: "listNpcs"; requestId: number; settings: LoadSettings_T; };
export type ListPlayerSkillsMessage_T = { type: "listPlayerSkills"; requestId: number; includeAssetVariants?: boolean; };
export type GameStringsMessage_T = { type: "gameStrings"; requestId: number; settings: LoadSettings_T; };
export type MatineeScenesMessage_T = { type: "matineeScenes"; requestId: number; levelName: string; };
export type IntrinsicAlpha_T = boolean | "always"; // always: a projector reads the alpha of a texture without alpha flags
export type DecodeUITexturesMessage_T = { type: "decodeUITextures"; requestId: number; settings: LoadSettings_T; paths: string[]; useIntrinsicAlpha?: IntrinsicAlpha_T; };
export type PrecacheCharactersMessage_T = { type: "precacheCharacters"; requestId: number; settings: LoadSettings_T; charIndex: number; name: string; };
export type CharactersPrecachedMessage_T = { type: "charactersPrecached"; requestId: number; };
export type PrecacheNpcBundleMessage_T = { type: "precacheNpcBundle"; requestId: number; settings: LoadSettings_T; packageName: string; };
export type NpcBundlePrecachedMessage_T = { type: "npcBundlePrecached"; requestId: number; };
export type CharGroupsDecodedMessage_T = { type: "charGroupsDecoded"; requestId: number; groups: ICharacterGroup[]; };
export type NpcResolvedMessage_T = { type: "npcResolved"; requestId: number; npc: INpcDefinition; };
export type NpcsListedMessage_T = { type: "npcsListed"; requestId: number; npcs: INpcDefinition[]; };
export type PlayerSkillsListedMessage_T = { type: "playerSkillsListed"; requestId: number; skills: PlayerSkillInfo_T[]; };
export type GameStringsDecodedMessage_T = { type: "gameStringsDecoded"; requestId: number; strings: GameStrings_T; };
export type MatineeScenesDecodedMessage_T = { type: "matineeScenesDecoded"; requestId: number; scenes: MatineeScene_T[]; };
export type UITexturesDecodedMessage_T = { type: "uiTexturesDecoded"; requestId: number; textures: UITexture_T[]; };
export type MusicInfoMessage_T = { type: "musicInfo"; requestId: number; }
export type ClientConfigMessage_T = { type: "clientConfig"; requestId: number; settings: LoadSettings_T; }
export type ScriptLocalizationMessage_T = { type: "scriptLocalization"; requestId: number; scriptClassPath: string; }
export type BigHeadScalesMessage_T = { type: "bigHeadScales"; requestId: number; settings: LoadSettings_T; };
export type L2TextMessage_T = { type: "l2Text"; requestId: number; name: string; }
export type MemoryStatsMessage_T = { type: "memoryStats"; requestId: number; }
export type WorkerMemoryStats_T = { buffers: number; packages: number; };
export type LoadingProgressMessage_T = { type: "loadingProgress"; profile: { requestId: number, started: number, active: string, packages: LoadingPackage_T[], steps: Record<string, { ms: number, count: number }> } };

export type MainToWorkerMessage_T =
    | PackageDependenciesMessage_T
    | SectorPackagesMessage_T
    | PrecachePackageMessage_T
    | { type: "maintenance"; }
    | { type: "promoteSkill"; requestId: number; }
    | ForgetSharedTexturesMessage_T
    | ForgetSharedSoundsMessage_T
    | ConfirmSharedTexturesMessage_T
    | ConfirmSharedScriptMessage_T
    | InitMessage_T
    | DecodeMessage_T
    | PrecacheMessage_T
    | FreeMessage_T
    | DecodeEnvMessage_T
    | DecodeSkillMessage_T
    | DecodeVehicleMessage_T
    | DecodeItemMessage_T
    | DecodeCharacterMessage_T
    | DecodeCharacterSoundsAndEffectsMessage_T
    | DecodeCharacterEquipmentMessage_T
    | DecodeReducedModelsMessage_T
    | DecodeSkeletalMeshMessage_T
    | DecodeEffectTemplatesMessage_T
    | CharGroupsMessage_T
    | ResolveNpcMessage_T
    | ListNpcsMessage_T
    | ListPlayerSkillsMessage_T
    | GameStringsMessage_T
    | MatineeScenesMessage_T
    | DecodeUITexturesMessage_T
    | PrecacheCharactersMessage_T
    | PrecacheNpcBundleMessage_T
    | MusicInfoMessage_T
    | ClientConfigMessage_T
    | ScriptLocalizationMessage_T
    | BigHeadScalesMessage_T
    | L2TextMessage_T
    | MemoryStatsMessage_T;

export type ReadyMessage_T = { type: "ready"; decodeCacheVersion: number; }
export type InitErrorMessage_T = { type: "initError"; message: string; }
export type DecodedMessage_T = { type: "decoded"; requestId: number; buffer?: ArrayBuffer; library?: import("@l2js/engine").DecodeLibrary; }
export type SectorCacheMessage_T = { type: "sectorCache"; requestId: number; sectorName: string; fromCache: boolean; };
export type PrecacheResult_T = { cached: boolean, bytes: number };
export type PrecachedMessage_T = { type: "precached"; requestId: number; result: PrecacheResult_T; };

export type DecodeErrorMessage_T = {
    type: "decodeError";
    requestId: number;
    message: string;
    stack?: string; // worker-side stack for the main thread console
};

export type EnvDecodedMessage_T = {
    type: "envDecoded";
    requestId: number;
    info: any; // plain env decode info (UConfigEnv.getDecodeInfo)
};

export type MusicInfoDecodedMessage_T = {
    type: "musicInfoDecoded";
    requestId: number;
    music: Record<number, string[]>; // music id -> package paths
};

export type ClientConfig_T = { userConfig: UserConfig_T; warriorAnimations: Record<string, WarriorAnimations_T>; scriptLocalization: Map<string, Map<string, Map<string, string>>>; scriptLocalizationProperties: Map<string, Map<string, LocalizationProperty_T[]>>; scriptConfig: Map<string, Map<string, [string, string][]>>; };
export type ClientConfigDecodedMessage_T = { type: "clientConfigDecoded"; requestId: number; config: ClientConfig_T; };
export type ScriptLocalizationDecodedMessage_T = { type: "scriptLocalizationDecoded"; requestId: number; properties: LocalizationProperty_T[]; };
export type BigHeadScalesDecodedMessage_T = { type: "bigHeadScalesDecoded"; requestId: number; scales: Record<string, number>; };
export type L2TextDecodedMessage_T = { type: "l2TextDecoded"; requestId: number; text: string; };
export type MemoryStatsDecodedMessage_T = { type: "memoryStatsDecoded"; requestId: number; stats: WorkerMemoryStats_T; };

export type WorkerToMainMessage_T =
    | SectorPackagesReadyMessage_T
    | LoadingProgressMessage_T
    | SectorPackagesListedMessage_T
    | PackagePrecachedMessage_T
    | ReadyMessage_T
    | InitErrorMessage_T
    | DecodedMessage_T
    | SectorCacheMessage_T
    | PrecachedMessage_T
    | DecodeErrorMessage_T
    | EnvDecodedMessage_T
    | CharGroupsDecodedMessage_T
    | NpcResolvedMessage_T
    | NpcsListedMessage_T
    | PlayerSkillsListedMessage_T
    | GameStringsDecodedMessage_T
    | MatineeScenesDecodedMessage_T
    | UITexturesDecodedMessage_T
    | CharactersPrecachedMessage_T
    | NpcBundlePrecachedMessage_T
    | MusicInfoDecodedMessage_T
    | ClientConfigDecodedMessage_T
    | ScriptLocalizationDecodedMessage_T
    | BigHeadScalesDecodedMessage_T
    | L2TextDecodedMessage_T
    | MemoryStatsDecodedMessage_T;
