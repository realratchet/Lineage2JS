import { getClassIcon, paintListColumn, paintListSelection } from "./nc-list-ctrl";
import type NDomLayer from "./ndom";
import SysString_T from "./sys-string";
import type { ClanMember_T } from "@chronicle/network/game-packets";

const TEX_PATH = "L2UI_CH3.BloodHoodWnd.";
const TEX_ON = `${TEX_PATH}BloodHood_Logon`;
const TEX_OFF = `${TEX_PATH}BloodHood_Logoff`;

export const CLAN_LIST = {
    back: `${TEX_PATH}BloodHood_Back`, textures: [TEX_ON, TEX_OFF], columns: [124, 32, 32, 52], hasClassColumn: true,
    labels: [SysString_T.Name, SysString_T.Level, SysString_T.ClassAbbreviation, SysString_T.ClanStatus]
};

export function paintClanColumn(layer: NDomLayer, parent: HTMLElement, width: number, text: string, state: string) { paintListColumn(layer, parent, width, text, state); }

export function paintClanBacks(layer: NDomLayer, parent: HTMLElement) {
    for (let visible = 1; visible < 8; visible += 2) layer.tile(parent, 0, visible * 17 - 1, 240, 17, 0, 0, 8, 15, "L2UI_CH3.Etc.textbackline");
}

export function paintClanSelection(layer: NDomLayer, parent: HTMLElement, visible: number) { paintListSelection(layer, parent, 240, visible * 17); }

export function paintClanCell(layer: NDomLayer, cell: HTMLElement, member: ClanMember_T, column: number, width: number) {
    if (column === 2 && member.classId > -1) layer.tile(cell, Math.trunc(width / 2) - 5, 1, 11, 11, 0, 0, 11, 11, getClassIcon(member.classId));
    else if (column === 3) layer.tile(cell, Math.trunc(width / 2) - 16, 1, 32, 11, 0, 0, 32, 11, member.isOnline ? TEX_ON : TEX_OFF);
}
