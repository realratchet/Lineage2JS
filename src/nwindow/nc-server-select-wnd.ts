import { type default as NDomLayer, NDOM_SCROLL_TEXTURES } from "./ndom";
import NCHtmlViewer from "@chronicle/nwindow/nc-html-viewer";
import NCScrollBar from "./nc-scroll-bar";
import { SCROLLBAR_METRICS } from "@chronicle/nwindow/control-style";
import { FontType_T } from "./nwindow-canvas";
import { SKIN_SLOTS } from "./skin-textures";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const TEXT_COLOR = NWindowStyle.DEFAULT_COLOR;
const HEADER_COLOR = NWindowStyle.LABEL_COLOR;
const TEX_SELECT_BACK = "L2UI_CH3.Serverselectwnd.Serverselect_back";
const TEX_INFO_BACK = "L2UI_CH3.Serverselectwnd.Serverinfo_back";
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;
const TEX_TEXTBACKLINE = "L2UI_CH3.Etc.textbackline";
const TEX_TEXTSELECT = SKIN_SLOTS.listSelect;
const TEX_TEXTSELECT2 = SKIN_SLOTS.listSelectEnd;
const TEX_SANDGLASS = "symbol.sandglass";
const TEX_TABS = ["L2UI_CH3.ListCtrl.tab1", "L2UI_CH3.ListCtrl.tab2", "L2UI_CH3.ListCtrl.tab3"];
const CONNECT_RESET_INTERVAL = 3000;

export type ServerRow_T = { id: number, isUp: boolean, currentPlayers: number, maxPlayers: number, pvp: boolean, ageLimit: number, isTestServer: boolean, bits: number, ping?: number };
type ServerItem_T = ServerRow_T & { ping: number };

type Column_T = { header: number, x: number, width: number };
type Cell_T = { text: string, color: number, texture?: string };
type Traffic_T = { id: number, color: number };

const COLUMNS: Column_T[] = [ // NCServerSelectWnd::OnCreate 0x1010195d-0x10101e7a, GLanguageType != 2 widths.
    { header: SysString_T.Number, x: 0, width: 32 },
    { header: SysString_T.ServerName, x: 32, width: 111 },
    { header: SysString_T.Traffic, x: 143, width: 59 },
    { header: SysString_T.Ping, x: 202, width: 49 },
    { header: SysString_T.ServerType, x: 251, width: 49 }
];

function getNumberText(number: number) { return number <= 9 ? `0${number}` : `${number}`; }

function getPingBucket(ping: number) { // Quality sort 0x10100df0: ping < 10, 10..50 and 51..9998 are each re-sorted by player count.
    if (ping < 10) return 0;
    if (ping > 50 && ping < 9999) return 2;

    return ping < 9999 ? 1 : 3;
}

export class NCServerSelectListCtrl { // NCServerSelectListCtrl: NCListCtrl 300x274, header 19, 15 rows of 17; paint 0x10022ad0.
    public static getTextures(): string[] { return [TEX_TEXTBACKLINE, TEX_TEXTSELECT, TEX_TEXTSELECT2, ...TEX_TABS, ...NDOM_SCROLL_TEXTURES, TEX_SANDGLASS]; }

    public readonly element: HTMLDivElement;
    public onActivate: () => void = null;
    public onSelect: (index: number) => void = null;

    protected readonly layer: NDomLayer;
    protected readonly body: HTMLDivElement;
    protected readonly scrollBar: NCScrollBar;
    protected readonly skin = { rect: [8, 10, 300, 274], columns: COLUMNS, visibleRows: 15, rowHeight: 17, headerHeight: 19 };
    protected items: Cell_T[][] = [];
    protected selected = -1;
    protected get scroll() { return this.scrollBar.position; }

