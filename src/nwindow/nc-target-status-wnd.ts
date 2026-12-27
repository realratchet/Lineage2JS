import NCTooltip from "@chronicle/nwindow/nc-tooltip";
import NCStatusWnd, { fitName } from "@chronicle/nwindow/nc-status-wnd";
import type NDomLayer from "./ndom";
import type { NDomButton_T } from "./ndom";
import NWindowStyle from "./nwindow-style";
import SysString_T from "./sys-string";

const TEX_BACK1 = "L2UI_CH3.SmallWnd.SmallWindow_Back1";
const TEX_BACK2 = "L2UI_CH3.SmallWnd.SmallWindow_Back2";
const TEX_BACK3 = "L2UI_CH3.SmallWnd.SmallWindow_Back3_ex";
const TEX_EX_BACK1 = "L2UI_CH3.SmallWnd.SmallWindow2_Back1";
const TEX_EX_BACK2 = "L2UI_CH3.SmallWnd.SmallWindow2_Back2";
const TEX_EX_BACK3 = "L2UI_CH3.SmallWnd.SmallWindow2_Back3_ex";
const TEX_HPBAR = "L2UI_CH3.SmallWnd.HpBar";
const TEX_HPBAR_BACK = "L2UI_CH3.SmallWnd.HpBar_back";
const TEX_MPBAR = "L2UI_CH3.SmallWnd.MpBar";
const TEX_MPBAR_BACK = "L2UI_CH3.SmallWnd.MpBar_back";
const TEX_CLOSE = "L2UI_CH3.FrameCtrl.FrameCloseBtn";
const TEX_CLOSE_DOWN = "L2UI_CH3.FrameCtrl.FrameCloseOnBtn";
const TEX_INFO = "L2UI_CH3.TargetWnd.Target_InfoButton";
const TEX_INFO_DOWN = "L2UI_CH3.TargetWnd.Target_InfoButton_Down";
const HEIGHT_COLLAPSED = 46;
export const HEIGHT_EXPANDED = 76;
const NAME_COLOR = NWindowStyle.DEFAULT_COLOR;

export type TargetStatus_T = {
    npcId: number, name: string, curHp: number, maxHp: number, curMp: number, maxMp: number, showHp: boolean, showMp: boolean, levelDifference: number,
    isPlayer?: boolean, clanId?: number, clanName?: string, allyName?: string, clanCrest?: HTMLCanvasElement, allyCrest?: HTMLCanvasElement
};

export function getConColor(difference: number): number { // 0x101136cd-0x1011371e, keyed by MyTargetSelected's level difference.
    if (difference <= -9) return NWindowStyle.RED_COLOR;
    if (difference <= -6) return NWindowStyle.CON_LIGHT_RED_COLOR;
    if (difference <= -3) return NWindowStyle.CON_LIGHT_YELLOW_COLOR;
    if (difference <= 2) return NWindowStyle.DEFAULT_COLOR;
    if (difference <= 5) return NWindowStyle.CON_LIGHT_GREEN_COLOR;
    if (difference <= 8) return NWindowStyle.CON_LIGHT_BLUE_COLOR;

    return NWindowStyle.BLUE_COLOR;
}

function barWidth(current: number, maximum: number, width: number) { return maximum ? Math.min(Math.trunc(width * current / maximum), width) : 0; }

export class NCTargetStatusWnd extends NCStatusWnd { // NCTargetStatusWnd: NCConsole 0x10060e45 SetWindowRect(parentW/2 - 86, 0, 172, 46); paint 0x101132a0.
    public static getTextures(): string[] { return [...NCStatusWnd.getTextures(), TEX_BACK1, TEX_BACK2, TEX_BACK3, TEX_EX_BACK1, TEX_EX_BACK2, TEX_EX_BACK3, TEX_HPBAR, TEX_HPBAR_BACK, TEX_MPBAR, TEX_MPBAR_BACK, TEX_CLOSE, TEX_CLOSE_DOWN, `?${TEX_CLOSE}_over`, TEX_INFO, TEX_INFO_DOWN]; }

