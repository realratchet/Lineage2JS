import type { PartyLootType_T } from "../../../network/game-packets";
import type { WindowKeyBindings_T } from "../../../game/window-key-bindings";

export type { LoadSettings_T } from "../decode-library-builder";
export type { IDynamicHairCollisionPlaneDecodeInfo, IDynamicHairCollisionSphereDecodeInfo, IDynamicHairActionDecodeInfo, IDynamicHairConfigDecodeInfo } from "../conf-files/un-conf-hair";
export type { EnvWind_T, ILNEnvSetupDecodeInfo, IL2NEnvDecodeInfo, PostProcessPreset_T } from "../conf-files/un-conf-env";
export type { LocalizationProperty_T } from "../conf-files/un-conf-localization";
export type { WarriorAnimations_T } from "../conf-files/un-conf-warrior";

export type ClippingRangeConfig_T = {
    staticMesh: number;
    staticMeshLod: number;
    pawn: number;
    terrain: number;
    actor: number;
    projector: number;
    antiPortal: number;
    pawnMin: number;
    pawnMax: number;
};

export type DisplayConfig_T = { brightness: number; contrast: number; gamma: number; };
export const SHADER_OPTIONS = { None: 0, "Glow Effect A": 1, "Glow Effect B": 2, "HDR Rendering A": 3, "HDR Rendering B": 4, "HDR Rendering C": 5 } as const;
export type SkillEffectLighting_T = "all" | "pawnOnly" | "none";
export const AMBIENT_OCCLUSION_OPTIONS = { Off: "off", "Half resolution": "half", "Full resolution": "full", GTAO: "gtao" } as const;
export type AmbientOcclusionMode_T = typeof AMBIENT_OCCLUSION_OPTIONS[keyof typeof AMBIENT_OCCLUSION_OPTIONS];

export function getAmbientOcclusionMode(value: unknown): AmbientOcclusionMode_T {
    if (value === true) return "half";
    if (value === false || value === undefined) return "off";
    if (value === "off" || value === "half" || value === "full" || value === "gtao") return value;

    throw new Error(`Invalid game option 'ambientOcclusion'.`);
}

export type GameConfig_T = { renderActorLimitOpt: number; antiAliasing: number; postProcessType: number; textureDetail: number; useTrilinear: boolean; renderDeco: boolean; pawnShadow: boolean; sortTransparent: boolean; staticMeshLod: boolean; ambientOcclusion: AmbientOcclusionMode_T; lightShafts: boolean; skillEffectLighting: SkillEffectLighting_T; useColorCursor: boolean; autoTrackingPawn: boolean; arrowMode: boolean; showZoneTitle: boolean; systemMsgWnd: boolean; systemMsgWndDamage: boolean; systemMsgWndExpendableItem: boolean; transparencyMode: boolean; partyLooting: PartyLootType_T; enterChatting: boolean; oldChatting: boolean; myName: boolean; npcName: boolean; groupName: boolean; pledgeMemberName: boolean; partyMemberName: boolean; otherPCName: boolean; };
export type ModifierKey_T = "ctrl" | "alt" | "shift";
export type GameOptions_T = GameConfig_T & { extendedShadows: boolean; invertMouseWheel: boolean; forceAttackKey: ModifierKey_T; fixedAttackKey: ModifierKey_T; corpseSelectKey: ModifierKey_T; windowKeyBindings: WindowKeyBindings_T; titleStatus: boolean; titleStatusCp: boolean; titleStatusHp: boolean; titleStatusMp: boolean; };
export type BackgroundAudio_T = "all" | "combat" | "notices" | "none";
export type AudioVolumeConfig_T = { soundVolume: number; musicVolume: number; wavVoiceVolume: number; oggVoiceVolume: number; };
export type AudioConfig_T = AudioVolumeConfig_T & { backgroundAudio: BackgroundAudio_T; };
export type ALAudioConfig_T = { channels: number; ambientVolume: number; rollOff: number; };
export type CharacterDisplayConfig_T = { name: boolean; dist: number; };
export type UserConfig_T = { audio: AudioVolumeConfig_T; alAudio: ALAudioConfig_T; characterDisplay: CharacterDisplayConfig_T; clippingRange: ClippingRangeConfig_T; display: DisplayConfig_T; game: GameConfig_T; cameraViewHeightAdjust: number; useAutoTrackingPawn: boolean; autoTrackingPawnSpeed: number; minZoomingDist: number; maxZoomingDist: number; fixedDefaultCamera: Record<string, number | number[]>; };
