import type { default as NDomLayer, NDomButton_T, NDomScrollPane_T } from "../ndom";
import NCListCtrl, { createClassTooltip } from "../nc-list-ctrl";
import { CLAN_LIST, paintClanBacks, paintClanCell, paintClanColumn, paintClanSelection } from "@chronicle/nwindow/clan-list";
import { ClanRelation_T, type ClanInfo_T, type ClanMember_T, type UserInfo_T } from "@chronicle/network/game-packets";
import { CLAN_LAYOUT, PAGE_LAYOUT } from "@chronicle/nwindow/window-layout";
import type { GameStrings_T } from "../../assets/decode-worker/decode-protocol";
import SysString_T from "../sys-string";
import NWindowStyle from "../nwindow-style";

const { back: TEX_BACK, textures: arrTextures, columns: arrColumns, labels: arrHeaderLabels, hasClassColumn } = CLAN_LIST;
export type ClanAction_T = [action: string, label: number];

const arrActions: ClanAction_T[] = [
    ["invite", SysString_T.InviteToClan], ["title", SysString_T.SetTitle], ["deleteTitle", SysString_T.DeleteTitle],
    ["dismiss", SysString_T.DismissClan], ["privileges", SysString_T.ClanPrivileges], ["authorize", SysString_T.Authorize],
    ["declareWar", SysString_T.DeclareWar], ["endWar", SysString_T.EndWar], ["leave", SysString_T.Leave],
    ["setCrest", SysString_T.SetCrest], ["deleteCrest", SysString_T.DeleteCrest], ["penalty", SysString_T.Penalty],
    ["setInsignia", SysString_T.SetInsignia], ["deleteInsignia", SysString_T.DeleteInsignia], ["community", SysString_T.Community]
];

type ClanRow_T = ClanMember_T & { dataObjectId: number, dataClassId: number, tooltipClassId: number };

function foldName(name: string) { return name.replace(/[A-Z]/g, value => value.toLowerCase()); }

export class NCClanWnd {
    public static getTextures() { return [TEX_BACK, ...arrTextures, "L2UI_CH3.BUTTON.Btn1_normal", "L2UI_CH3.BUTTON.Btn1_normalOn", ...NCListCtrl.getTextures()]; }
    public readonly element: HTMLDivElement;
    public onAction: (action: string, selected: ClanMember_T) => void = null;
    protected readonly header: HTMLDivElement;
    protected readonly list: NDomScrollPane_T;
    protected readonly buttons: NDomButton_T[] = [];
    protected readonly headers: HTMLDivElement[] = [];
    protected strings: GameStrings_T;
    protected status: UserInfo_T = null;
    protected clan: ClanInfo_T = null;
    protected rows: ClanRow_T[] = [];
    protected selectedIndex = -1;
    protected hoverIndex = -1;
    protected isHeld = false;
    protected displayedCount = 0;
    protected ascending = [true, true, true, true];
    protected enabled = arrActions.map(() => true);
    protected tooltip: HTMLDivElement = null;
    protected tooltipRow: ClanRow_T = null;

