import { type default as NDomLayer, NDOM_SCROLL_TEXTURES, type NDomScrollPane_T } from "./ndom";
import type { GameStrings_T } from "@chronicle/assets/decode-worker/decode-protocol";
import { SKIN_SLOTS } from "./skin-textures";
import NCTooltip, { type TooltipInfo_T } from "@chronicle/nwindow/nc-tooltip";
import SysString_T, { CLASS_NAME_OFFSET } from "./sys-string";
import NWindowStyle from "./nwindow-style";
import { CLASS_TOOLTIP_LAYOUT } from "@chronicle/nwindow/window-layout";

const TEX_LIST = "L2UI_CH3.ListCtrl.";
const arrClassGroups = [[2, 3, 8, 23, 36, 46, 48, 55, 57], [9, 24, 37], [5, 6, 20, 33], [21, 34], [12, 13, 27, 40], [16, 17, 30, 43, 52, 51], [14, 28, 41], [0, 1, 4, 7, 18, 19, 22, 31, 32, 35, 44, 45, 47, 53, 54, 56], [49, 50, 38, 39, 42, 25, 26, 29, 10, 11, 15], [88, 89, 93, 101, 108, 113, 114, 117, 118], [92, 102, 109], [90, 91, 99, 106], [100, 107], [94, 95, 103, 110], [97, 98, 105, 112, 116, 115], [96, 104, 111]];
const rowTooltip = new NCTooltip();
const arrClassIcons = ["1", "2", "3", "4", "5", "6", "7", "1_1", "1_2", "1_3", "2_3", "3_3", "4_3", "5_3", "6_3", "7_3"].map(name => `L2UI_CH3.PartyWnd.party_styleicon${name}`);

export type ListColumn_T = { width: number, label: number, numeric: boolean, isClass?: boolean };
export type ListRow_T = { id: number | string, cells: string[], classId?: number, tooltip?: TooltipInfo_T };

export function getClassGroup(classId: number) { return Math.max(0, arrClassGroups.findIndex(group => group.includes(classId))); }
export function getClassIcon(classId: number) { return arrClassIcons[getClassGroup(classId)]; }

export function paintListColumn(layer: NDomLayer, parent: HTMLElement, width: number, text: string, state: string) {
    parent.replaceChildren();
    for (let part = 0; part < 3; part++) {
        const normal = `${TEX_LIST}tab${part + 1}`;
        const texture = state === "_over" && !layer.hasTexture(normal + state) ? normal : normal + state;

        layer.tile(parent, part === 0 ? 0 : part === 1 ? 8 : width - 8, 0, part === 1 ? width - 16 : 8, 19, 0, 0, 8, 19, texture);
    }
    const canvas = layer.getManager().canvas;

    layer.text(parent, text, NWindowStyle.LABEL_COLOR, undefined, Math.trunc(width * 0.5 - Math.trunc(layer.measureText(text) / 2)), Math.trunc(19 * 0.5 - Math.trunc(canvas.getLineHeight() / 2)) + 1);
}

export function paintListSelection(layer: NDomLayer, parent: HTMLElement, width: number, y: number, height: number = 17) {
    layer.tile(parent, 1, y - 1, width - 49, height, 0, 0, 16, 13, SKIN_SLOTS.listSelect);
    layer.tile(parent, width - 48, y - 1, 32, height, 0, 0, 32, 13, SKIN_SLOTS.listSelectEnd);
}

export function createClassTooltip(layer: NDomLayer, classId: number, x: number, anchorY: number) {
    const canvas = layer.getManager().canvas, root = layer.root.getBoundingClientRect();
    const { textX, textY } = CLASS_TOOLTIP_LAYOUT, width = 184, height = canvas.getLineHeight() + 16;
    const y = anchorY - height < 0 ? anchorY + 32 : anchorY - height;
    const tooltip = layer.createWindow(Math.max(0, Math.min(x, canvas.width - width)) - layer.toUI(root.left), y - layer.toUI(root.top), width, height, layer.root);
    const strings = layer.getManager().strings.sysStrings;
    const label = strings[SysString_T.ClassAbbreviation];
    const value = strings[(classId < 88 ? SysString_T.HumanFighter : CLASS_NAME_OFFSET) + classId];

    tooltip.classList.add("ndom-opaque", "ndom-tooltip");
    tooltip.setAttribute("role", "tooltip");
    tooltip.setAttribute("aria-label", `${label} : ${value}`);
    tooltip.style.zIndex = "2147483647";
    tooltip.style.pointerEvents = "none";
    tooltip.style.overflow = "hidden";

    NCTooltip.createDOMFrame(layer, tooltip, width, height);
    layer.text(tooltip, label, NWindowStyle.MUTED_LABEL_COLOR, undefined, textX, textY);
    layer.text(tooltip, " : ", NWindowStyle.DEFAULT_COLOR, undefined, textX + layer.measureText(label), textY);
    layer.text(tooltip, value, NWindowStyle.VALUE_COLOR, undefined, textX + layer.measureText(label) + layer.measureText(" : "), textY);
    return tooltip;
}

