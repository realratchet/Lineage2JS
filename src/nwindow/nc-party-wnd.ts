import NCStatusWnd from "@chronicle/nwindow/nc-status-wnd";
import { NCPartyStatusWndBase, NCPartyWndBase } from "./nc-party-wnd-base";
import type NDomLayer from "./ndom";
import type { NDomButton_T } from "./ndom";
import type { TooltipInfo_T, TooltipSource_T } from "./nc-tooltip";
import { getClassGroup, getClassIcon } from "./nc-list-ctrl";
import SysString_T, { CLASS_NAME_OFFSET } from "./sys-string";
import NWindowStyle from "./nwindow-style";

export const TEX_FRAME = "L2UI_CH3.FrameCtrl.smallbar";
export const TEX_BACK = "L2UI_CH3.SmallWnd.SmallWindow_back";
const TEX_BUFF_BUTTON = "L2UI_CH3.PartyWnd.party_buffbutton";
const TEX_LEADER = "L2UI_CH3.PartyWnd.party_leadericon";
export const TEX_DEBUFF = "L2UI_CH3.PlayerStatusWnd.debuff";
export const arrBars = ["cpBar", "HpBar", "MpBar"].map(name => `L2UI_CH3.SmallWnd.${name}`);
export const arrBarBacks = ["CpBar_back", "HpBar_back", "MpBar_back"].map(name => `L2UI_CH3.SmallWnd.${name}`);
const arrLootNames = [SysString_T.FindersKeepers, SysString_T.Random, SysString_T.RandomIncludingSpoil, SysString_T.ByTurn, SysString_T.ByTurnIncludingSpoil];
export const MEMBER_HEIGHT = 46;
const arrClassRoles = [SysString_T.CloseRangeFighter, SysString_T.RemoteRangeFighter, SysString_T.DefensiveFighter, SysString_T.PartyAssistingFighter, SysString_T.AttackWizard, SysString_T.HealerWizard, SysString_T.SummonerRole, SysString_T.Fighter, SysString_T.Mystic];

export function fitCentered(layer: NDomLayer, text: string, width: number) { // NCItemTooltip mode 0 0x1004cb30: trailing characters give way to "..", exhausted index leaves "."
    const full = layer.measureText(text), overflow = Math.trunc(full - width);

    if (overflow <= 0) return text;

    const dots = layer.measureText("..");
    let length = text.length - 1;

    while (length >= 0 && full - dots - layer.measureText(text.slice(0, length)) <= overflow) length--;

    return length < 0 ? "." : `${text.slice(0, length)}..`;
}

export class NCPartyStatusWnd extends NCPartyStatusWndBase { // NCPartyStatusWnd: OnCreate 0x10114d80, paint 0x10115080, layout 0x1010dc00.
    protected readonly arrBack: HTMLDivElement[];
    protected readonly arrBarBacks: HTMLDivElement[];
    protected readonly arrBarFills: HTMLDivElement[];
    protected readonly name: HTMLDivElement;
    protected readonly leader: HTMLDivElement;
    protected readonly leaderTooltip: TooltipInfo_T = { title: "", lines: [], description: "" };
    protected readonly classIcon: HTMLDivElement;
    protected readonly effects: HTMLDivElement;

    public constructor(layer: NDomLayer, parent: HTMLElement) {
        super(layer, parent, MEMBER_HEIGHT);

        this.arrBack = [1, 2, 3].map(index => layer.tile(this.element, 0, 0, 0, 0, 0, 0, 16, MEMBER_HEIGHT, `${TEX_BACK}${index === 3 ? "3_ex" : index}`));
        this.arrBarBacks = arrBarBacks.map(texture => layer.tile(this.element, 4, 0, 0, 6, 0, 0, 8, 6, texture));
        this.arrBarFills = arrBars.map(texture => layer.tile(this.element, 4, 0, 0, 5, 0, 0, 8, 6, texture));
        this.name = layer.text(this.element, "", NWindowStyle.DEFAULT_COLOR, undefined, 0, 8);
        this.name.style.pointerEvents = "none";
        this.leader = layer.tile(this.element, 0, 8, 11, 11, 0, 0, 11, 11, TEX_LEADER);
        this.leader.hidden = true;
        layer.tooltip(this.element, this.leader, this.leaderTooltip, 0);
        this.classIcon = layer.tile(this.element, 4, 8, 11, 11, 0, 0, 11, 11, getClassIcon(0));
        layer.tooltip(this.element, this.classIcon, () => this.getClassTooltip(), 0);
        this.effects = layer.createWindow(0, 0, 0, 0, this.element);
        this.effects.style.pointerEvents = "none";
    }

