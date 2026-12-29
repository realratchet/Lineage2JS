import NCFrameCtrl from "./nc-frame-ctrl";
import NDomLayer, { NDOM_SCROLL_TEXTURES, NDomScrollPane_T } from "./ndom";
import EXPERIENCE_TABLE, { MAX_PLAYER_LEVEL } from "@chronicle/game/experience";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import { AquireSkillMode_T, type EnchantSkill_T, type EnchantSkillInfo_T, type AquireSkillEntry_T, type AquireSkillInfo_T } from "@chronicle/network/game-packets";
import { SKIN_SLOTS } from "@chronicle/nwindow/skin-textures";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const TEX_LIST = "L2UI_CH3.SkillTrainWnd.SkillTrain1";
const TEX_AQUIRE_INFO = "L2UI_CH3.SkillTrainWnd.SkillTrain2";
const TEX_INFO = "L2UI_CH3.SkillTrainWnd.skillenchant_back";
const TEX_OUTLINE = "l2ui_ch3.InventoryWnd.Inventory_OutLine";
const TEX_OUTLINE_DOWN = "l2ui_ch3.InventoryWnd.Inventory_OutLine_down";
const TEX_SELECT = SKIN_SLOTS.listSelect;
const TEX_SELECT_END = SKIN_SLOTS.listSelectEnd;
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;
const TEX_DEFAULT_ICON = "NWindow.BlackTexture";

export type TrainLayout_T = {
    width: number, height: number, viewY: number, listBack: string, infoBack: string,
    listTitle: [x: number, y: number], infoTitle: [x: number, y: number], conditionY: number, spRight: number, spY: number,
    learnX: number, listX: number, buttonY: number, buttonSize: [width: number, height: number], rowHeight: number
};

const trainLayout: TrainLayout_T = {
    width: 256, height: 401, viewY: 20, listBack: TEX_LIST, infoBack: TEX_INFO,
    listTitle: [11, 12], infoTitle: [11, 12], conditionY: 155, spRight: 224, spY: 326,
    learnX: 51, listX: 131, buttonY: 352, buttonSize: [76, 23], rowHeight: 40
};

type TrainStatus_T = { level: number, exp: number, sp: number };

export class NCTrainWnd {
    public static getTextures() {
        return [TEX_LIST, TEX_INFO, TEX_AQUIRE_INFO, TEX_OUTLINE, TEX_OUTLINE_DOWN, TEX_SELECT, TEX_SELECT_END, TEX_BUTTON, TEX_BUTTON_DOWN, TEX_DEFAULT_ICON, ...NCFrameCtrl.getTextures(), ...NDOM_SCROLL_TEXTURES];
    }
    public readonly element: HTMLDivElement;
    public readonly list: NDomScrollPane_T;
    public readonly listView: HTMLDivElement;
    public readonly infoView: HTMLDivElement;
    public onInfo: (id: number, level: number) => void = null;
    public onEnchant: (id: number, level: number) => void = null;
    public onAquireInfo: (id: number, level: number, mode: AquireSkillMode_T) => void = null;
    public onAquire: (id: number, level: number, mode: AquireSkillMode_T) => void = null;
    protected readonly infoBack: HTMLDivElement;
    protected readonly learningHeading: HTMLDivElement;
    protected readonly details: HTMLDivElement;
    protected readonly listSp: HTMLDivElement;
    protected readonly infoSp: HTMLDivElement;
    protected readonly infoSpLabel: HTMLDivElement;
    protected readonly title: HTMLDivElement;
    protected readonly listSpLabel: HTMLDivElement;
    protected readonly infoExp: HTMLDivElement;
    protected rows: (EnchantSkill_T | AquireSkillEntry_T)[] = [];
    protected info: EnchantSkillInfo_T | AquireSkillInfo_T = null;
    protected status: TrainStatus_T = null;
    protected selected = -1;
    protected generation = 0;
    protected isEnchantList = true;
    protected isEnchantInfo = true;
    protected aquireMode: AquireSkillMode_T = AquireSkillMode_T.Class;