    public constructor(layer: NDomLayer, parent: HTMLElement) {
        const manager = layer.getManager();
        const { rect: [x, y, width, height], columns, visibleRows, rowHeight, headerHeight } = this.skin;

        this.layer = layer;
        this.element = layer.createWindow(x, y, width, height, parent);
        this.element.style.overflow = "hidden";

        for (let i = 1; i <= visibleRows; i += 2)
            layer.tile(this.element, 0, rowHeight * i + headerHeight - 1, width, rowHeight, 0, 0, 8, 15, TEX_TEXTBACKLINE); // 0x10022b78

        this.body = layer.createWindow(0, 0, width, height, this.element);

        for (const column of columns) { // NCHeaderCtrl paint 0x10022820: tab1/tab2/tab3 three-slice (source 8x19), label centred +1.
            const header = layer.createWindow(column.x, 0, column.width, headerHeight, this.element);
            const label = manager.getSysString(column.header);

            header.style.overflow = "hidden";
            layer.tile(header, 0, 0, 8, headerHeight, 0, 0, 8, 19, TEX_TABS[0]);
            layer.tile(header, 8, 0, column.width - 16, headerHeight, 0, 0, 8, 19, TEX_TABS[1]);
            layer.tile(header, column.width - 8, 0, 8, headerHeight, 0, 0, 8, 19, TEX_TABS[2]);
            layer.text(header, label, HEADER_COLOR, FontType_T.SMALL, Math.trunc(column.width * 0.5 - Math.trunc(layer.measureText(label) / 2)), Math.trunc(headerHeight * 0.5 - Math.trunc(manager.canvas.getLineHeight() / 2)) + 1);
        }

        this.scrollBar = new NCScrollBar(layer, this.element, width - SCROLLBAR_METRICS.width, headerHeight, height - headerHeight);
        this.scrollBar.onScroll = () => this.update();
        this.element.addEventListener("wheel", event => this.scrollBar.scrollBy(Math.sign(event.deltaY)));

        this.body.addEventListener("mousedown", event => {
            if (event.button !== 0) return;

            const index = this.getRowAt(event.clientY);

            this.selected = index;
            this.update();
            if (index < 0) return;

            this.layer.getManager().playButtonSound(true);
            if (this.onSelect) this.onSelect(index);
            if (event.detail === 2 && this.onActivate) this.onActivate();
        });
    }

    protected getRowAt(clientY: number) {
        const { visibleRows, rowHeight, headerHeight } = this.skin;
        const index = Math.floor((this.layer.toUI(clientY - this.element.getBoundingClientRect().top) - headerHeight) / rowHeight);

        return index < 0 || index >= visibleRows || index + this.scroll >= this.items.length ? -1 : index + this.scroll;
    }

    public getSelected() { return this.selected; }

    public setPing(index: number, ping: number) {
        const cell = this.items[index][3];

        if (!cell) return;

        cell.text = String(ping);
        this.update();
    }

    public setItems(items: Cell_T[][]) {
        this.items = items;
        this.selected = -1;
        this.scrollBar.setRange(items.length, this.skin.visibleRows);
        if (this.scroll) this.scrollBar.setPosition(0);
        else this.update();
    }

    public select(index: number) {
        if (index < 0 || index >= this.items.length) return;

        this.selected = index;
        this.update();
    }

    protected paintRowBackground(index: number, y: number) {
        if (index !== this.selected) return;
        const { rect: [, , width], rowHeight } = this.skin;

        this.layer.tile(this.body, 1, y, width - 49, rowHeight, 0, 0, 16, 13, TEX_TEXTSELECT);
        this.layer.tile(this.body, width - 48, y, 32, rowHeight, 0, 0, 32, 13, TEX_TEXTSELECT2);
    }

    protected update() {
        const layer = this.layer, { columns, visibleRows, rowHeight, headerHeight } = this.skin;

        this.body.replaceChildren();

        this.items.slice(this.scroll, this.scroll + visibleRows).forEach((cells, row) => {
            const y = row * rowHeight + headerHeight - 1;

            this.paintRowBackground(this.scroll + row, y);
            cells.forEach((cell, index) => {
                const column = columns[index];

                if (cell.texture) layer.tile(this.body, column.x + (column.width >> 1) - 5, row * rowHeight + 21, 10, 12, 0, 0, 10, 12, cell.texture); // 0x10022e31
                if (!cell.text) return;

                const clip = layer.createWindow(column.x, y + 3, column.width, 15, this.body);

                clip.style.overflow = "hidden";
                layer.text(clip, cell.text, cell.color, FontType_T.SMALL, 10, 1);
            });
        });
    }
}

