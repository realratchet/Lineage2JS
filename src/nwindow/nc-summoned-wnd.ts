import type NDomLayer from "./ndom";
import NCFrameCtrl from "./nc-frame-ctrl";
import NCPetWndBase, { PetTab_T } from "./nc-pet-wnd-base";
import { SUMMON_STYLE } from "@chronicle/nwindow/window-style";
import { SUMMON_LAYOUT } from "@chronicle/nwindow/window-layout";
import NCTooltip from "@chronicle/nwindow/nc-tooltip";
import { ActionCategory_T } from "@chronicle/assets/decode-worker/decode-protocol";
import { PetStatusType_T, type PetStatus_T } from "@chronicle/network/game-packets";
import type { InventoryWndView_T } from "./skin";
import SysString_T from "./sys-string";

const { header: TEX_HEADER, strip: arrStrip, panes: arrPanes, tab: TEX_TAB, tabSelected: TEX_TAB_SELECTED, tabOver: arrTabOver, folded: TEX_FOLDED, caption: TEX_CAPTION, outline: TEX_OUTLINE, pressed: TEX_PRESSED, bars: arrBars } = SUMMON_STYLE;

export class NCSummonedWnd extends NCPetWndBase {
    public static getTextures(): string[] {
        return [TEX_HEADER, ...arrStrip, ...arrPanes, TEX_TAB, TEX_TAB_SELECTED, ...arrTabOver, TEX_FOLDED, TEX_CAPTION, TEX_OUTLINE, TEX_PRESSED, "L2UI.NWindow.Number", ...arrBars, ...NCFrameCtrl.getTextures(), ...NCTooltip.getTextures()];
    }

    public constructor(layer: NDomLayer, inventory: InventoryWndView_T) {
        super(layer, inventory, { layout: SUMMON_LAYOUT, style: SUMMON_STYLE, title: SysString_T.SummonInterface, caption: SysString_T.Servitors, statusType: PetStatusType_T.Summon, category: ActionCategory_T.Summon });

        arrPanes.forEach((_path, index) => {
            this.createPane(index);
            this.createTab(index);
        });
        this.selectTab(PetTab_T.Information);
    }

    protected onHide() {
        this.resetSelection();
        this.actionGrid.replaceChildren();
        this.panes[PetTab_T.Actions].querySelectorAll(".ndom-tooltip").forEach(tooltip => tooltip.remove());
    }

    protected getBarWidth() { return 85; }

    protected paintBar(bar: HTMLDivElement, index: number, width: number) {
        const maximumWidth = this.getBarWidth(), overflow = index === 1 && width > maximumWidth, w = Math.min(width, maximumWidth), h = overflow ? 10 : 12;

        this.layer.place(bar, ...SUMMON_LAYOUT.bars[index] as [number, number], w, h);
        this.layer.setTile(bar, w, h, 0, 0, overflow ? 84 : 8, h, arrBars[index]);
    }

    protected paintStatus(info: PetStatus_T) {
        const maximumWidth = this.getBarWidth();
        const widths = [info.maxHp ? Math.trunc(Math.imul(info.curHp, maximumWidth) / info.maxHp) : 0, info.maxMp ? Math.trunc(Math.imul(info.curMp, maximumWidth) / info.maxMp) : 0];

        widths.forEach((width, index) => {
            const bar = this.bars[index];

            bar.hidden = width <= 0;
            if (!bar.hidden) this.paintBar(bar, index, width);
        });
        this.drawHeader(info);
    }
}

export default NCSummonedWnd;
