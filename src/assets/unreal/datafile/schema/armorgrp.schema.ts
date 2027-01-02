import type { ISchemaValue } from "./dat-schema";
import { UTF16ContainerType } from "./dat-container";

import { CHARACTER_ARMOR_GROUPS } from "../../contracts/pawn";

export { CHARACTER_ARMOR_GROUPS, CHARACTER_UNDERWEAR_SLOT, CHARACTER_BACK_SLOT, CHARACTER_FULL_ARMOR_SLOT, CHARACTER_ALLDRESS_SLOT, CHARACTER_HEAD_ARMOR_SLOTS, CHARACTER_ARMOR_SLOTS } from "@chronicle/assets/unreal/contracts/pawn";

export const SCHEMA_ARMORGRP_DAT: ISchemaValue[] = [
    { type: "uint32", name: "tag" },
    { type: "uint32", name: "id" },
    { type: "uint32", name: "drop_type" },
    { type: "uint32", name: "drop_anim_type" },
    { type: "uint32", name: "drop_radius" },
    { type: "uint32", name: "drop_height" },
    { type: "uint32", name: "unknown_0" },
    { type: "utf16", name: "drop_mesh_1" },
    { type: "utf16", name: "drop_mesh_2" },
    { type: "utf16", name: "drop_mesh_3" },
    { type: "utf16", name: "drop_texture_1" },
    { type: "utf16", name: "drop_texture_2" },
    { type: "utf16", name: "drop_texture_3" },
    { type: "utf16", name: "icon" },
    { type: "utf16", name: "icon_2" },
    { type: "utf16", name: "icon_3" },
    { type: "utf16", name: "icon_4" },
    { type: "utf16", name: "icon_5" },
    { type: "int32", name: "durability" },
    { type: "uint32", name: "weight" },
    { type: "uint32", name: "material" },
    { type: "uint32", name: "crystallizable" },
    { type: "uint32", name: "property_params" },
    { type: "uint32", name: "body_part" },
];

for (const group of Object.values(CHARACTER_ARMOR_GROUPS)) {
    SCHEMA_ARMORGRP_DAT.push({ type: new UTF16ContainerType(), name: `${group}_mesh` });
    SCHEMA_ARMORGRP_DAT.push({ type: new UTF16ContainerType(), name: `${group}_texture` });
    SCHEMA_ARMORGRP_DAT.push({ type: new UTF16ContainerType(), name: `${group}_additional_mesh` });
    SCHEMA_ARMORGRP_DAT.push({ type: new UTF16ContainerType(), name: `${group}_additional_texture` });
}

SCHEMA_ARMORGRP_DAT.push(
    { type: new UTF16ContainerType(), name: "reserved_mesh" },
    { type: new UTF16ContainerType(), name: "reserved_texture" },
    { type: new UTF16ContainerType(), name: "reserved_additional_mesh" },
    { type: new UTF16ContainerType(), name: "reserved_additional_texture" },
    { type: new UTF16ContainerType(), name: "npc_mesh" },
    { type: new UTF16ContainerType(), name: "npc_texture" },
    { type: "utf16", name: "attack_effect" },
    { type: new UTF16ContainerType(), name: "item_sound" },
    { type: "utf16", name: "drop_sound" },
    { type: "utf16", name: "equip_sound" },
    { type: new UTF16ContainerType(), name: "idle_sound" },
    { type: "uint32", name: "armor_type" },
    { type: "uint32", name: "crystal_type" },
    { type: "uint32", name: "avoid_modifier" },
    { type: "uint32", name: "physical_defence" },
    { type: "uint32", name: "magical_defence" },
    { type: "uint32", name: "mp_bonus" }
);

export default SCHEMA_ARMORGRP_DAT;
