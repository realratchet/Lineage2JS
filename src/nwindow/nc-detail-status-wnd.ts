import type NDomLayer from "./ndom";
import { FontType_T } from "./nwindow-canvas";
import EXPERIENCE_TABLE from "@chronicle/game/experience";
import type { UserInfo_T, ClanInfo_T, HennaStatus_T } from "../network/game-packets";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

type Pledge_T = { name: string, crestId: number, crest: HTMLCanvasElement };
export type DetailStatus_T = Pick<UserInfo_T, "environment" | "swimRunSpd" | "swimWalkSpd" | "airRunSpd" | "airWalkSpd" | "name" | "title" | "classId" | "clanId" | "level" | "exp" | "sp" | "str" | "dex" | "con" | "int" | "wit" | "men" | "curHp" | "maxHp" | "curMp" | "maxMp" | "curCp" | "maxCp" | "curLoad" | "maxLoad" | "pAtk" | "pDef" | "accuracy" | "critical" | "atkSpd" | "mAtk" | "mDef" | "evasion" | "castSpd" | "runSpd" | "walkSpd" | "moveMultiplier" | "karma" | "pkKills" | "pvpKills" | "recommendations" | "recommendationsLeft" | "isHero" | "isNoble"> & { isRunning?: boolean };

const TEX_BACK = "L2UI_CH3.PlayerStatusWnd.myinfo_back";
const TEX_HP = "L2UI_CH3.PlayerStatusWnd.ps_hpbar";
const TEX_MP = "L2UI_CH3.PlayerStatusWnd.ps_mpbar";
const TEX_CP = "L2UI_CH3.PlayerStatusWnd.ps_cpbar";
const TEX_EXP = "L2UI_CH3.PlayerStatusWnd.ps_expbar";
const arrWeight = [1, 2, 3, 4, 5].map(index => `L2UI_CH3.PlayerStatusWnd.ps_weightBar${index}`);
const TEX_HERO = "L2UI_CH3.PlayerStatusWnd.myinfo_heroicon";
const TEX_NOBLE = "L2UI_CH3.PlayerStatusWnd.myinfo_nobleicon";
export const arrRankTextures = [TEX_HERO, TEX_NOBLE];
const TEX_NUMBER = "L2UI.NWindow.Number";
const VALUE_COLOR = NWindowStyle.VALUE_COLOR;
export const arrLabels = [[SysString_T.ClanNameLabel, 15, 25], [SysString_T.Level, 15, 46], [SysString_T.Combat, 22, 110], [SysString_T.PhysicalAttack, 16, 132], [SysString_T.PhysicalDefense, 16, 147], [SysString_T.Accuracy, 16, 162], [SysString_T.Critical, 16, 177], [SysString_T.AttackSpeed, 16, 192], [SysString_T.BasicStats, 22, 214], [SysString_T.MagicAttack, 137, 132], [SysString_T.MagicDefense, 137, 148], [SysString_T.Evasion, 137, 163], [SysString_T.Speed, 137, 178], [SysString_T.CastingSpeed, 137, 193], [SysString_T.Strength, 16, 236], [SysString_T.Dexterity, 96, 236], [SysString_T.Constitution, 177, 236], [SysString_T.Intelligence, 16, 252], [SysString_T.Wit, 96, 252], [SysString_T.Mentality, 177, 252], [SysString_T.SocialStats, 22, 273], [SysString_T.Karma, 16, 294], [SysString_T.PvPPK, 137, 294], [SysString_T.EvalScore, 16, 310], [SysString_T.RecRemaining, 137, 310]];

export class NCDetailStatusWnd { // C4 NWindow RVA 0x110c90 (paint), 0x10def0 (textures).
    public static getTextures() { return [TEX_BACK, TEX_HP, TEX_MP, TEX_CP, TEX_EXP, ...arrRankTextures, ...arrWeight, TEX_NUMBER]; }
    public readonly element: HTMLDivElement;
    public getPledge: (clanId: number) => Pledge_T = null;
    protected readonly pledgeCrest = document.createElement("canvas");
    protected readonly values: HTMLDivElement;
    protected readonly bars: HTMLDivElement[];
    protected readonly rank: HTMLDivElement = null;
    protected status: DetailStatus_T = null;
    protected clan: ClanInfo_T = null;
    protected henna: HennaStatus_T = null;

