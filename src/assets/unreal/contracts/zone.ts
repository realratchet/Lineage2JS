export type { IInfo, IZoneDecodeInfo, ISkyZoneDecodeInfo, ISectorDecodeInfo, IZoneFogInfo, IBaseZoneDecodeInfo } from "../un-zone-info";
export type { IBSPNodeCollisionInfo_T, IBSPNodeDecodeInfo_T, BSPBrushPolygonDecodeInfo_T } from "../bsp/un-bsp-node";
export type { IBSPLeafDecodeInfo_T } from "../un-leaf";
export type { IL2FogInfoDecodeInfo } from "../un-fog-info";
export type { IBSPZoneDecodeInfo_T } from "../un-zone-properties";
export type { IBSPSectionDecodeInfo_T } from "../model/un-model";
export type { AntiPortalDecodeInfo_T } from "../un-anti-portal-actor";

export enum PolyFlags_T {
    // Regular in-game flags.
    PF_Invisible = 0x00000001,	// Poly is invisible.
    PF_Masked = 0x00000002,	// Poly should be drawn masked.
    PF_Translucent = 0x00000004,	// Poly is transparent.
    PF_NotSolid = 0x00000008,	// Poly is not solid, doesn't block.
    PF_Environment = 0x00000010,	// Poly should be drawn environment mapped.
    PF_Semisolid = 0x00000020,	// Poly is semi-solid = collision solid, Csg nonsolid.
    PF_Modulated = 0x00000040,	// Modulation transparency.
    PF_FakeBackdrop = 0x00000080,	// Poly looks exactly like backdrop. (skybox)
    PF_TwoSided = 0x00000100,	// Poly is visible from both sides.
    PF_NoSmooth = 0x00000800,	// Don't smooth textures.
    PF_AlphaTexture = 0x00001000,	// Honor texture alpha (reuse BigWavy and SpecialPoly flags)
    PF_Flat = 0x00004000,	// Flat surface.
    PF_NoMerge = 0x00010000,	// Don't merge poly's nodes before lighting when rendering.
    PF_NoZTest = 0x00020000,	// Don't test Z buffer
    PF_Additive = 0x00040000,	// sjs - additive blending, (Aliases PF_DirtyShadows).
    PF_SpecialLit = 0x00100000,	// Only speciallit lights apply to this poly.
    PF_Wireframe = 0x00200000,	// Render as wireframe
    PF_Unlit = 0x00400000,	// Unlit.
    PF_Portal = 0x04000000,	// Portal between iZones.
    PF_AntiPortal = 0x08000000,	// Antiportal
    PF_Mirrored = 0x20000000,   // Mirrored BSP surface.

    // Editor flags.
    PF_Memorized = 0x01000000,	// Editor: Poly is remembered.
    PF_Selected = 0x02000000,	// Editor: Poly is selected.
    PF_Subtractive = 0x20000000,	// sjs - subtractive blending
    PF_FlatShaded = 0x40000000,	// FPoly has been split by SplitPolyWithPlane.

    // Unused flags.
    PF_Unused0 = 0x00000200,
    PF_Unused1 = 0x00000400,
    PF_Unused2 = 0x00002000,
    PF_Unused3 = 0x00008000,
    PF_Unused4 = 0x00040000,
    PF_Unused5 = 0x00080000,

    // Internal.
    PF_EdProcessed = 0x40000000,	// FPoly was already processed in editorBuildFPolys.
    PF_EdCut = 0x80000000,	// FPoly has been split by SplitPolyWithPlane.
    PF_Occlude = 0x80000000,	// Occludes even if PF_NoOcclude.

    // Combinations of flags.
    PF_NoOcclude = PF_Masked | PF_Translucent | PF_Invisible | PF_Modulated | PF_AlphaTexture,
    PF_NoEdit = PF_Memorized | PF_Selected | PF_EdProcessed | PF_NoMerge | PF_EdCut,
    PF_NoImport = PF_NoEdit | PF_NoMerge | PF_Memorized | PF_Selected | PF_EdProcessed | PF_EdCut,
    PF_AddLast = PF_Semisolid | PF_NotSolid,
    PF_NoAddToBSP = PF_EdCut | PF_EdProcessed | PF_Selected | PF_Memorized,
    PF_NoShadows = PF_Unlit | PF_Invisible | PF_Environment | PF_FakeBackdrop
};