export class NCServerSelectWnd { // NCServerSelectWnd: 316x330, OnCreate 0x10101860, paint 0x101004d0, OnCommand 0x100ffd70.
    public static getTextures(): string[] { return [TEX_SELECT_BACK, TEX_BUTTON, TEX_BUTTON_DOWN, `?${TEX_BUTTON}_over`, ...NCServerSelectListCtrl.getTextures()]; }

    public readonly element: HTMLDivElement;
    public onSelect: (serverId: number) => void = null;
    public onCancel: () => void = null;

    protected readonly layer: NDomLayer;
    protected readonly list: NCServerSelectListCtrl;
    protected rows: ServerItem_T[] = [];
    protected topServerId = -1;
    protected isSent = false;

    public constructor(layer: NDomLayer, parent: HTMLElement) {
        const manager = layer.getManager();

        this.layer = layer;
        this.element = layer.createWindow(0, 0, 316, 330, parent);
        this.element.tabIndex = -1;
        this.element.style.outline = "none";

        layer.tile(this.element, 0, 0, 316, 330, 0, 0, 316, 330, TEX_SELECT_BACK);

        this.list = new NCServerSelectListCtrl(layer, this.element);
        this.list.onActivate = () => this.connect();

        layer.button(this.element, 41, 297, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Quality), () => this.sortByQuality());
        layer.button(this.element, 121, 297, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.OK), () => this.connect());
        layer.button(this.element, 201, 297, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Cancel), () => { if (this.onCancel) this.onCancel(); });

        this.element.addEventListener("keydown", event => {
            if (event.key !== "Enter") return;

            this.layer.getManager().playButtonSound(true);
            this.connect();
        });

        window.setInterval(() => { this.isSent = false; }, CONNECT_RESET_INTERVAL); // Timer 0xf019 (0x10101898) clears the connect flag [+0x10c] every 3000 ms.
    }

    public setVisible(isVisible: boolean) {
        this.element.hidden = !isVisible;

        if (isVisible) this.element.focus();
    }

    public setServers(rows: ServerRow_T[], lastServerId: number) {
        this.rows = rows.map(row => ({ ...row, ping: row.ping ?? 9999 }));
        this.topServerId = this.rows.some(row => row.id === lastServerId) ? lastServerId : 0;
        this.updateItems();
        this.list.select(Math.max(0, this.rows.findIndex(row => row.id === lastServerId)));
    }

    public setServerPing(serverId: number, ping: number) {
        const index = this.rows.findIndex(row => row.id === serverId);

        if (index < 0) return;

        this.rows[index].ping = ping;
        this.list.setPing(index, ping);
    }

    protected getTraffic(row: ServerRow_T): Traffic_T {
        if (!row.isUp) return { id: SysString_T.Down, color: NWindowStyle.RED_COLOR };
        if (row.maxPlayers <= 0) return { id: SysString_T.TrafficNormal, color: NWindowStyle.SERVER_TRAFFIC_NORMAL_COLOR };

        return this.getLoadTraffic(row.currentPlayers / row.maxPlayers * 100, row.currentPlayers);
    }

    protected getLoadTraffic(ratio: number, players: number): Traffic_T { // AddServer C4 0x101007d0.
        if (ratio >= 80 || players >= 3700) return { id: SysString_T.TrafficHeavy, color: NWindowStyle.SERVER_TRAFFIC_HEAVY_COLOR };
        if (ratio <= 50) return { id: SysString_T.TrafficLight, color: NWindowStyle.SERVER_TRAFFIC_LIGHT_COLOR };

        return { id: SysString_T.TrafficNormal, color: NWindowStyle.SERVER_TRAFFIC_NORMAL_COLOR };
    }

    protected updateItems() {
        const manager = this.layer.getManager();

        this.list.setItems(this.rows.map(row => {
            const traffic = this.getTraffic(row);

            return this.getCells(row, { text: manager.getSysString(traffic.id), color: traffic.color });
        }));
    }

    protected getCells(row: ServerItem_T, traffic: Cell_T): Cell_T[] { // AddServer 0x100ffe30, 0x1010070b
        const number = row.id, hideNumber = row.bits & 8, test = row.isTestServer, color = TEXT_COLOR;
        const nameId = hideNumber ? 127 : test ? 126 : number;

        return [
            { text: hideNumber ? "" : test ? "1" : getNumberText(number), color },
            { text: this.layer.getManager().strings.serverNames[nameId] || String(row.id), color },
            traffic,
            { text: String(row.ping), color },
            { text: null, color, texture: row.bits & 2 ? TEX_SANDGLASS : null } // C4 0x10100a38
        ];
    }

    protected sortByQuality() {
        const rows = this.rows;

        if (rows.length === 0) return;

        const top = Math.max(0, rows.findIndex(row => row.id === this.topServerId));

        [rows[0], rows[top]] = [rows[top], rows[0]];

        const rest = rows.slice(1).sort((a, b) => a.ping - b.ping);

        rest.sort((a, b) => {
            const bucket = getPingBucket(a.ping);

            return bucket - getPingBucket(b.ping) || (bucket < 3 ? a.currentPlayers - b.currentPlayers : 0);
        });

        this.rows = [rows[0], ...rest];
        this.updateItems();
        this.list.select(0);
    }

    protected connect() { // 0x10100bf0.
        const row = this.rows[this.list.getSelected()];

        if (!row || this.isSent) return;

        this.isSent = true;

        if (this.onSelect) this.onSelect(row.id);
    }
}