    public constructor(protected readonly layer: NDomLayer, parent: HTMLElement) {
        this.strings = layer.getManager().strings;
        this.element = layer.createWindow(0, CLAN_LAYOUT.y, PAGE_LAYOUT.width, CLAN_LAYOUT.height, parent);
        this.element.hidden = true;
        this.element.dataset.window = "clan";
        layer.tile(this.element, 0, CLAN_LAYOUT.backY, PAGE_LAYOUT.width, CLAN_LAYOUT.backHeight, 0, 0, PAGE_LAYOUT.width, CLAN_LAYOUT.backHeight, TEX_BACK);
        this.header = layer.createWindow(0, 0, PAGE_LAYOUT.width, CLAN_LAYOUT.headerY, this.element);
        this.list = layer.scrollPane(this.element, CLAN_LAYOUT.listX, CLAN_LAYOUT.listY, CLAN_LAYOUT.listWidth, CLAN_LAYOUT.listHeight, CLAN_LAYOUT.rowHeight, false, CLAN_LAYOUT.visibleRows);
        this.list.content.style.width = `${CLAN_LAYOUT.listWidth}px`;
        this.list.tabIndex = -1;
        this.list.setAttribute("role", "listbox");
        const setScroll = this.list.setScroll;

        this.list.setScroll = (position, isClamped = true) => {
            setScroll(position, isClamped);
            this.list.content.style.top = "0px";
            this.paintRows();
        };
        this.list.content.addEventListener("mousedown", event => {
            if (event.button !== 0) return;

            event.preventDefault();
            this.selectedIndex = this.hitRow(event.clientX, event.clientY);
            this.hoverIndex = this.selectedIndex;
            this.paintRows();
            this.list.focus();
            layer.beginDrag(moveEvent => {
                this.hoverIndex = this.hitRow(moveEvent.clientX, moveEvent.clientY);
                this.showTooltip();
            }, () => this.isHeld = false);
            this.isHeld = true;
        });
        this.list.content.addEventListener("mousemove", event => {
            if (!(event.buttons & 1) || this.isHeld) this.hoverIndex = this.hitRow(event.clientX, event.clientY);
            this.showTooltip();
        });
        this.list.content.addEventListener("mouseenter", () => this.showTooltip());
        this.list.content.addEventListener("mouseleave", () => this.hideTooltip());
        this.list.content.addEventListener("contextmenu", event => event.preventDefault());
        let x = CLAN_LAYOUT.listX;

        arrColumns.forEach((width, index) => {
            const header = layer.button(this.element, x, CLAN_LAYOUT.headerY, width, CLAN_LAYOUT.headerHeight, null, null, null, null, () => this.sort(index));
            const face = layer.createWindow(0, 0, width, CLAN_LAYOUT.headerHeight, header);
            let isDown = false, isHover = false;
            const paint = () => this.paintColumn(face, index, isDown && isHover ? "_down" : isHover ? "_over" : "");

            face.style.pointerEvents = "none";
            header.dataset.clanColumn = String(index);
            header.setAttribute("aria-label", this.strings.sysStrings[arrHeaderLabels[index]]);
            header.addEventListener("mouseenter", () => { isHover = true; paint(); });
            header.addEventListener("mouseleave", () => { isHover = false; paint(); });
            header.addEventListener("mousedown", event => {
                if (event.button !== 0) return;
                if (event.detail === 2) { event.stopImmediatePropagation(); return; }

                isDown = true;
                paint();
                const up = () => { isDown = false; paint(); window.removeEventListener("mouseup", up, true); };

                window.addEventListener("mouseup", up, true);
            }, true);
            header.addEventListener("wheel", event => this.list.setScroll(this.list.getScroll() + Math.sign(event.deltaY) * CLAN_LAYOUT.rowHeight));
            this.headers.push(face);
            paint();
            x += width;
        });
        arrActions.forEach(([action, label], index) => {
            const button = layer.button(this.element, CLAN_LAYOUT.buttonX + index % 3 * CLAN_LAYOUT.buttonPitch, CLAN_LAYOUT.buttonY[Math.floor(index / 3)], CLAN_LAYOUT.buttonWidth, CLAN_LAYOUT.buttonHeight, "L2UI_CH3.BUTTON.Btn1_normal", "L2UI_CH3.BUTTON.Btn1_normalOn", "L2UI_CH3.BUTTON.Btn1_normal", this.strings.sysStrings[label], () => {
                const row = this.rows[this.selectedIndex];

                if (this.onAction) this.onAction(action, row ? { name: row.name, level: row.level, classId: row.dataClassId, objectId: row.dataObjectId, isOnline: row.isOnline } : null);
            });

            button.dataset.clanAction = action;
            button.addEventListener("mousedown", event => { if (event.detail === 2) event.stopImmediatePropagation(); }, true);
            this.buttons.push(button);
        });
        this.paintHeader();
        this.paintRows();
    }

    public setStrings(strings: GameStrings_T) {
        this.strings = strings;
        this.buttons.forEach((button, index) => button.setLabel(strings.sysStrings[arrActions[index][1]]));
        this.headers.forEach((header, index) => this.paintColumn(header, index, ""));
        this.paintHeader();
    }

    public setStatus(status: UserInfo_T) { this.status = status; this.updateEnabled(); }
    public setClan(clan: ClanInfo_T) { this.clan = clan; this.paintHeader(); }

    public setVisible(isVisible: boolean) {
        this.element.hidden = !isVisible;
        if (!isVisible) {
            if (this.isHeld) this.layer.cancelDrag();
            this.hideTooltip();
        }
        if (isVisible) { this.refreshList(); this.updateEnabled(); }
    }