    public constructor(protected readonly layer: NDomLayer, parent?: HTMLElement) {
        const manager = layer.getManager();
        const { width, height, viewY, listBack, infoBack, listTitle, infoTitle, conditionY, spRight, spY, learnX, listX, buttonY, buttonSize } = this.getLayout(), viewHeight = height - viewY;

        this.element = layer.createWindow(0, 0, width, height, parent);
        this.element.hidden = true;
        this.element.setAttribute("aria-label", manager.getSysString(SysString_T.SkillTrainer));
        this.title = NCFrameCtrl.createDOM(layer, this.element, width, manager.getSysString(SysString_T.SkillTrainer), false, () => this.setVisible(false));
        this.listView = layer.createWindow(0, viewY, width, viewHeight, this.element);
        layer.tile(this.listView, 0, 0, width, viewHeight, 0, 0, width, viewHeight, listBack);
        layer.text(this.listView, manager.getSysString(SysString_T.SkillList), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, ...listTitle);
        this.listSpLabel = layer.text(this.listView, manager.getSysString(SysString_T.SP), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 130, spY);
        this.listSp = layer.text(this.listView, "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, spRight, spY);
        this.list = this.createList();
        this.list.addEventListener("mousedown", event => {
            if (event.button !== 0 || event.detail === 2 || !this.list.content.contains(event.target as Node) && event.target !== this.list) return;

            event.preventDefault();
            this.selectRow(event);
            this.paintRows();
            const row = this.rows[this.selected];

            if (row) this.requestInfo(row);
        });
        this.infoView = layer.createWindow(0, viewY, width, viewHeight, this.element);
        this.infoView.hidden = true;
        this.infoBack = layer.tile(this.infoView, 0, 0, width, viewHeight, 0, 0, width, viewHeight, infoBack);
        layer.text(this.infoView, manager.getSysString(SysString_T.SkillExplanation), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, ...infoTitle);
        this.learningHeading = layer.text(this.infoView, manager.getSysString(SysString_T.LearningCondition), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, infoTitle[0], conditionY);
        this.details = layer.createWindow(0, 0, width, viewHeight - 32, this.infoView);
        this.infoExp = layer.text(this.infoView, "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 224, 306);
        this.infoSp = layer.text(this.infoView, "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, spRight, spY);
        this.infoSpLabel = layer.text(this.infoView, manager.getSysString(SysString_T.SP), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 130, 326);
        this.infoSpLabel.hidden = true;
        layer.button(this.infoView, learnX, buttonY, ...buttonSize, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Learn), () => {
            if (!this.info) return;

            if (this.isEnchantInfo) {
                if (this.onEnchant) this.onEnchant(this.info.id, this.info.level);
            } else if (this.onAquire) this.onAquire(this.info.id, this.info.level, (this.info as AquireSkillInfo_T).mode);
        });
        layer.button(this.infoView, listX, buttonY, ...buttonSize, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.SkillListButton), () => this.showList());
    }

    protected getLayout(): TrainLayout_T { return trainLayout; }
    protected createList() { return this.layer.scrollPane(this.listView, 20, 27, 230, 274, 40); }
    protected requestInfo(row: EnchantSkill_T | AquireSkillEntry_T) {
        if (this.isEnchantList) this.onInfo?.(row.id, row.nextLevel);
        else this.onAquireInfo?.(row.id, row.nextLevel, this.aquireMode);
    }
    protected focus() {
        this.layer.activate(this.element);
        this.element.focus();
    }
    protected selectRow(event: MouseEvent) {
        const rect = this.list.getBoundingClientRect(), x = this.layer.toUI(event.clientX - rect.left), y = this.layer.toUI(event.clientY - rect.top);

        if (x < 0 || x > 230 || y < 0 || y > 274) this.selected = -1;
        else if (x < 230 && y >= 1) {
            const visible = Math.trunc((y - 1) / 40), index = this.list.getScroll() / 40 + visible;

            if (visible < 7 && index < this.rows.length) this.selected = index;
        }
    }

    public placeOnScreen(_width: number, height: number) { this.layer.place(this.element, 0, Math.trunc(height * 0.5 - 252)); }
    public isVisible() { return !this.element.hidden; }
    public getItems() { return this.rows; }
    public getInfo() { return this.info; }
    public getSelectedIndex() { return this.selected; }
    public setVisible(visible: boolean) {
        this.element.hidden = !visible;
        if (!visible) this.generation++;
    }
    public setStatus(status: TrainStatus_T) {
        this.status = status;
        this.infoSpLabel.hidden = this.isEnchantInfo || !status;
        const layer = this.layer, { spRight, spY } = this.getLayout();
        const sp = status ? String(status.sp) : "";
        const exp = status && status.level >= 1 && status.level <= MAX_PLAYER_LEVEL ? String(status.exp - EXPERIENCE_TABLE[status.level]) : "";

        [[this.listSp, sp, spY], [this.infoSp, sp, spY], [this.infoExp, exp, 306]].forEach(([element, value, y]) => {
            layer.renderText(element as HTMLDivElement, value as string, NWindowStyle.DEFAULT_COLOR);
            layer.place(element as HTMLDivElement, spRight - layer.measureText(value as string), y as number);
        });
    }
    public showList() {
        this.listView.hidden = false;
        this.infoView.hidden = true;
        this.paintRows();
    }
    public async showEnchantList(rows: EnchantSkill_T[]) {
        this.isEnchantList = true;
        await this.showRows(rows);
    }
    public async showAquireList(rows: AquireSkillEntry_T[], mode: AquireSkillMode_T = AquireSkillMode_T.Class) {
        this.isEnchantList = false;
        this.aquireMode = mode;
        await this.showRows(rows);
    }
    protected async showRows(rows: (EnchantSkill_T | AquireSkillEntry_T)[]) {
        const generation = ++this.generation, strings = this.layer.getManager().strings;

        this.rows = rows.slice(0, 100);
        this.info = null;
        this.selected = -1;
        this.details.replaceChildren();
        this.list.setContentHeight(this.rows.length * this.getLayout().rowHeight);
        this.list.setScroll(0);
        this.showList();
        this.setVisible(true);
        this.focus();
        this.paintRows();
        await this.layer.loadTextures([...new Set(this.rows.map(row => strings.skillInfos[`${row.id}:${row.nextLevel}`]?.icon || (this.isEnchantList ? strings.skillIcons[row.id] : null)).filter(path => !!path))]);
        if (generation !== this.generation) return;

        this.paintRows();
    }
    public async showEnchantInfo(info: EnchantSkillInfo_T) {
        this.isEnchantInfo = true;
        await this.showInfo(info);
    }
    public async showAquireInfo(info: AquireSkillInfo_T) {
        this.isEnchantInfo = false;
        await this.showInfo(info);
    }
    protected async showInfo(info: EnchantSkillInfo_T | AquireSkillInfo_T) {
        const generation = ++this.generation, strings = this.layer.getManager().strings;
        const skill = strings.skillInfos[`${info.id}:${info.level}`];
        const icon = skill?.icon || (this.isEnchantInfo ? strings.skillIcons[info.id] : null);

        this.info = info;
        this.paintInfoBack();
        this.infoExp.hidden = !this.isEnchantInfo;
        this.infoSpLabel.hidden = this.isEnchantInfo || !this.status;
        this.listView.hidden = true;
        this.infoView.hidden = false;
        this.setVisible(true);
        this.focus();
        this.paintInfo();
        await this.layer.loadTextures([...new Set([icon, ...this.getRequirements().map(row => strings.itemIcons[row.itemId])].filter(path => !!path))]);
        if (generation !== this.generation) return;

        this.paintInfo();
    }
    protected paintInfoBack() {
        this.layer.setTile(this.infoBack, 256, 381, 0, 0, 256, 381, this.isEnchantInfo ? TEX_INFO : TEX_AQUIRE_INFO);
        this.layer.place(this.learningHeading, 11, this.isEnchantInfo ? 155 : 200);
    }
    protected paintRows() {
        const layer = this.layer, strings = layer.getManager().strings;

        this.list.content.replaceChildren();
        this.rows.forEach((row, index) => {
            const y = 1 + index * 40, skill = strings.skillInfos[`${row.id}:${row.nextLevel}`];
            const requestedIcon = skill?.icon || (this.isEnchantList ? strings.skillIcons[row.id] : null);
            const icon = requestedIcon && layer.hasTexture(requestedIcon) ? requestedIcon : TEX_DEFAULT_ICON;
            const element = layer.createWindow(0, y, 215, 40, this.list.content);

            element.dataset.skillId = String(row.id);
            element.dataset.skillLevel = String(row.nextLevel);
            if (index === this.selected) {
                layer.tile(element, 0, -4, 181, 40, 0, 0, 16, 13, TEX_SELECT);
                layer.tile(element, 181, -4, 32, 40, 0, 0, 32, 13, TEX_SELECT_END);
            }
            layer.tile(element, -1, -1, 34, 34, 0, 0, 34, 34, TEX_OUTLINE_DOWN);
            layer.tile(element, -1, -1, 35, 35, 0, 0, 35, 35, TEX_OUTLINE);
            layer.tile(element, 0, 0, 32, 32, 0, 0, 32, 32, icon);
            layer.text(element, skill?.name || (this.isEnchantList ? strings.skillNames[row.id] : "") || "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 34, 3);
            if (this.isEnchantList) layer.text(element, skill?.enchantName || "", NWindowStyle.VALUE_COLOR, FontType_T.SMALL, 34, 19);
            else {
                const levelLabel = layer.getManager().getSysString(SysString_T.Level);
                const level = row.nextLevel > 0 ? String(row.nextLevel) : layer.getManager().getSysString(SysString_T.UnacquiredState);

                layer.text(element, levelLabel, NWindowStyle.MUTED_LABEL_COLOR, FontType_T.SMALL, 34, 19);
                layer.text(element, level, NWindowStyle.VALUE_COLOR, FontType_T.SMALL, 36 + layer.measureText(levelLabel), 19);
                this.drawCost(element, SysString_T.RequiredSP, (row as AquireSkillEntry_T).spCost, 76, 19);
            }
        });
    }
    protected paintInfo() {
        const info = this.info;

        if (!info) return;
        const layer = this.layer, manager = layer.getManager(), strings = manager.strings, skill = strings.skillInfos[`${info.id}:${info.level}`];
        const requestedIcon = skill?.icon || (this.isEnchantInfo ? strings.skillIcons[info.id] : null);
        const icon = requestedIcon && layer.hasTexture(requestedIcon) ? requestedIcon : TEX_DEFAULT_ICON;

        this.details.replaceChildren();
        layer.tile(this.details, 13, 29, 34, 34, 0, 0, 34, 34, TEX_OUTLINE_DOWN);
        layer.tile(this.details, 13, 29, 35, 35, 0, 0, 35, 35, TEX_OUTLINE);
        layer.tile(this.details, 14, 30, 32, 32, 0, 0, 32, 32, icon);
        layer.text(this.details, skill?.name || (this.isEnchantInfo ? strings.skillNames[info.id] : "") || "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 51, 32);
        if (this.isEnchantInfo) {
            const enchantInfo = info as EnchantSkillInfo_T;
            const rateLabel = manager.getSysString(SysString_T.SuccessRate);

            layer.text(this.details, skill?.enchantName || "", NWindowStyle.VALUE_COLOR, FontType_T.SMALL, 51, 48);
            layer.text(this.details, rateLabel, NWindowStyle.MUTED_LABEL_COLOR, FontType_T.SMALL, 13, 68);
            layer.text(this.details, `${enchantInfo.rate}%`, NWindowStyle.VALUE_COLOR, FontType_T.SMALL, 18 + layer.measureText(rateLabel), 68);
            layer.wrappedText(this.details, 13, 91, NWindowStyle.DESCRIPTION_COLOR, skill?.enchantDescription || "", 230);
            this.drawCost(this.details, SysString_T.RequiredEXP, enchantInfo.expCost, 13, 175);
            this.drawCost(this.details, SysString_T.RequiredSP, info.spCost, 13, 191);
        } else {
            const label = manager.getSysString(SysString_T.Level), level = String(info.level), x = 53 + layer.measureText(label);

            layer.text(this.details, label, NWindowStyle.MUTED_LABEL_COLOR, FontType_T.SMALL, 51, 48);
            layer.text(this.details, level, NWindowStyle.VALUE_COLOR, FontType_T.SMALL, x, 48);
            layer.text(this.details, skill ? manager.getSysString(skill.type) : "", NWindowStyle.VALUE_COLOR, FontType_T.SMALL, x + layer.measureText(level) + 10, 48);
            this.drawCost(this.details, SysString_T.MPCost, skill ? skill.mpConsume : 0, 13, 68);
            if (skill && skill.range >= 0) this.drawCost(this.details, SysString_T.Range, skill.range, 13, 80); // C4 NWindow 0x1011d600
            layer.wrappedText(this.details, 13, 102, NWindowStyle.DESCRIPTION_COLOR, skill?.description || "", 230);
            this.drawCost(this.details, SysString_T.RequiredSP, info.spCost, 13, 220);
        }
        this.paintRequirements(13, 49, this.isEnchantInfo ? 213 : 242);
    }
    protected paintRequirements(iconX: number, textX: number, top: number) {
        const layer = this.layer, strings = layer.getManager().strings;

        this.getRequirements().forEach((row, index) => {
            const y = top + index * 34;
            const requested = strings.itemIcons[row.itemId];
            const texture = requested && layer.hasTexture(requested) ? requested : TEX_DEFAULT_ICON;

            layer.tile(this.details, iconX, y, 32, 32, 0, 0, 32, 32, texture);
            this.drawWrapped(`${strings.itemNames[row.itemId] || ""} X ${row.count}`, textX, y, 140, NWindowStyle.DEFAULT_COLOR);
        });
    }
    protected drawCost(parent: HTMLElement, id: number, value: number, x: number, y: number) {
        const layer = this.layer, label = layer.getManager().getSysString(id);

        layer.text(parent, label, NWindowStyle.MUTED_LABEL_COLOR, FontType_T.SMALL, x, y);
        layer.text(parent, " : ", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, x + layer.measureText(label), y);
        layer.text(parent, String(value), NWindowStyle.VALUE_COLOR, FontType_T.SMALL, x + layer.measureText(`${label} : `), y);
    }
    protected getRequirements() {
        const strings = this.layer.getManager().strings;

        return this.info.requirements.filter(row => !!strings.itemInfos[row.itemId]).slice(0, 4);
    }
    protected drawWrapped(text: string, x: number, y: number, width: number, color: number) { this.layer.wrappedText(this.details, x, y, color, text, width); } // C4 NWindow 0x1011db52
}

export default NCTrainWnd;
