import { UserRelation_T } from "@chronicle/network/game-packets";
import type { Nameplate_T } from "./nconsole-wnd";

const PREFIX = "l2ui_ch3.Pledge.";
const arrWarMarks = [[`${PREFIX}war_single`], [`${PREFIX}war_double`]];
const arrAllyMarks = createMarks("blue");
const arrEnemyMarks = createMarks("red");

export const RELATION_TEXTURES = [...arrWarMarks.flat(), ...arrAllyMarks.flat(), ...arrEnemyMarks.flat()];

function createMarks(color: string) { return [[`${PREFIX}${color}shield`], [`${PREFIX}${color}shield`, `${PREFIX}${color}leader`], [`${PREFIX}${color}sword`], [`${PREFIX}${color}sword`, `${PREFIX}${color}attleader`]]; }

function getOwnMarks(relation: number, arrMarks: string[][]) {
    if (!(relation & UserRelation_T.OwnSiege)) return null;

    return arrMarks[(relation & UserRelation_T.OwnAttacker ? 2 : 0) + (relation & UserRelation_T.OwnLeader ? 1 : 0)];
}

export function getRelationMarks(plate: Nameplate_T): string[] { // DrawTargetName 0x10549738..0x10549cfb, C4 0x1051df34..0x1051e3a9.
    const relation = plate.relation;

    if (plate.isSelf) return getOwnMarks(relation, arrAllyMarks);

    if (relation & (UserRelation_T.Ally | UserRelation_T.Enemy)) {
        if (!(relation & UserRelation_T.Siege)) return null;

        return (relation & UserRelation_T.Ally ? arrAllyMarks : arrEnemyMarks)[(relation & UserRelation_T.Attacker ? 2 : 0) + (relation & UserRelation_T.Leader ? 1 : 0)];
    }

    if (!(relation & UserRelation_T.War)) return null;

    return arrWarMarks[relation & UserRelation_T.MutualWar ? 1 : 0];
}