export class NCListCtrl {
    public static getTextures() { return ([SKIN_SLOTS.listSelect, SKIN_SLOTS.listSelectEnd] as string[]).concat(
        ["tab1", "tab2", "tab3", "tab1_down", "tab2_down", "tab3_down"].map(name => `${TEX_LIST}${name}`),
        [1, 2, 3].map(index => `?${TEX_LIST}tab${index}_over`),
        ["L2UI_CH3.Etc.textbackline"],
        arrClassIcons,
        NDOM_SCROLL_TEXTURES,
        NCTooltip.getTextures()
    ); }
    public readonly element: HTMLDivElement;
    public onDoubleClick: (row: ListRow_T) => void = null;
    public onSelection: (row: ListRow_T) => void = null;
    public onTooltip: (row: ListRow_T) => TooltipInfo_T = null;
    protected readonly list: NDomScrollPane_T;
    protected readonly headers: HTMLDivElement[] = [];
    protected strings: GameStrings_T;
    protected rows: ListRow_T[] = [];
    protected selectedIndex = -1;
    protected hoverIndex = -1;
    protected ascending: boolean[];
    protected tooltip: HTMLDivElement = null;
    protected tooltipRow: ListRow_T = null;
    protected isHeld = false;

    public constructor(protected readonly layer: NDomLayer, parent: HTMLElement, x: number, y: number, protected readonly width: number, protected readonly height: number, protected readonly columns: ListColumn_T[], protected readonly rowHeight: number = 17, protected readonly visibleRows: number = Math.ceil((height - 19) / rowHeight), protected readonly headerHeight: number = 19) {
        this.strings = layer.getManager().strings;
        this.ascending = columns.map(() => true);
        this.element = layer.createWindow(x, y, width, height, parent);
        this.list = layer.scrollPane(this.element, 0, this.headerHeight, width, height - this.headerHeight, rowHeight, false, visibleRows);
        this.list.content.style.width = `${width}px`;
        this.list.tabIndex = -1;
        this.list.setAttribute("role", "listbox");
        const setScroll = this.list.setScroll;

        this.list.setScroll = (position, isClamped = true) => {
            const previous = this.list.getScroll();

            setScroll(position, isClamped);
            if (this.list.getScroll() !== previous) this.hoverIndex = -1;
            this.list.content.style.top = "0px";
            this.paintRows();
        };
        this.list.addEventListener("mousedown", event => {
            if (event.button !== 0 && event.button !== 2) return;
            if (event.target !== this.list && !this.list.content.contains(event.target as Node)) return;

            event.preventDefault();
            this.list.focus();
            if (event.button !== 0) return;

            this.selectedIndex = this.hoverIndex = this.hitRow(event.clientX, event.clientY);
            this.paintRows();
            layer.beginDrag(moveEvent => {
                if (document.activeElement !== this.list) return;

                this.hoverIndex = this.hitRow(moveEvent.clientX, moveEvent.clientY);
                this.showTooltip();
            }, () => this.isHeld = false);
            this.isHeld = true;
            const row = this.getSelectedRow();

            if (this.onSelection) this.onSelection(row);
            if (event.detail === 2 && row && this.onDoubleClick) this.onDoubleClick(row);
        });
        this.list.addEventListener("mousemove", event => {
            if (event.target !== this.list && !this.list.content.contains(event.target as Node)) { this.hideTooltip(); return; }
            if (!(event.buttons & 1) || (this.isHeld && document.activeElement === this.list)) this.hoverIndex = this.hitRow(event.clientX, event.clientY);
            this.showTooltip();
        });
        this.list.addEventListener("mouseenter", () => this.showTooltip());
        this.list.addEventListener("mouseleave", () => this.hideTooltip());
        this.list.addEventListener("contextmenu", event => event.preventDefault());
        let columnX = 0;

        columns.forEach((column, index) => {
            const header = layer.button(this.element, columnX, 0, column.width, headerHeight, null, null, null, null, () => this.sort(index));
            const face = layer.createWindow(0, 0, column.width, headerHeight, header);
            let isDown = false, isHover = false;
            const paint = () => this.paintHeader(face, column.width, this.strings.sysStrings[column.label], isDown && isHover ? "_down" : isHover ? "_over" : "");

            face.style.pointerEvents = "none";
            header.dataset.listColumn = String(index);
            header.setAttribute("aria-label", this.strings.sysStrings[column.label]);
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
            header.addEventListener("wheel", event => this.list.setScroll(this.list.getScroll() + Math.sign(event.deltaY) * this.rowHeight));
            this.headers.push(face);
            paint();
            columnX += column.width;
        });
        this.paintRows();
    }

    public getSelectedRow() { return this.rows[this.selectedIndex] || null; }
    public getRows() { return this.rows; }
    public getScroll() { return this.list.getScroll(); }
    public setScroll(position: number) { this.list.setScroll(position); }
    public hide() {
        if (this.isHeld) this.layer.cancelDrag();
        this.hideTooltip();
    }
    public hideTooltip() {
        if (this.tooltip) this.tooltip.remove();
        this.tooltip = null;
        this.tooltipRow = null;
    }

