export type { INpcDefinition, INpcEnterEvent, NpcSkillAttack_T, NpcSkillSound_T, NpcSkillEffectAction_T, NpcSkillEffectPhase_T, NpcSkillAttachOn_T, ICharacterGroup, ICharacterArmorOption, ICharacterArmorOptions, ICharacterArmorSelection, IPawnSoundSetDecodeInfo, IPawnSoundsDecodeInfo, ICharacterEquipment, IWeaponEnchantMesh, IWeaponEnchantEffect, IPawnEquipmentDecodeInfo, INpcBowDecodeInfo, INpcEquipment } from "../un-pawn";

export enum PawnMeshType_T {
    MFighter,
    FFighter,
    MDarkElf,
    FDarkElf,
    MDwarf,
    FDwarf,
    MElf,
    FElf,
    MMagic,
    FMagic,
    MOrc,
    FOrc,
    MShaman,
    FShaman
}

export enum WeaponType {
    WT_HAND,
    WT_1HS,
    WT_2HS,
    WT_DUAL,
    WT_POLE,
    WT_BOW,
    WT_THROW,
    WT_DUALFIST
}

export enum RideType_T {
    RD_NONE,
    RD_STRIDER,
    RD_WYVERN
}

// Retail Pawn.NActionList omits the editor leak's NACT_SKILLINPUTWAIT.
export enum NActionList_T {
    NACT_NONE,
    NACT_MELLEATTACK,
    NACT_BOWATTACK,
    NACT_PICITEM,
    NACT_CHANGEITEM,
    NACT_SKILLUSE,
    NACT_THROWATTACK,
    NACT_SHOTATTACK,
    NACT_PRIVATESTORE,
    NACT_OBSERVING
}

export enum PMoveType_T { PMT_SLOW, PMT_FAST }

export const CHARACTER_ARMOR_GROUPS: Record<string, string> = { mfighter: "m_human_fighter", ffighter: "f_human_fighter", mdarkelf: "m_dark_elf", fdarkelf: "f_dark_elf", mdwarf: "m_dwarf", fdwarf: "f_dwarf", melf: "m_elf", felf: "f_elf", mmagic: "m_human_mystic", fmagic: "f_human_mystic", morc: "m_orc_fighter", forc: "f_orc_fighter", mshaman: "m_orc_mystic", fshaman: "f_orc_mystic" };
export const CHARACTER_UNDERWEAR_SLOT = 0;
export const CHARACTER_BACK_SLOT = 13;
export const CHARACTER_FULL_ARMOR_SLOT = 15;
export const CHARACTER_ALLDRESS_SLOT = 17;
export const CHARACTER_HEAD_ARMOR_SLOTS = [6, 16];
export const CHARACTER_ARMOR_SLOTS = { chest: [10, CHARACTER_FULL_ARMOR_SLOT, CHARACTER_ALLDRESS_SLOT], legs: [11], gloves: [9], boots: [12] };
