import { type default as NDomLayer, getWheelDelta } from "./ndom";
import { SCROLLBAR_METRICS } from "@chronicle/nwindow/control-style";
import { SKIN_SLOTS } from "@chronicle/nwindow/skin-textures";

const { width, thumbX, thumbWidth, thumbCapHeight, thumbCenterSourceHeight, minThumbHeight } = SCROLLBAR_METRICS;

export abstract class NCItemListWndBase<T> {
    public readonly element: HTMLDivElement;
    public list: HTMLDivElement;
    protected content: HTMLDivElement;
    protected items: T[] = [];
    protected scroll = 0;
    protected selected = -1;
    protected generation = 0;
    protected thumb: HTMLDivElement;
    protected thumbCenter: HTMLDivElement;
    protected thumbBottom: HTMLDivElement;
    protected thumbLength = 0;
    protected readonly contentWidth: number;
    protected readonly track: number;

    protected constructor(protected readonly layer: NDomLayer, w: number, h: number, protected readonly rect: number[], protected readonly rows: number) {
        this.element = layer.createWindow(0, 0, w, h);
        this.element.hidden = true;
        this.contentWidth = rect[2] - width;
        this.track = rect[3] - 2 * width;
    }

    protected createList(hitTop: number, hitPitch: number, onSelect: (row: T) => void) {
        const { layer, contentWidth, rect: [listX, listY, listWidth, listHeight] } = this;

        this.list = layer.createWindow(listX, listY, listWidth, listHeight, this.element);
        this.list.style.overflow = "hidden";
        this.content = layer.createWindow(0, 0, contentWidth, listHeight, this.list);
        this.content.style.overflow = "hidden";
        this.thumb = layer.createWindow(contentWidth, width, width, 0, this.list);
        layer.tile(this.thumb, thumbX, 0, thumbWidth, thumbCapHeight, 0, 0, thumbWidth, thumbCapHeight, SKIN_SLOTS.scrollThumbTop);
        this.thumbCenter = layer.tile(this.thumb, thumbX, thumbCapHeight, thumbWidth, thumbCapHeight, 0, 0, thumbWidth, thumbCenterSourceHeight, SKIN_SLOTS.scrollThumbCenter);
        this.thumbBottom = layer.tile(this.thumb, thumbX, thumbCapHeight, thumbWidth, thumbCapHeight, 0, 0, thumbWidth, thumbCapHeight, SKIN_SLOTS.scrollThumbBottom);
        [-1, 1].forEach(direction => {
            const up = direction < 0;
            const button = layer.button(this.list, contentWidth, up ? 0 : listHeight - width, width, width, up ? SKIN_SLOTS.scrollUp : SKIN_SLOTS.scrollDown, up ? SKIN_SLOTS.scrollUpDown : SKIN_SLOTS.scrollDownDown);

            button.addEventListener("mousedown", event => {
                if (event.button === 0) this.setScroll(this.scroll + direction);
            });
        });
        this.thumb.addEventListener("mousedown", event => {
            if (event.button !== 0) return;

            event.preventDefault();
            const startY = layer.toUI(event.clientY), startPosition = this.thumb.offsetTop - width;

            layer.beginDrag(moveEvent => {
                const travel = this.track - this.thumbLength;

                if (travel <= 0) return;
                const position = Math.max(0, Math.min(travel, Math.trunc(startPosition + layer.toUI(moveEvent.clientY) - startY)));

                if (position === this.thumb.offsetTop - width) return;
                this.setScroll(Math.trunc(position * Math.max(0, this.items.length - this.rows) / travel));
                layer.place(this.thumb, contentWidth, width + position);
            });
        });
        this.list.addEventListener("wheel", event => {
            event.preventDefault();
            this.setScroll(this.scroll - getWheelDelta(event));
        });
        this.list.addEventListener("mousedown", event => {
            if (event.button !== 0 || event.detail === 2 || this.thumb.contains(event.target as Node) || (event.target as HTMLElement).closest(".ndom-button")) return;

            event.preventDefault();
            const rect = this.list.getBoundingClientRect(), x = layer.toUI(event.clientX - rect.left), y = layer.toUI(event.clientY - rect.top);

            if (x < 0 || x > listWidth || y < 0 || y > listHeight) this.selected = -1;
            else if (x < listWidth && y >= hitTop) {
                const index = Math.trunc((y - hitTop) / hitPitch);

                if (index < this.rows && this.scroll + index < this.items.length) this.selected = this.scroll + index;
            }
            onSelect(this.items[this.selected]);
        });
        this.updateScroll();
    }

    public isVisible() { return !this.element.hidden; }
    public getItems() { return this.items; }
    public getScroll() { return this.scroll; }
    public getSelectedIndex() { return this.selected; }
    public setVisible(visible: boolean) {
        this.element.hidden = !visible;
        if (!visible) this.generation++;
    }

    public setScroll(position: number) {
        this.scroll = Math.max(0, Math.min(Math.trunc(position), this.items.length - this.rows));
        this.updateScroll();
        this.paintRows();
    }

    protected async showRows(getIcon: (row: T) => string) {
        const generation = ++this.generation;

        this.scroll = 0;
        this.selected = -1;
        this.content.replaceChildren();
        this.updateScroll();
        this.setVisible(true);
        this.layer.activate(this.element);
        this.element.focus();
        await this.layer.loadTextures([...new Set(this.items.map(getIcon).filter(path => !!path))]);
        if (generation === this.generation) this.paintRows();
    }

    protected updateScroll() {
        const { rows, track } = this;

        this.thumb.hidden = this.items.length <= rows;
        if (this.thumb.hidden) return;

        this.thumbLength = Math.max(minThumbHeight, Math.trunc(rows * track / this.items.length));
        this.layer.place(this.thumb, this.contentWidth, width + Math.trunc((track - this.thumbLength) * this.scroll / (this.items.length - rows)), width, this.thumbLength);
        const centerLength = Math.max(0, this.thumbLength - 2 * thumbCapHeight);

        this.layer.place(this.thumbCenter, thumbX, thumbCapHeight, thumbWidth, centerLength);
        this.layer.setTile(this.thumbCenter, thumbWidth, centerLength, 0, 0, thumbWidth, thumbCenterSourceHeight, SKIN_SLOTS.scrollThumbCenter);
        this.layer.place(this.thumbBottom, thumbX, this.thumbLength - thumbCapHeight);
    }

    protected abstract paintRows(): void;
}

export default NCItemListWndBase;