    public clearMembers() {
        this.rows = [];
        this.selectedIndex = this.hoverIndex = -1;
        this.displayedCount = 0;
        this.list.setContentHeight(0);
        this.list.setScroll(0);
    }

    public addMember(member: ClanMember_T) {
        const row = this.rows.find(row => foldName(row.name) === foldName(member.name));

        if (row) {
            row.level = member.level;
            if (member.classId > -1) row.classId = member.classId;
            row.objectId = member.objectId;
            row.isOnline = member.objectId > 0;
            this.paintRows();
            return;
        }
        if (this.rows.length >= 1000) return;

        this.rows.push({ ...member, isOnline: member.objectId > 0, dataObjectId: member.objectId, dataClassId: member.classId, tooltipClassId: member.classId > -1 ? member.classId : 0 });
        this.refreshList();
    }

    public updateMember(member: ClanMember_T) {
        const row = this.rows.find(row => member.name && foldName(row.name) === foldName(member.name));

        if (!row) return;

        row.level = member.level;
        row.objectId = member.objectId;
        row.isOnline = member.objectId > 0;
        if (row.isOnline) {
            if (member.classId > -1) row.classId = member.classId;
            row.dataObjectId = member.objectId;
            row.dataClassId = member.classId;
            row.tooltipClassId = row.classId > -1 ? row.classId : 0;
        }
        this.paintRows();
    }

    public deleteMember(name: string) {
        const index = this.rows.findIndex(row => foldName(row.name) === foldName(name));

        if (index < 0) return;

        this.rows.splice(index, 1);
        this.paintRows();
    }

    protected refreshList() {
        this.displayedCount = this.rows.length;
        this.list.setContentHeight(this.displayedCount * CLAN_LAYOUT.rowHeight, true);
        this.list.content.style.top = "0px";
        this.paintRows();
    }

    protected hitRow(clientX: number, clientY: number) {
        const rect = this.list.getBoundingClientRect();
        const x = this.layer.toUI(clientX - rect.left), y = this.layer.toUI(clientY - rect.top);
        const slot = Math.floor((y - CLAN_LAYOUT.rowTop) / CLAN_LAYOUT.rowHeight), row = slot + this.list.getScroll() / CLAN_LAYOUT.rowHeight;

        return x >= 0 && x <= CLAN_LAYOUT.listWidth && y >= CLAN_LAYOUT.rowTop && y <= CLAN_LAYOUT.listHeight && slot < CLAN_LAYOUT.visibleRows && row < this.displayedCount && this.rows[row] ? row : -1;
    }

    protected sort(column: number) {
        const selected = this.rows[this.selectedIndex];
        const direction = this.ascending[column] ? 1 : -1;

        this.rows.sort((a, b) => {
            if (column === 1) return (a.level - b.level) * direction;

            const isClassColumn = column === 2 && hasClassColumn;
            const left = column === 0 ? foldName(a.name) : isClassColumn ? a.classId > -1 ? String(a.classId) : "" : a.isOnline ? "1" : "2";
            const right = column === 0 ? foldName(b.name) : isClassColumn ? b.classId > -1 ? String(b.classId) : "" : b.isOnline ? "1" : "2";

            return (left < right ? -1 : left > right ? 1 : 0) * direction;
        });
        this.ascending[column] = !this.ascending[column];
        if (selected) this.selectedIndex = this.rows.indexOf(selected);
        this.paintRows();
    }

    protected paintColumn(parent: HTMLElement, index: number, state: string) {
        paintClanColumn(this.layer, parent, arrColumns[index], this.strings.sysStrings[arrHeaderLabels[index]], state);
    }

    protected paintRows() {
        const parent = this.list.content, layer = this.layer, first = this.list.getScroll() / CLAN_LAYOUT.rowHeight;

        this.hideTooltip();
        parent.replaceChildren();
        parent.style.height = `${CLAN_LAYOUT.listHeight}px`;
        paintClanBacks(layer, parent);
        for (let visible = 0; visible < CLAN_LAYOUT.visibleRows; visible++) {
            const index = first + visible, row = this.rows[index];

            if (!row || index > this.displayedCount) break;
            if (index === this.selectedIndex) paintClanSelection(layer, parent, visible);
            let x = 0;

            arrColumns.forEach((width, column) => {
                const cell = layer.createWindow(x, CLAN_LAYOUT.rowTop + visible * CLAN_LAYOUT.rowHeight + CLAN_LAYOUT.cellY, width, 15, parent);

                cell.style.overflow = "hidden";
                cell.dataset.clanMember = row.name;
                if (column < 2) layer.text(cell, column === 0 ? row.name : String(row.level), NWindowStyle.DEFAULT_COLOR, undefined, CLAN_LAYOUT.cellTextX, 1);
                else paintClanCell(layer, cell, row, column, width);
                x += width;
            });
        }
        this.showTooltip();
    }

