import type { default as NDomLayer, NDomButton_T } from "./ndom";
import NCFrameCtrl from "./nc-frame-ctrl";
import NCMinimizedWnd from "./nc-minimized-wnd";
import NCSkillWnd from "@chronicle/nwindow/nc-skill-wnd";
import NCActionWnd from "@chronicle/nwindow/nc-action-wnd";
import NCQuestWnd from "@chronicle/nwindow/nc-quest-wnd";
import NCClanWnd from "@chronicle/nwindow/clan-wnd";
import NCDetailStatusWnd from "@chronicle/nwindow/nc-detail-status-wnd";
import { MAIN_LAYOUT } from "@chronicle/nwindow/window-layout";
import type NCCoolTimeIcon from "./nc-cool-time-icon";
import type { default as Skin, DetailStatusWndView_T, SkillWndView_T, ActionWndView_T, QuestWndView_T, ClanWndView_T } from "./skin";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";
import { MAIN_STYLE } from "@chronicle/nwindow/window-style";

type MainPage_T = { type: MainTab_T, title: number, tooltip: number };
export type MainTabInfo_T = MainPage_T & { texture: string };
const arrPages: MainPage_T[] = [
    { type: "status", title: SysString_T.CharacterStatus, tooltip: SysString_T.StatusAltT },
    { type: "skills", title: SysString_T.Skills, tooltip: SysString_T.SkillsMagicAltK },
    { type: "actions", title: SysString_T.Actions, tooltip: SysString_T.ActionsAltC },
    { type: "clan", title: SysString_T.Clan, tooltip: SysString_T.ClanActionAltN },
    { type: "quest", title: SysString_T.Quest, tooltip: SysString_T.QuestsAltU }
];
const arrTabs = arrPages.map<MainTabInfo_T>(page => ({ ...page, texture: MAIN_STYLE.tabs[page.type] }));

function getSelectedTexture(tab: MainTabInfo_T) { return `${tab.texture}${MAIN_STYLE.selectedSuffix}`; }

export type MainTab_T = "status" | "skills" | "actions" | "clan" | "quest";

export class NCMainWnd { // C4 NWindow RVA 0x5d8a0: five 44x41 tabs at (12,25), 256x335 pages at (0,66).
    public static getTextures() { return [MAIN_STYLE.back, ...arrTabs.flatMap(tab => [tab.texture, getSelectedTexture(tab), ...NCMinimizedWnd.getTextures(MAIN_STYLE.icons[tab.type])]), ...NCFrameCtrl.getTextures(), ...NCSkillWnd.getTextures(), ...NCActionWnd.getTextures(), ...NCQuestWnd.getTextures(), ...NCClanWnd.getTextures(), ...NCDetailStatusWnd.getTextures()]; }
    public readonly element: HTMLDivElement;
    public readonly skillWnd: SkillWndView_T;
    public readonly actionWnd: ActionWndView_T;
    public readonly questWnd: QuestWndView_T;
    public readonly clanWnd: ClanWndView_T;
    public readonly detailStatusWnd: DetailStatusWndView_T;
    public onSelect: (tab: MainTab_T) => void = null;
    protected readonly caption: HTMLDivElement;
    protected readonly tabs: NDomButton_T[] = [];
    protected readonly pages: Record<MainTab_T, HTMLDivElement>;
    protected selectedTab: MainTab_T = "status";
    protected readonly minimized: NCMinimizedWnd;

