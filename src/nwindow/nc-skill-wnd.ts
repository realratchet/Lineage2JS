import NCTooltip from "@chronicle/nwindow/nc-tooltip";
import { PAGE_LAYOUT, SKILL_LAYOUT } from "@chronicle/nwindow/window-layout";
import { type default as NDomLayer, NDOM_SCROLL_TEXTURES, type NDomButton_T, type NDomScrollPane_T } from "./ndom";
import type { SkillEntry_T } from "../network/game-packets";
import type { GameStrings_T } from "@chronicle/assets/decode-worker/decode-protocol";
import type NCCoolTimeIcon from "./nc-cool-time-icon";
import SysString_T from "./sys-string";
import NCItemSearch from "./nc-item-search";
import { SKILL_STYLE } from "@chronicle/nwindow/window-style";

const { back: TEX_BACK, tab: TEX_TAB, tabSelected: TEX_TAB_SELECTED } = SKILL_STYLE;
const TEX_OUTLINE = "L2UI.NWindow.Icon_Back";
const TEX_PRESSED = "L2UI.NWindow.Icon_Click";
const TEX_SELECTED = "L2UI.NWindow.item_click";
const TEX_TOGGLE = "L2_SkillTime.ToggleEffect.ToggleEffect001";
const TEX_DEFAULT_ICON = "NWindow.BlackTexture"; // NCSkillItemWnd C4 0x100ae843

function getSkillIcon(strings: GameStrings_T, skill: SkillEntry_T) {
    return strings.skillInfos[`${skill.id}:${skill.level}`]?.icon || strings.skillIcons[skill.id] || TEX_DEFAULT_ICON;
}

export class NCSkillWnd {
    public static getTextures() { return [TEX_BACK, TEX_TAB, TEX_TAB_SELECTED, ...SKILL_STYLE.tabOver, TEX_OUTLINE, TEX_PRESSED, TEX_SELECTED, TEX_TOGGLE, ...NCItemSearch.getTextures(), ...NDOM_SCROLL_TEXTURES, ...NCTooltip.getTextures()]; }
    public readonly element: HTMLDivElement;
    public onShow: () => void = null;
    public onUse: (id: number, ctrl: boolean, shift: boolean) => void = null;
    protected readonly layer: NDomLayer;
    protected readonly list: NDomScrollPane_T;
    protected readonly skillTabs: NDomButton_T[] = [];
    protected skills: SkillEntry_T[] = [];
    protected pendingSkills: SkillEntry_T[] = [];
    protected isPassive = false;
    protected pressedSelection: HTMLDivElement = null;
    protected pressedFrame: HTMLDivElement = null;
    protected readonly coolTimeIcons = new Map<number, HTMLDivElement>();
    protected readonly toggleIcons = new Map<string, HTMLDivElement>();
    protected activeSkills = new Set<string>();
    protected readonly search: NCItemSearch;

    public constructor(layer: NDomLayer, protected readonly coolTimes: Map<number, NCCoolTimeIcon>, parent: HTMLElement) {
        this.layer = layer;
        this.element = layer.createWindow(0, SKILL_LAYOUT.y, PAGE_LAYOUT.width, SKILL_LAYOUT.height, parent);
        this.element.hidden = true;
        layer.tile(this.element, 0, 0, PAGE_LAYOUT.width, SKILL_LAYOUT.height, 0, 0, PAGE_LAYOUT.width, SKILL_LAYOUT.height, TEX_BACK);
        this.list = layer.scrollPane(this.element, SKILL_LAYOUT.listX, SKILL_LAYOUT.listY, SKILL_LAYOUT.listWidth, SKILL_LAYOUT.listHeight, 35);
        this.list.setAttribute("role", "tabpanel");
        this.list.tabIndex = -1;
        for (const type of ["wheel", "mousedown"]) this.list.addEventListener(type, () => this.element.querySelectorAll(".ndom-tooltip").forEach(element => element.remove()));
        this.search = new NCItemSearch(layer, this.element, [this.list], () => {
            this.clearSelection();
            this.element.querySelectorAll(".ndom-tooltip").forEach(element => element.remove());
        });

        [SysString_T.Active, SysString_T.Passive].forEach((id, index) => {
            const label = layer.getManager().getSysString(id);
            const select = () => {
                this.isPassive = index === 1;
                this.list.setScroll(0);
                this.paintSkills();
                this.list.focus();
            };
            const tab = layer.tab(this.element, SKILL_LAYOUT.tabX + index * SKILL_LAYOUT.tabPitch, SKILL_LAYOUT.tabY, SKILL_LAYOUT.tabWidth, SKILL_LAYOUT.tabHeight, TEX_TAB, TEX_TAB_SELECTED, label, null, select);

            this.skillTabs.push(tab);
        });
        this.paintSkills();
    }

    public isVisible() { return !this.element.hidden && !this.element.parentElement.hidden; }
    public setVisible(visible: boolean) {
        if (visible && !this.element.hidden) return;

        if (!visible) this.search.close(false);

        this.pendingSkills = this.skills = [];
        this.list.setScroll(0);
        this.paintSkills();
        if (visible && this.onShow) this.onShow();
        this.element.hidden = !visible;
    }

    public getMacroCommand(id: number) {
        const skill = this.skills.find(skill => skill.id === id);

        if (!skill || skill.isPassive) return null;

        const strings = this.layer.getManager().strings, info = strings.skillInfos[`${id}:${skill.level}`];

        const name = info ? info.name : strings.skillNames[id];

        return name ? `/${strings.commands[24]} ${name}` : null;
    }

