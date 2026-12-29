import NCDetailStatusWnd from "@chronicle/nwindow/nc-detail-status-wnd";
import { PAGE_LAYOUT } from "@chronicle/nwindow/window-layout";
import NCFrameCtrl from "./nc-frame-ctrl";
import type NDomLayer from "./ndom";
import { GMCommand_T, type UserInfo_T, type GMViewCharacterInfo_T, type HennaStatus_T } from "@chronicle/network/game-packets";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";
import { maxChronicle } from "../chronicle-range";

const cacheCrestUrls = new WeakMap<CanvasImageSource, string>();

export function getCrestUrl(crest: CanvasImageSource) {
    if (!cacheCrestUrls.has(crest)) cacheCrestUrls.set(crest, (crest as HTMLCanvasElement).toDataURL());

    return cacheCrestUrls.get(crest);
}

export type GMClanInfo_T = { clanId: number, name: string, crestId: number };

export class NCGMDetailStatusPage extends NCDetailStatusWnd {
    declare protected castSpeedY: number; // The base constructor calls arrangeLabels before subclass field initialization.
    protected gmClan: GMClanInfo_T = null;
    protected crest: CanvasImageSource = null;

    public constructor(layer: NDomLayer, parent: HTMLElement) {
        super(layer, parent);
        layer.place(this.element, 0, PAGE_LAYOUT.gmY, PAGE_LAYOUT.width, PAGE_LAYOUT.height);
    }

    public setGMClan(info: GMClanInfo_T, crest: CanvasImageSource) {
        this.gmClan = info;
        this.crest = crest;
        this.paint();
    }
    @maxChronicle("C4")
    protected arrangeLabels(labels: number[][]): void { // C4 0x1008abc0 puts casting speed before speed.
        for (const label of labels)
            if (label[0] === SysString_T.CastingSpeed) label[2] = 178;
            else if (label[0] === SysString_T.Speed) label[2] = 193;
        this.castSpeedY = 177;
    }

    protected drawText(x: number, y: number, text: string, color: number = NWindowStyle.VALUE_COLOR, align: CanvasTextAlign = "left") {
        if (y === 25) return;
        if (x === 235 && y === 177) return;
        if (x === 235 && y === 192) y = this.castSpeedY ?? 193;

        super.drawText(x, y, text, color, align);
    }
    protected paint() {
        super.paint();
        if (this.status) this.paintGMInfo();
    }

    protected paintGMInfo() {
        const layer = this.layer, info = this.status as UserInfo_T & GMViewCharacterInfo_T;
        const clan = this.gmClan && this.gmClan.clanId === info.clanId ? this.gmClan : null;
        const x = layer.measureText(layer.getManager().getSysString(SysString_T.ClanBelongsTo)) + 20;

        if (clan) {
            if (this.crest) {
                const crest = layer.createWindow(x, 25, 16, 12, this.values);

                crest.style.background = `url(${getCrestUrl(this.crest)}) 0 -4px no-repeat`;
            }
            if (clan.name) super.drawText(x + (clan.crestId > 0 ? 20 : 0), 25, clan.name);
        } else super.drawText(x, 25, layer.getManager().getSysString(SysString_T.NoClan), NWindowStyle.DEFAULT_COLOR);

        const speeds = [info.swimRunSpd, info.swimWalkSpd, info.flyRunSpd, info.flyWalkSpd, info.runSpd, info.walkSpd].map(speed => Math.trunc(speed * info.moveMultiplier));
        const text = `${speeds[0]},${speeds[1]}/${speeds[2]},${speeds[3]}/${speeds[4]},${speeds[5]}`;

        super.drawText(235, 208, text, NWindowStyle.VALUE_COLOR, "right");
        super.drawText(235 - layer.measureText(text), 220, "Water/Air/Ground", NWindowStyle.MUTED_LABEL_COLOR);
    }
}

export class NCGMDetailStatusWnd {
    public static getTextures() { return [...NCFrameCtrl.getTextures(), ...NCDetailStatusWnd.getTextures()]; }
    public readonly element: HTMLDivElement;
    public readonly statusWnd: NCGMDetailStatusPage;
    public onRequest: (targetName: string, kind: GMCommand_T) => void = null;
    protected charName = "";

    public constructor(protected readonly layer: NDomLayer, parent: HTMLElement = layer.root) {
        this.element = layer.createWindow(0, 100, PAGE_LAYOUT.width, PAGE_LAYOUT.gmHeight, parent);
        this.element.hidden = true;
        this.element.tabIndex = -1;
        NCFrameCtrl.createDOM(layer, this.element, PAGE_LAYOUT.width, "", false, () => this.setVisible(false));
        this.statusWnd = this.createPage();
    }

    protected createPage() { return new NCGMDetailStatusPage(this.layer, this.element); }

    public placeOnScreen(_width: number, _height: number) { this.layer.place(this.element, 0, 100); }
    public isVisible() { return !this.element.hidden; }
    public setVisible(visible: boolean) {
        this.element.hidden = !visible;
        if (!visible && this.charName) {
            this.charName = "";
            this.statusWnd.setHenna(null);
        }
    }
    public setClan(info: GMClanInfo_T, crest: CanvasImageSource = null) { this.statusWnd.setGMClan(info, crest); }
    public setGMHenna(name: string, henna: HennaStatus_T) { // NCConsole 0x100712b5
        if (this.isVisible() && this.charName === name) this.statusWnd.setHenna(henna);
    }
    public setCharacterInfo(info: GMViewCharacterInfo_T) {
        if (this.charName && this.charName !== info.name) this.statusWnd.setHenna(null);
        this.charName = info.name;
        this.statusWnd.setStatus({ isHero: false, isNoble: false, ...info });
    }
    public toggle(targetName: string) {
        if (this.isVisible()) { this.setVisible(false); return; }

        if (this.onRequest) this.onRequest(targetName, GMCommand_T.Character);
        this.setVisible(true);
        this.layer.activate(this.element);
        this.element.focus();
    }
}

export default NCGMDetailStatusWnd;