    public constructor(protected readonly layer: NDomLayer, parent: HTMLElement) {
        this.element = layer.createWindow(0, 66, 256, 335, parent);
        layer.tile(this.element, 0, 0, 256, 335, 0, 0, 256, 335, TEX_BACK);
        for (const [id, x, y] of this.getLabels()) {
            layer.text(this.element, layer.getManager().getSysString(id), [SysString_T.Combat, SysString_T.BasicStats, SysString_T.SocialStats].includes(id) ? NWindowStyle.DEFAULT_COLOR : NWindowStyle.MUTED_LABEL_COLOR, FontType_T.SMALL, x, y);
        }

        this.bars = [[35, 59, TEX_HP], [35, 73, TEX_MP], [156, 59, TEX_CP], [35, 87, TEX_EXP], [156, 73, arrWeight[0]]].map(([x, y, texture]) => layer.tile(this.element, x as number, y as number, 85, 12, 0, 0, 8, 12, texture as string));
        this.rank = this.createRank();
        this.bars.forEach(bar => bar.hidden = true);
        this.values = layer.createWindow(0, 0, 256, 335, this.element);
        this.values.style.pointerEvents = "none";
        this.pledgeCrest.width = 16;
        this.pledgeCrest.height = 12;
        this.pledgeCrest.style.position = "absolute";
        this.pledgeCrest.hidden = true;
        this.element.appendChild(this.pledgeCrest);
    }

    protected createRank() {
        const rank = this.layer.tile(this.element, 192, 40, 13, 15, 0, 0, 13, 15, TEX_HERO);

        rank.hidden = true;
        return rank;
    }

    public setStatus(status: DetailStatus_T) { this.status = status; this.paint(); }
    public setClan(clan: ClanInfo_T) { this.clan = clan; this.paint(); }
    public setHenna(henna: HennaStatus_T) { this.henna = henna; this.paint(); }

    protected drawText(x: number, y: number, text: string, color: number = VALUE_COLOR, align: CanvasTextAlign = "left") {
        const width = this.layer.measureText(text);

        if (align === "right") x -= width;
        if (align === "center") x -= Math.trunc(width / 2);
        this.layer.text(this.values, text, color, FontType_T.SMALL, Math.trunc(x), Math.trunc(y));
    }

    protected drawPledge() { // C4 NWindow 0x1008bc2e
        const layer = this.layer, x = layer.measureText(layer.getManager().getSysString(SysString_T.ClanBelongsTo)) + 20;
        const pledge = this.getPledge && this.status.clanId > 0 ? this.getPledge(this.status.clanId) : null, crest = pledge ? pledge.crest : null;

        this.pledgeCrest.hidden = !crest;
        if (crest) {
            const context = this.pledgeCrest.getContext("2d");

            layer.place(this.pledgeCrest, x, 25);
            context.clearRect(0, 0, 16, 12);
            context.drawImage(crest, 0, 4, 16, 12, 0, 0, 16, 12);
        }

        if (!pledge) this.drawText(x, 25, layer.getManager().getSysString(SysString_T.NoClan), NWindowStyle.DEFAULT_COLOR);
        else if (pledge.name) this.drawText(pledge.crestId > 0 ? x + 20 : x, 25, pledge.name);
    }

    protected getMoveSpeed() { // C4 0x10110c90
        const info = this.status;
        const [runSpeed, walkSpeed] = info.environment === 1 ? [info.swimRunSpd, info.swimWalkSpd] : info.environment === 2 ? [info.airRunSpd, info.airWalkSpd] : [info.runSpd, info.walkSpd];

        return info.isRunning ? runSpeed : walkSpeed;
    }