    public setStrings(strings: GameStrings_T) {
        this.strings = strings;
        this.headers.forEach((header, index) => this.paintHeader(header, this.columns[index].width, strings.sysStrings[this.columns[index].label], ""));
        this.paintRows();
    }

    public clear() { this.setRows([], true); }
    public setRows(rows: ListRow_T[], isReset = false) {
        this.rows = rows;
        if (isReset) { this.selectedIndex = this.hoverIndex = -1; this.list.setScroll(0); }
        this.list.setContentHeight(rows.length * this.rowHeight);
        this.list.content.style.top = "0px";
        this.paintRows();
    }

    protected hitRow(clientX: number, clientY: number) {
        const rect = this.list.getBoundingClientRect();
        const x = this.layer.toUI(clientX - rect.left), y = this.layer.toUI(clientY - rect.top);
        const slot = Math.floor(y / this.rowHeight), index = slot + this.list.getScroll() / this.rowHeight;

        return x >= 0 && x <= this.width && y >= 0 && y <= this.height - this.headerHeight && slot < this.visibleRows && index < this.rows.length ? index : -1;
    }

    protected sort(column: number) {
        const selected = this.getSelectedRow(), direction = this.ascending[column] ? 1 : -1;

        this.rows.sort((a, b) => {
            if (this.columns[column].numeric) return ((parseInt(a.cells[column], 10) || 0) - (parseInt(b.cells[column], 10) || 0)) * direction;

            const left = a.cells[column].replace(/[A-Z]/g, value => value.toLowerCase());
            const right = b.cells[column].replace(/[A-Z]/g, value => value.toLowerCase());

            return (left < right ? -1 : left > right ? 1 : 0) * direction;
        });
        this.ascending[column] = !this.ascending[column];
        if (selected) this.selectedIndex = this.rows.indexOf(selected);
        this.paintRows();
    }

    protected paintRows() {
        const parent = this.list.content, layer = this.layer, first = this.list.getScroll() / this.rowHeight, visibleRows = this.visibleRows, top = this.headerHeight - this.headerHeight;

        this.hideTooltip();
        parent.replaceChildren();
        parent.style.height = `${this.height - this.headerHeight}px`;
        this.paintRowBacks(parent);
        for (let visible = 0; visible < visibleRows; visible++) {
            const index = first + visible, row = this.rows[index];

            if (!row) break;
            if (index === this.selectedIndex) this.paintSelection(parent, top + visible * this.rowHeight);
            let x = 0;

            this.columns.forEach((column, cellIndex) => {
                const cell = layer.createWindow(x, top + visible * this.rowHeight + 2, column.width, 15, parent);

                cell.style.overflow = "hidden";
                cell.dataset.listRow = String(row.id);
                cell.dataset.listCell = String(cellIndex);
                this.paintCell(cell, row, cellIndex, column);
                x += column.width;
            });
        }
        this.showTooltip();
    }

    protected paintHeader(parent: HTMLElement, width: number, text: string, state: string) { paintListColumn(this.layer, parent, width, text, state); }

    protected paintRowBacks(parent: HTMLElement) {
        for (let visible = 1; visible <= this.visibleRows; visible += 2)
            this.layer.tile(parent, 0, visible * this.rowHeight - 1, this.width, this.rowHeight, 0, 0, 8, 15, "L2UI_CH3.Etc.textbackline");
    }

    protected paintSelection(parent: HTMLElement, y: number) { paintListSelection(this.layer, parent, this.width, y, this.rowHeight); }

    protected paintCell(cell: HTMLElement, row: ListRow_T, cellIndex: number, column: ListColumn_T) {
        if (column.isClass) this.layer.tile(cell, Math.trunc(column.width / 2) - 5, 1, 11, 11, 0, 0, 11, 11, getClassIcon(row.classId));
        else this.layer.text(cell, row.cells[cellIndex], NWindowStyle.DEFAULT_COLOR, undefined, 10, 1);
    }

    protected showTooltip() {
        const row = this.rows[this.hoverIndex];

        const hovered = this.list.querySelector(":scope > :hover");

        if (this.hoverIndex !== this.selectedIndex || !row || (row.classId === undefined && !row.tooltip && !this.onTooltip) || !this.list.matches(":hover") || (hovered && hovered !== this.list.content) || this.element.closest("[hidden]")) { this.hideTooltip(); return; }
        if (this.tooltipRow === row) return;

        this.hideTooltip();
        const info = this.onTooltip?.(row) ?? row.tooltip;
        if (!info && row.classId === undefined) return;

        const rect = this.list.getBoundingClientRect();
        const x = this.layer.toUI(rect.left);
        const y = this.layer.toUI(rect.top) + (this.hoverIndex - this.list.getScroll() / this.rowHeight) * this.rowHeight + this.headerHeight - this.headerHeight + 3;

        this.tooltipRow = row;
        this.tooltip = info ? rowTooltip.createDOM(this.layer, this.layer.root, x, y, info) : createClassTooltip(this.layer, row.classId, x, y); // row tooltip 0x10031b10
    }
}

export default NCListCtrl;
