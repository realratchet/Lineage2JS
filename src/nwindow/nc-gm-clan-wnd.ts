import NCClanWnd from "./c4/clan-wnd";
import { PAGE_LAYOUT } from "@chronicle/nwindow/window-layout";
import NCFrameCtrl from "./nc-frame-ctrl";
import type NDomLayer from "./ndom";
import { GMCommand_T, type ClanInfo_T, type ClanMember_T, type GMViewPledgeInfo_T, type UserInfo_T } from "@chronicle/network/game-packets";
import type { GameStrings_T } from "@chronicle/assets/decode-worker/decode-protocol";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

export class NCGMClanPage extends NCClanWnd {
    public constructor(layer: NDomLayer, parent: HTMLElement) {
        super(layer, parent);
        layer.place(this.element, 0, PAGE_LAYOUT.gmY, PAGE_LAYOUT.width, PAGE_LAYOUT.height);
        this.element.dataset.window = "gm-clan-page";
        this.buttons[5].setLabel(this.strings.sysStrings[SysString_T.ViewRights]);
        this.updateEnabled();
    }

    public setStrings(strings: GameStrings_T) {
        super.setStrings(strings);
        this.buttons[5].setLabel(strings.sysStrings[SysString_T.ViewRights]);
    }

    public setClan(clan: ClanInfo_T) {
        const previous = this.clan;

        super.setClan({ ...clan, name: clan.name || (previous ? previous.name : ""), leaderName: clan.leaderName || (previous ? previous.leaderName : "") });
    }

    protected updateEnabled() {
        super.updateEnabled();
        [0, 1, 2, 3, 4, 6, 7, 8, 9, 10].forEach(index => {
            this.enabled[index] = false;
            this.buttons[index].setEnabled(false);
            this.buttons[index].setAttribute("aria-disabled", "true");
        });
    }

    protected paintHeader() {
        const layer = this.layer, strings = this.strings.sysStrings, clan = this.clan, parent = this.header;

        parent.replaceChildren();
        if (clan && clan.name) layer.text(parent, clan.name, NWindowStyle.VALUE_COLOR, undefined, 19, 10);
        layer.text(parent, strings[SysString_T.ClanLeader], NWindowStyle.MUTED_LABEL_COLOR, undefined, 19, 26);
        if (clan && clan.leaderName) layer.text(parent, clan.leaderName, NWindowStyle.VALUE_COLOR, undefined, 61, 26);
        layer.text(parent, strings[SysString_T.Level], NWindowStyle.MUTED_LABEL_COLOR, undefined, 192, 26);
        layer.text(parent, String(clan ? clan.level : 0), NWindowStyle.VALUE_COLOR, undefined, 208, 26);
        layer.text(parent, strings[SysString_T.Base], NWindowStyle.MUTED_LABEL_COLOR, undefined, 19, 42);
        if (!clan) return;

        if (clan.hasCastle) {
            layer.text(parent, strings[SysString_T.CastleExists], NWindowStyle.VALUE_COLOR, undefined, 61, 42);
            if (clan.hasHideout) layer.text(parent, strings[SysString_T.HideoutExists], NWindowStyle.VALUE_COLOR, undefined, 63 + layer.measureText(strings[SysString_T.CastleExists]), 42);
        } else if (clan.hasHideout) layer.text(parent, strings[SysString_T.HideoutExists], NWindowStyle.VALUE_COLOR, undefined, 61, 42);
    }
}

export class NCGMClanWnd {
    public static getTextures() { return [...NCFrameCtrl.getTextures(), ...NCClanWnd.getTextures()]; }
    public readonly element: HTMLDivElement;
    public readonly clanWnd: NCGMClanPage;
    public onRequest: (targetName: string, kind: GMCommand_T) => void = null;
    public onAction: (action: string, selected: ClanMember_T) => void = null;

    public constructor(protected readonly layer: NDomLayer, parent: HTMLElement = layer.root) {
        this.element = layer.createWindow(layer.root.clientWidth - 209, 100, PAGE_LAYOUT.width, PAGE_LAYOUT.gmHeight, parent);
        this.element.hidden = true;
        this.element.dataset.window = "gm-clan";
        NCFrameCtrl.createDOM(layer, this.element, PAGE_LAYOUT.width, "", false, () => this.setVisible(false));
        this.clanWnd = this.createPage();
        this.clanWnd.onAction = (action, selected) => { if (this.onAction) this.onAction(action, selected); };
    }

    protected createPage() { return new NCGMClanPage(this.layer, this.element); }

    public placeOnScreen(width: number, _height: number) { this.layer.place(this.element, width - 209, 100); }
    public isVisible() { return !this.element.hidden; }
    public setVisible(visible: boolean) {
        this.element.hidden = !visible;
        this.clanWnd.setVisible(visible);
    }
    public setStatus(status: UserInfo_T) { this.clanWnd.setStatus(status); }
    public setStrings(strings: GameStrings_T) { this.clanWnd.setStrings(strings); }
    public setInfo(info: GMViewPledgeInfo_T) {
        this.clanWnd.setClan(info.clan);
        this.clanWnd.clearMembers();
        info.members.forEach(member => this.clanWnd.addMember(member));
    }
    public toggle(targetName: string) {
        if (this.isVisible()) { this.setVisible(false); return; }

        if (this.onRequest) this.onRequest(targetName, GMCommand_T.Pledge);
        this.setVisible(true);
        this.layer.activate(this.element);
        this.element.focus();
    }
}

export default NCGMClanWnd;