export class NCServerInfoWnd { // NCServerInfoWnd: 316x205, paint 0x101011f0; NCHtmlViewer at (7, 7, W - 14, H - 14).
    public static getTextures(): string[] { return [TEX_INFO_BACK, ...NCHtmlViewer.getTextures()]; }

    public readonly element: HTMLDivElement;
    public readonly viewer: NCHtmlViewer;

    public constructor(layer: NDomLayer, parent: HTMLElement) {
        this.element = layer.createWindow(0, 337, 316, 205, parent);

        layer.tile(this.element, 0, 0, 316, 205, 0, 0, 316, 205, TEX_INFO_BACK);

        this.viewer = new NCHtmlViewer(layer, this.element, 7, 7, 316 - 14, 205 - 14);
    }

    public setVisible(isVisible: boolean) { this.element.hidden = !isVisible; }
}

export class NCLoginServerWnd { // NCLoginServerWnd: invisible 316x542 container, OnCreate 0x1009e120.
    public static getTextures(): string[] { return [...NCServerSelectWnd.getTextures(), ...NCServerInfoWnd.getTextures()]; }

    public readonly element: HTMLDivElement;
    public readonly serverSelect: NCServerSelectWnd;
    public readonly serverInfo: NCServerInfoWnd | null;
    public onSelect: (serverId: number) => void = null;
    public onCancel: () => void = null;

    protected readonly layer: NDomLayer;

    public constructor(layer: NDomLayer) {
        this.layer = layer;
        this.element = layer.createWindow(0, 0, 316, 542);

        this.serverSelect = this.createServerSelect();
        this.serverInfo = this.createServerInfo();

        this.serverSelect.onSelect = serverId => { if (this.onSelect) this.onSelect(serverId); };
        this.serverSelect.onCancel = () => { if (this.onCancel) this.onCancel(); };
    }

    protected createServerSelect() { return new NCServerSelectWnd(this.layer, this.element); }
    protected createServerInfo(): NCServerInfoWnd | null { return new NCServerInfoWnd(this.layer, this.element); }

    public placeOnScreen(screenWidth: number, screenHeight: number) { // NCLoginWnd::OnCreate 0x1009fc81: halves of the NCLoginWnd area (W, H - 52), matching the L2.4_20 capture.
        this.layer.place(this.element, Math.trunc(screenWidth / 2) - 158, Math.trunc((screenHeight - 52) / 2) - 271);
    }

    public setVisible(isVisible: boolean) {
        this.element.hidden = !isVisible;
        this.serverSelect.setVisible(isVisible);
    }

    public setServers(rows: ServerRow_T[], lastServerId: number) { this.serverSelect.setServers(rows, lastServerId); }
}

export default NCLoginServerWnd;