    protected hideTooltip() {
        if (this.tooltip) this.tooltip.remove();
        this.tooltip = null;
        this.tooltipRow = null;
    }

    protected showTooltip() {
        const row = this.rows[this.hoverIndex];

        if (!hasClassColumn || this.hoverIndex !== this.selectedIndex || !row || !this.list.content.matches(":hover") || this.element.closest("[hidden]")) { this.hideTooltip(); return; }
        if (this.tooltipRow === row) return;

        this.hideTooltip();
        const rect = this.list.getBoundingClientRect();

        this.tooltipRow = row;
        this.tooltip = createClassTooltip(this.layer, row.tooltipClassId, this.layer.toUI(rect.left), this.layer.toUI(rect.top) + (this.hoverIndex - this.list.getScroll() / 17) * 17 + 3);
    }

    protected paintHeader() {
        const layer = this.layer, strings = this.strings.sysStrings, clan = this.clan, parent = this.header;

        parent.replaceChildren();
        layer.text(parent, clan && clan.name ? clan.name : strings[SysString_T.NoClan], NWindowStyle.VALUE_COLOR, undefined, 19, 10);
        layer.text(parent, strings[SysString_T.ClanLeader], NWindowStyle.MUTED_LABEL_COLOR, undefined, 19, 26);
        layer.text(parent, clan ? clan.leaderName : "", NWindowStyle.VALUE_COLOR, undefined, 61, 26);
        layer.text(parent, strings[SysString_T.Level], NWindowStyle.MUTED_LABEL_COLOR, undefined, 192, 26);
        layer.text(parent, strings[SysString_T.Base], NWindowStyle.MUTED_LABEL_COLOR, undefined, 19, 42);
        if (!clan || !clan.name) return;

        layer.text(parent, strings[clan.dissolving === 3 ? SysString_T.Dispersing : clan.isAtWar ? SysString_T.InWar : SysString_T.AtPeace], NWindowStyle.VALUE_COLOR, undefined, 192, 10);
        layer.text(parent, String(clan.level), NWindowStyle.VALUE_COLOR, undefined, 208, 26);
        if (clan.hasHideout > 0) {
            const name = this.strings.residences[clan.hasHideout];

            layer.text(parent, name, NWindowStyle.VALUE_COLOR, undefined, 61, 42);
            if (clan.hasCastle > 0) {
                const width = layer.measureText(name);

                layer.text(parent, ",", NWindowStyle.VALUE_COLOR, undefined, 61 + width, 42);
                layer.text(parent, this.strings.residences[clan.hasCastle], NWindowStyle.VALUE_COLOR, undefined, 65 + width, 42);
            }
        } else layer.text(parent, clan.hasCastle > 0 ? this.strings.residences[clan.hasCastle] : strings[SysString_T.None], NWindowStyle.VALUE_COLOR, undefined, 61, 42);
    }

    protected updateEnabled() {
        if (!this.status) return;

        const user = this.status, leader = !!(user.clanRelation & ClanRelation_T.PledgeMaster);

        if (leader) this.enabled = arrActions.map(([action]) => action !== "leave");
        else {
            [0, 1, 3, 5, 6, 7, 9, 12, 13].forEach(index => this.enabled[index] = false);
            [4, 8, 11, 14].forEach(index => this.enabled[index] = true);
        }
        if (user.pledgePrivileges[0] & 1) this.enabled[0] = true;
        if (user.pledgePrivileges[0] & 2) this.enabled[1] = true;
        if (user.pledgePrivileges[0] & 8) this.enabled[9] = true;
        if (user.pledgePrivileges[1] & 4) this.enabled[6] = this.enabled[7] = true;
        if (user.clanId <= 0) this.enabled.fill(false);
        if (user.isNoble) this.enabled[1] = this.enabled[2] = true;
        this.buttons.forEach((button, index) => {
            button.setEnabled(this.enabled[index]);
            button.setAttribute("aria-disabled", String(!this.enabled[index]));
        });
    }
}

export default NCClanWnd;