    protected drawGauges(exp: number, weight: number) {
        const info = this.status, layer = this.layer;
        const weightWidth = info.maxLoad ? Math.trunc(info.curLoad * 85 / info.maxLoad) : 0;
        const weightPercent = weightWidth > 0 ? Math.fround(weight * 100) : 0;
        const weightIndex = weight * 100 <= 50 ? 0 : weightPercent <= 66.6 ? 1 : weightPercent <= 80 ? 2 : weightPercent <= 100 ? 3 : 4;
        const arrValues = [info.maxHp ? info.curHp / info.maxHp : 0, info.maxMp ? info.curMp / info.maxMp : 0, info.maxCp ? info.curCp / info.maxCp : 0, exp, weight];
        const arrTextures = [TEX_HP, TEX_MP, TEX_CP, TEX_EXP, arrWeight[weightIndex]];

        this.bars.forEach((bar, index) => {
            const width = index === 4 ? weightWidth : Math.trunc(arrValues[index] * 85);
            const height = (index === 4 ? weightPercent > 100 : index < 3 && width > 85) ? 10 : 12;
            const drawWidth = index === 4 ? width : Math.min(width, 85);

            bar.hidden = width <= 0;
            if (bar.hidden) return;

            bar.style.width = `${drawWidth}px`;
            bar.style.height = `${height}px`;
            layer.setTile(bar, drawWidth, height, 0, 0, index === 4 ? width : 8, 12, arrTextures[index]);
        });
        if (this.rank) {
            this.rank.hidden = !info.isHero && !info.isNoble;
            if (!this.rank.hidden) layer.setTile(this.rank, 13, 15, 0, 0, 13, 15, info.isHero ? TEX_HERO : TEX_NOBLE);
        }

        for (const [x, y, current, maximum] of [[77, 61, info.curHp, info.maxHp], [77, 75, info.curMp, info.maxMp], [198, 61, info.curCp, info.maxCp]]) {
            layer.digits(this.values, "/", NWindowStyle.DEFAULT_COLOR, undefined, x - Math.trunc(layer.measureText("/") / 2), y);
            layer.digits(this.values, String(current), NWindowStyle.DEFAULT_COLOR, undefined, x - 10 - layer.measureText(String(current)), y);
            layer.digits(this.values, String(maximum), NWindowStyle.DEFAULT_COLOR, undefined, x + 6, y);
        }
        for (const [x, y, value] of [[77, 89, exp], [198, 75, weight]]) {
            const text = `${(y === 75 ? weightPercent : value * 100).toFixed(2)}%`;

            layer.digits(this.values, text, y === 89 ? NWindowStyle.LIGHT_GRAY_COLOR : NWindowStyle.DEFAULT_COLOR, undefined, x - Math.trunc(layer.measureText(text) / 2), y);
        }
        this.drawText(198, 88, String(info.sp), VALUE_COLOR, "center");
    }

    protected getLabels(): number[][] {
        const labels = arrLabels.map(label => [...label]);

        this.arrangeLabels(labels);
        return labels;
    }

    protected arrangeLabels(_labels: number[][]) {}

    protected paint() {
        const info = this.status;

        if (!info) return;

        const layer = this.layer;
        const levelStart = EXPERIENCE_TABLE[info.level], levelEnd = EXPERIENCE_TABLE[info.level + 1];

        if (levelEnd === undefined) throw new Error(`Level ${info.level} is outside the experience table.`);

        const exp = levelEnd ? (info.exp - levelStart) / (levelEnd - levelStart) : 0;
        const weight = info.maxLoad ? info.curLoad / info.maxLoad : 0;

        this.values.replaceChildren();
        this.drawGauges(exp, weight);

        let title = info.title, name = info.name;

        if (title && layer.measureText(title) + layer.measureText(name) > 220) {
            if (layer.measureText(title) > 109) title = `${title.slice(0, 9)}..`;
            if (layer.measureText(name) > 109) name = `${name.slice(0, 9)}..`;
        }
        const karmaColor = info.karma > 0 ? Math.min(255, Math.max(info.karma, Math.trunc(info.karma / 16) + 100)) : 0;

        if (title) this.drawText(15, 9, title, NWindowStyle.CHARACTER_TITLE_COLOR);
        this.drawText(title ? layer.measureText(title) + 21 : 15, 9, name, (NWindowStyle.RED_COLOR | (255 - karmaColor) << 8 | (255 - karmaColor)) >>> 0);
        this.drawPledge();
        this.drawText(35, 46, `${info.level} ${layer.getManager().getClassName(info.classId)}`);

        [info.pAtk, info.pDef, info.accuracy, info.critical, info.atkSpd].forEach((value, index) => this.drawText(114, 132 + index * 15, String(value), VALUE_COLOR, "right"));
        [info.mAtk, info.mDef, info.evasion, Math.trunc(this.getMoveSpeed() * info.moveMultiplier), info.castSpd].forEach((value, index) => this.drawText(235, 132 + index * 15, String(value), VALUE_COLOR, "right"));
        [info.str, info.dex, info.con, info.int, info.wit, info.men].forEach((value, index) => {
            const modifier = this.henna ? this.henna.stats[[1, 4, 2, 0, 5, 3][index]] : 0;
            const text = modifier > 0 ? `${value} (+${modifier})` : modifier < 0 ? `${value}(${modifier})` : String(value);

            this.drawText([65, 148, 229][index % 3], index < 3 ? 236 : 252, text, VALUE_COLOR, "center");
        });
        this.drawText(114, 294, `${info.karma}${info.karma >= 999999 ? "+" : ""}`, VALUE_COLOR, "right");
        this.drawText(235, 294, `${info.pvpKills} / ${info.pkKills}`, VALUE_COLOR, "right");
        this.drawText(114, 310, String(info.recommendations), VALUE_COLOR, "right");
        this.drawText(235, 310, String(info.recommendationsLeft), VALUE_COLOR, "right");
    }
}

export default NCDetailStatusWnd;