    protected getClassTooltip(): string | TooltipInfo_T { // 0x1010dc00, 0x10074320
        const manager = this.layer.getManager(), classId = this.member.classId, group = getClassGroup(classId);

        return `${manager.getSysString(arrClassRoles[group % 9])} - ${manager.getSysString((classId < 88 ? SysString_T.HumanFighter : CLASS_NAME_OFFSET) + classId)}`;
    }

    public getIcon(id: number) {
        const skill = this.layer.getManager().strings.skillInfos[`${id}:1`];

        return skill && skill.icon;
    }

    protected isDebuff(id: number) {
        const skill = this.layer.getManager().strings.skillInfos[`${id}:1`];

        return !!(skill && skill.isDebuff);
    }

    public update(y: number, areEffectsVisible: boolean) {
        const layer = this.layer, manager = layer.getManager(), width = this.width, barWidth = width - 10, member = this.member;

        this.element.hidden = false;
        layer.place(this.element, 12, y, width, MEMBER_HEIGHT);
        layer.placeTile(this.arrBack[0], 0, 0, 16, MEMBER_HEIGHT, 0, 0, 16, MEMBER_HEIGHT, `${TEX_BACK}1`);
        layer.placeTile(this.arrBack[1], 16, 0, width - 32, MEMBER_HEIGHT, 0, 0, 16, MEMBER_HEIGHT, `${TEX_BACK}2`);
        layer.placeTile(this.arrBack[2], width - 16, 0, 19, MEMBER_HEIGHT, 0, 0, 19, MEMBER_HEIGHT, `${TEX_BACK}3_ex`);

        const values = [[member.curCp, member.maxCp], [member.curHp, member.maxHp], [member.curMp, member.maxMp]];

        for (let i = 0; i < 3; i++) {
            const [current, maximum] = values[i], fill = maximum ? Math.trunc(barWidth * Math.min(current, maximum) / maximum) : 0, rowY = 21 + i * 7;

            layer.placeTile(this.arrBarBacks[i], 4, rowY, barWidth, 6, 0, 0, 8, 6, arrBarBacks[i]);
            layer.placeTile(this.arrBarFills[i], 4, rowY, fill, 5, 0, 0, 8, 6, arrBars[i]);
        }

        const text = fitCentered(layer, member.name, width);

        layer.renderText(this.name, text, NWindowStyle.DEFAULT_COLOR);
        layer.place(this.name, Math.trunc(width * 0.5 - Math.trunc(layer.measureText(text) / 2)), 8);

        layer.setTile(this.classIcon, 11, 11, 0, 0, 11, 11, getClassIcon(member.classId));
        this.leader.hidden = member.objectId !== this.leaderId;
        if (!this.leader.hidden) layer.place(this.leader, Math.trunc(width * 0.5 - Math.trunc(layer.measureText(member.name) / 2) - 11), 8);
        this.leaderTooltip.title = this.lootType >= 0 && this.lootType < arrLootNames.length ? `${manager.getSysString(SysString_T.LootDist)} : ${manager.getSysString(arrLootNames[this.lootType])}` : "";

        this.effects.replaceChildren();
        if (!areEffectsVisible) return;

        const arrDebuffs: [number, number, string][] = [];

        for (let i = 0; i < Math.min(20, this.arrEffects.length); i++) {
            const id = this.arrEffects[i].id, icon = this.getIcon(id), x = Math.trunc(16 * (i % 10) + width + 1), iconY = i < 10 ? 5 : 21;

            if (this.isDebuff(id)) arrDebuffs.push([x, iconY, icon]);
            else if (icon && layer.hasTexture(icon)) layer.tile(this.effects, x, iconY, 16, 16, 0, 0, 32, 32, icon);
        }

        for (const [x, iconY, icon] of arrDebuffs) {
            if (icon && layer.hasTexture(icon)) layer.tile(this.effects, x, iconY, 16, 16, 0, 0, 32, 32, icon);
            layer.tile(this.effects, x, iconY, 16, 16, 0, 0, 26, 26, TEX_DEBUFF);
        }
    }
}