    protected readonly arrBars: HTMLDivElement[];
    protected readonly skills: HTMLDivElement;
    protected readonly pledgeInfo: HTMLDivElement;
    protected readonly pledgeNames: HTMLDivElement[];
    protected readonly pledgeCrests: HTMLCanvasElement[];
    protected readonly infoButton: NDomButton_T;
    protected readonly closeButton: NDomButton_T;
    protected readonly tooltip = new NCTooltip();
    protected readonly skillTooltipMinimumWidth: number = 144;
    protected hoveredTooltip: HTMLDivElement = null;
    protected target: TargetStatus_T = null;
    protected isExpanded = false;

    public onClose: () => void = null;

    public constructor(layer: NDomLayer) {
        super(layer, "TargetStatusWnd", 0, 0, HEIGHT_COLLAPSED, 19);

        this.arrBars = [TEX_HPBAR_BACK, TEX_HPBAR, TEX_MPBAR_BACK, TEX_MPBAR].map(texture => layer.tile(this.element, 16, 0, 0, 6, 0, 0, 8, 6, texture));
        this.skills = layer.createWindow(0, 0, 0, HEIGHT_EXPANDED, this.element);
        this.skills.style.pointerEvents = "none";
        this.createSizeCtrl(0, 3);
        this.closeButton = layer.button(this.element, 0, 6, 15, 15, TEX_CLOSE, TEX_CLOSE_DOWN, null, null, () => { if (this.onClose) this.onClose(); });
        this.infoButton = layer.button(this.element, 1, 6, 11, 13, TEX_INFO, TEX_INFO, TEX_INFO, null, () => this.toggleExpanded());

        const manager = layer.getManager();

        this.pledgeInfo = layer.createWindow(0, 0, this.width, HEIGHT_EXPANDED, this.element);
        this.pledgeInfo.style.pointerEvents = "none";
        this.sizeCtrl.before(this.pledgeInfo);
        layer.text(this.pledgeInfo, manager.getSysString(SysString_T.HeroClan), NWindowStyle.MUTED_LABEL_COLOR, undefined, 20, 43);
        layer.text(this.pledgeInfo, manager.getSysString(SysString_T.Ally), NWindowStyle.MUTED_LABEL_COLOR, undefined, 20, 59);
        this.pledgeNames = [43, 59].map(y => layer.text(this.pledgeInfo, "", NWindowStyle.VALUE_COLOR, undefined, 45, y));
        this.pledgeCrests = [0, 1].map(index => {
            const canvas = document.createElement("canvas");

            canvas.width = index ? 8 : 16;
            canvas.height = 12;
            canvas.style.position = "absolute";
            layer.place(canvas, index ? 53 : 45, 43 + index * 16);
            this.pledgeInfo.appendChild(canvas);
            return canvas;
        });
        this.update();
    }

    public placeOnScreen(screenWidth: number) {
        this.layer.place(this.element, Math.trunc(screenWidth * 0.5 - 86), 0);
        this.restoreWidth();
    }

    protected getBarWidth() { return this.width - 22; }

    protected getSkills(npcId: number) { return (this.layer.getManager().strings.npcPassiveSkills[npcId] || []).map(id => `${id}:1`); }

    protected async loadIcons() {
        if (!this.target) return;

        const strings = this.layer.getManager().strings, skills = this.getSkills(this.target.npcId);
        const icons = skills.map(key => strings.skillInfos[key]).filter(skill => skill && skill.icon).map(skill => skill.icon);

        await this.layer.loadTextures(icons);
        this.updateSkills();
    }

    protected toggleExpanded() { // 0x1010d640 swaps the info button textures and toggles between 46 and 76 px.
        const texture = this.isExpanded ? TEX_INFO : TEX_INFO_DOWN;

        this.isExpanded = !this.isExpanded;
        this.infoButton.setTextures(texture, texture, texture);
        this.update();
        this.updateSkills();
    }

    public setTarget(target: TargetStatus_T) {
        const previousNpcId = this.target ? this.target.npcId : 0;

        this.target = target;
        if (target?.npcId && target.npcId !== previousNpcId) void this.loadIcons();
        this.setVisible(!!target);
        this.update();
        if (!target || target.npcId !== previousNpcId) this.updateSkills();
    }