    public constructor(protected readonly layer: NDomLayer, coolTimes: Map<number, NCCoolTimeIcon>, skin: Skin) {
        this.element = layer.createWindow(0, 0, MAIN_LAYOUT.width, MAIN_LAYOUT.height);
        this.element.hidden = true;
        this.element.tabIndex = -1;
        this.minimized = new NCMinimizedWnd(layer, this.element, () => this.setVisible(true), MAIN_STYLE.icons[arrTabs[0].type], arrTabs[0].tooltip, false);
        layer.tile(this.element, 0, MAIN_LAYOUT.backY, MAIN_LAYOUT.width, MAIN_LAYOUT.backHeight, 0, 0, MAIN_LAYOUT.width, MAIN_LAYOUT.backHeight, MAIN_STYLE.back);
        this.caption = NCFrameCtrl.createDOM(layer, this.element, MAIN_LAYOUT.width, layer.getManager().getSysString(SysString_T.CharacterStatus), true, () => this.setVisible(false), null, () => this.minimize());
        this.detailStatusWnd = skin.createDetailStatusWnd(layer, this.element);
        this.skillWnd = skin.createSkillWnd(layer, coolTimes, this.element);
        this.actionWnd = skin.createActionWnd(layer, this.element);
        this.questWnd = skin.createQuestWnd(layer, this.element);
        this.clanWnd = skin.createClanWnd(layer, this.element);
        this.pages = { status: this.detailStatusWnd.element, skills: this.skillWnd.element, actions: this.actionWnd.element, clan: this.clanWnd.element, quest: this.questWnd.element };
        Object.values(this.pages).forEach(page => page.tabIndex = -1);

        arrTabs.forEach((entry, index) => {
            const select = () => this.selectTab(entry.type);
            const tab = layer.tab(this.element, MAIN_LAYOUT.tabX + index * MAIN_LAYOUT.tabPitch, MAIN_LAYOUT.tabY, MAIN_LAYOUT.tabWidth, MAIN_LAYOUT.tabHeight, entry.texture, getSelectedTexture(entry), null, () => layer.getManager().getSysString(entry.tooltip), select);

            this.tabs.push(tab);
        });
        this.selectTab("status");
    }

    public placeOnScreen(_width: number, height: number) { this.minimized.place(0, Math.max(0, Math.trunc(height * 0.5 - 252))); } // C4 0x10060352
    public isVisible() { return !this.element.hidden; }
    protected minimize() {
        const tab = arrPages.find(tab => tab.type === this.selectedTab);

        this.minimized.setIcon(MAIN_STYLE.icons[tab.type], tab.tooltip);
        this.setVisible(false);
        this.minimized.minimize();
    }
    public setVisible(visible: boolean) {
        if (visible && this.minimized.isVisible()) { this.minimized.restore(true); return; }

        this.element.hidden = !visible;
        this.minimized.hide();
        this.element.querySelectorAll(".ndom-tooltip").forEach(element => element.remove());
        for (let i = 0; i < (visible ? 2 : 1); i++) { // NCMainWnd Show 0x10064a1d / 0x1005f1a4 each refresh the tabs.
            this.skillWnd.setVisible(false);
            this.clanWnd.setVisible(false);
            this.questWnd.setVisible(false);
            if (!visible) continue;

            if (this.selectedTab === "skills") this.skillWnd.setVisible(true);
            else if (this.selectedTab === "clan") this.clanWnd.setVisible(true);
            else if (this.selectedTab === "quest") this.questWnd.setVisible(true);
        }
    }
    public getSelectedTab() { return this.selectedTab; }
    public updateKeyBindings() { this.tabs.forEach((tab, index) => tab.setAttribute("aria-label", this.layer.getManager().getSysString(arrTabs[index].tooltip))); }

    public selectTab(type: MainTab_T) {
        this.element.querySelectorAll(".ndom-tooltip").forEach(element => element.remove());
        if (type === "skills") this.skillWnd.setVisible(false);
        this.selectedTab = type;
        arrPages.forEach(entry => {
            const selected = entry.type === type;

            if (entry.type === "quest") this.questWnd.setVisible(selected);
            else if (entry.type === "skills") this.skillWnd.setVisible(selected);
            else if (entry.type === "clan") this.clanWnd.setVisible(selected);
            else this.pages[entry.type].hidden = !selected;
            if (!selected) return;

            const title = this.layer.getManager().getSysString(entry.title);

            this.layer.renderText(this.caption, title, NWindowStyle.WINDOW_TITLE_COLOR);
            this.element.setAttribute("aria-label", title);
        });
        arrTabs.forEach((entry, index) => {
            const selected = entry.type === type, texture = getSelectedTexture(entry);

            this.tabs[index].setTextures(selected ? texture : entry.texture, texture);
            this.tabs[index].setAttribute("aria-selected", String(selected));
        });
        this.pages[type].focus();
        if (this.onSelect) this.onSelect(type);
    }
}

export default NCMainWnd;