export class NCPartyWnd extends NCPartyWndBase<NCPartyStatusWnd> { // NCPartyWnd: NCConsole 0x10060fdc SetWindowRect(0, 152, 172, 46); OnCreate 0x10117530, relayout 0x10110820.
    public static getTextures(): string[] { return [...NCStatusWnd.getTextures(), `${TEX_BACK}1`, `${TEX_BACK}2`, `${TEX_BACK}3_ex`, TEX_BUFF_BUTTON, `${TEX_BUFF_BUTTON}_down`, TEX_LEADER, TEX_DEBUFF, ...arrBars, ...arrBarBacks]; }

    protected readonly button: NDomButton_T;
    protected areEffectsVisible = false;

    public constructor(layer: NDomLayer) {
        super(layer, MEMBER_HEIGHT);

        this.button = layer.button(this.element, 1, 7, 11, 13, TEX_BUFF_BUTTON, `${TEX_BUFF_BUTTON}_down`, null, null, () => this.toggleEffectIcons()); // 0x1010ded0
        layer.tooltip(this.element, this.button, this.getEffectTooltip(), 0);
        this.button.addEventListener("mousedown", event => { if (event.detail > 1) event.stopImmediatePropagation(); }, true);
        this.createSizeCtrl();
        this.update();
    }

    protected createMember() { return new NCPartyStatusWnd(this.layer, this.element); }
    protected toggleEffects() { this.areEffectsVisible = !this.areEffectsVisible; }
    protected getEffectTooltip(): TooltipSource_T { return this.layer.getManager().getSysString(SysString_T.IndicatorOfTheAbnormalStateOfAPartyMember); }

    public toggleEffectIcons() {
        this.toggleEffects();
        this.update();
    }

    protected async loadIcons(slot: NCPartyStatusWnd) {
        await this.layer.loadTextures([...new Set(slot.arrEffects.slice(0, 20).map(effect => slot.getIcon(effect.id)).filter(Boolean))]);
        this.update();
    }

    protected update() {
        const layer = this.layer, width = this.width, count = this.getCount(), height = MEMBER_HEIGHT * count;

        this.height = height;
        this.element.style.width = `${width}px`;
        this.element.style.height = `${height}px`;

        for (const frame of this.arrFrame) frame.hidden = count <= 0;
        if (count > 0) {
            layer.placeTile(this.arrFrame[0], 0, 0, 12, 8, 0, 0, 12, 8, `${TEX_FRAME}1`);
            layer.placeTile(this.arrFrame[1], 0, 8, 12, height - 16, 0, 0, 12, 8, `${TEX_FRAME}2`);
            layer.placeTile(this.arrFrame[2], 0, height - 8, 12, 8, 0, 0, 12, 8, `${TEX_FRAME}3`);
        }
        layer.place(this.grip, 0, 18, 12, Math.max(0, height - 18));
        if (this.sizeCtrl) layer.place(this.sizeCtrl, width - 10, 0, 10, height);

        let y = 0;

        for (const member of this.arrMembers) {
            member.setWidth(width - 12, this.sizeCtrl ? 10 : 0); // 0x1010daa0
            if (member.isEmpty()) { member.element.hidden = true; continue; }

            member.update(y, this.areEffectsVisible);
            y += MEMBER_HEIGHT;
        }
    }
}

export default NCPartyWnd;