    protected update() {
        const layer = this.layer;
        const target = this.target;
        const W = this.width;
        const H = this.isExpanded ? HEIGHT_EXPANDED : HEIGHT_COLLAPSED;
        const barW = this.getBarWidth();
        const [hpBack, hp, mpBack, mp] = this.arrBars;

        this.layoutFrame(H, this.isExpanded ? [TEX_EX_BACK1, TEX_EX_BACK2, TEX_EX_BACK3] : [TEX_BACK1, TEX_BACK2, TEX_BACK3], H);
        layer.place(this.closeButton, W - 19, 6);

        for (const bar of this.arrBars) bar.hidden = true;
        this.setName(target ? target.name : "", target && target.showHp ? getConColor(target.levelDifference) : NAME_COLOR, 12, 9, W - 30, true);
        this.pledgeInfo.hidden = !this.isExpanded || !target?.isPlayer;
        if (!this.pledgeInfo.hidden) this.updatePledgeInfo();

        if (!target) return;

        if (target.showHp) {
            layer.placeTile(hpBack, 16, 26, barW, 6, 0, 0, 8, 6, TEX_HPBAR_BACK);
            layer.placeTile(hp, 16, 26, barWidth(target.curHp, target.maxHp, barW), 6, 0, 0, 8, 6, TEX_HPBAR);

            if (target.showMp) {
                layer.placeTile(mpBack, 16, 33, barW, 6, 0, 0, 8, 6, TEX_MPBAR_BACK);
                layer.placeTile(mp, 16, 33, barWidth(target.curMp, target.maxMp, barW), 6, 0, 0, 8, 6, TEX_MPBAR);
            }
        }
    }

    protected getClanColor(target: TargetStatus_T) { return target.clanName ? NWindowStyle.VALUE_COLOR : NWindowStyle.GRAY_COLOR; }
    protected getClanName(target: TargetStatus_T) { return target.clanName ?? this.layer.getManager().getSysString(SysString_T.NoClan); }

    protected updatePledgeInfo() { // NCTargetStatusWnd::OnPaint C4 0x101138d6.
        const { target, layer } = this, manager = layer.getManager();
        const names = [this.getClanName(target), target.allyName || manager.getSysString(SysString_T.NoAlliance)];
        const crests = [target.clanCrest, target.allyCrest];
        const colors = [this.getClanColor(target), target.allyName ? NWindowStyle.VALUE_COLOR : NWindowStyle.GRAY_COLOR];

        this.pledgeCrests.forEach((canvas, index) => {
            const crest = crests[index], context = canvas.getContext("2d", { willReadFrequently: true }), x = crest ? 63 : 45;

            context.clearRect(0, 0, canvas.width, canvas.height);
            canvas.hidden = !crest;
            if (crest) context.drawImage(crest, 0, 4, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
            layer.renderText(this.pledgeNames[index], fitName(layer, names[index], this.width - 6 - x), colors[index]);
            layer.place(this.pledgeNames[index], x, 43 + index * 16);
        });
    }

    protected hideTooltip() {
        if (this.hoveredTooltip) this.hoveredTooltip.remove();
        this.hoveredTooltip = null;
    }

    protected updateSkills() {
        const layer = this.layer;
        const strings = layer.getManager().strings;
        const target = this.target;

        this.skills.replaceChildren();
        this.hideTooltip();

        if (!target?.npcId || !this.isExpanded) return;

        this.getSkills(target.npcId).forEach((key, index) => {
            const skill = strings.skillInfos[key];

            if (!skill || !skill.icon || !layer.hasTexture(skill.icon)) return;

            const x = 18 + 18 * (index % 8), y = 40 + 18 * Math.floor(index / 8);
            const icon = layer.tile(this.skills, x, y, 15, 15, 0, 0, 32, 32, skill.icon);

            icon.style.pointerEvents = "auto";
            icon.addEventListener("mouseenter", () => {
                this.hideTooltip();
                this.hoveredTooltip = this.tooltip.createDOM(layer, this.element, parseFloat(this.element.style.left) + x, parseFloat(this.element.style.top) + y, { title: skill.name, lines: [], description: skill.description, minimumWidth: this.skillTooltipMinimumWidth });
            });
            icon.addEventListener("mouseleave", () => this.hideTooltip());
        });
    }
}

export default NCTargetStatusWnd;