    public async setSkills(skills: SkillEntry_T[]) {
        this.pendingSkills = skills;

        const strings = this.layer.getManager().strings;

        await this.layer.loadTextures([...new Set(skills.map(skill => getSkillIcon(strings, skill)))]);
        if (this.pendingSkills !== skills) return;

        this.skills = skills;
        this.paintSkills();
    }

    public clearSelection() {
        if (this.pressedSelection) this.pressedSelection.hidden = true;
        if (this.pressedFrame) this.pressedFrame.hidden = true;

        this.pressedSelection = this.pressedFrame = null;
    }

    protected getToggleKey(key: string) { return key; }
    protected isToggleActive(key: string) { return this.activeSkills.has(this.getToggleKey(key)); }

    public setActiveSkills(skills: Set<string>) {
        this.activeSkills = skills;
        for (const [key, icon] of this.toggleIcons) icon.hidden = !this.isToggleActive(key);
    }

    public hasCoolTime(coolTime: NCCoolTimeIcon) {
        if (!this.isVisible()) return false;

        for (const [id, current] of this.coolTimes) {
            if (current !== coolTime) continue;

            const icon = this.coolTimeIcons.get(id);
            if (!icon) continue;

            const y = parseFloat(icon.parentElement.style.top) - this.list.getScroll();
            if (y >= 0 && y < parseFloat(this.list.style.height)) return true;
        }
        return false;
    }

    public renderCoolTimes() {
        if (!this.isVisible()) return;

        for (const [key, element] of this.coolTimeIcons) {
            const coolTime = this.coolTimes.get(key);
            const texture = coolTime && coolTime.texture && this.layer.hasTexture(coolTime.texture) ? coolTime.texture : "";

            if (element.dataset.texture === texture) continue;

            element.hidden = !texture;
            if (texture) this.layer.setTile(element, 32, 32, 0, 0, 32, 32, texture, coolTime.color);
            element.dataset.texture = texture;
        }
    }

    protected paintSkills(selectedIndex = -1) {
        const layer = this.layer, strings = layer.getManager().strings;

        this.element.querySelectorAll(".ndom-tooltip").forEach(element => element.remove());

        this.skillTabs.forEach((tab, index) => {
            const selected = this.isPassive === (index === 1);

            tab.setTextures(selected ? TEX_TAB_SELECTED : TEX_TAB, TEX_TAB_SELECTED);
            tab.setAttribute("aria-selected", String(selected));
        });
        this.clearSelection();
        this.list.content.replaceChildren();
        this.coolTimeIcons.clear();
        this.toggleIcons.clear();

        const skills = this.skills.filter(skill => skill.isPassive === this.isPassive);

        this.list.setContentHeight(Math.ceil(skills.length / 6) * 35);
        skills.forEach((skill, index) => {
            const button = document.createElement("button");

            button.type = "button";
            button.draggable = false;
            button.className = "ndom-inventory-item";
            button.dataset.skillId = String(skill.id);
            button.dataset.icon = getSkillIcon(strings, skill);
            const info = NCTooltip.skill(strings, skill.id, skill.level);

            button.setAttribute("aria-label", info.title);
            button.dataset.searchName = strings.skillInfos[`${skill.id}:${skill.level}`]?.name || strings.skillNames[skill.id] || "";
            layer.tooltip(this.element, button, info);
            layer.place(button, index % 6 * PAGE_LAYOUT.cellPitch, Math.trunc(index / 6) * 35, index % 6 === 5 ? 38 : PAGE_LAYOUT.cellPitch, 35);
            const selection = layer.tile(button, 1, 1, 32, 32, 0, 0, 32, 32, TEX_SELECTED);

            selection.hidden = true;
            layer.tile(button, 1, 1, 32, 32, 0, 0, 32, 32, button.dataset.icon);
            if (!skill.isPassive) layer.tile(button, 0, 0, 34, 34, 0, 0, 34, 34, TEX_OUTLINE);

            const frame = skill.isPassive ? null : layer.tile(button, 0, 0, 34, 34, 0, 0, 34, 34, TEX_PRESSED);

            if (frame) frame.hidden = true;

            if (strings.skillInfos[`${skill.id}:${skill.level}`]?.isToggle) {
                const toggle = layer.tile(button, 1, 1, 32, 32, 0, 0, 32, 32, TEX_TOGGLE);

                toggle.hidden = !this.isToggleActive(`${skill.id}:${skill.level}`);
                this.toggleIcons.set(`${skill.id}:${skill.level}`, toggle);
            }

            const coolTimeIcon = layer.createWindow(1, 1, 32, 32, button);

            coolTimeIcon.className = "ndom-tile";
            coolTimeIcon.hidden = true;
            coolTimeIcon.dataset.texture = "";
            this.coolTimeIcons.set(skill.id, coolTimeIcon);

            const use = (event: MouseEvent | KeyboardEvent) => { if (this.onUse) this.onUse(skill.id, event.ctrlKey, event.shiftKey); };
            const select = (playSound: boolean) => {
                this.clearSelection();
                this.pressedSelection = selection;
                this.pressedFrame = frame;
                selection.hidden = false;
                if (playSound) this.layer.getManager().playPickupSound();
                if (frame) frame.hidden = false;
            };

            if (index === selectedIndex) select(false);
            button.addEventListener("mousedown", event => { if (event.button === 0) select(true); });
            button.addEventListener("click", use);
            layer.bindButtonKeys(button, event => {
                layer.getManager().playButtonSound(!skill.isPassive);
                use(event);
            }, false);
            this.list.content.appendChild(button);
        });
        this.search.refresh();
    }
}

export default NCSkillWnd;
