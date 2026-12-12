import NDomLayer from "./ndom";

const keyRepeatPeriod = 200 * Math.fround(0.001);

const arrFrameTextures = Array.from({ length: 18 }, (_, index) => `L2UI_CH3.multiedit.M_inputbox0${index % 9 + 1}${index >= 9 ? "_disable" : ""}`);
const arrScrollTextures = ["ScrollBarUpBtn", "ScrollBarUpOnBtn", "ScrollBarDownBtn", "ScrollBarDownOnBtn", "SliderBarTop", "SliderBarCenter", "SliderBarBottom"].map(name => `L2UI_CH3.ScrollBar.${name}`);

function normalizeValue(value: string) { return value.replace(/\r\n?/g, "\n"); }

function rawIndex(value: string, index: number) {
    let offset = 0;

    for (let i = 0; i < index && offset < value.length; i++, offset++)
        if (value[offset] === "\r" && value[offset + 1] === "\n") offset++;

    return offset;
}

export class CHtmlMultiEdit {
    public static getTextures(): string[] { return [...arrFrameTextures, ...arrScrollTextures]; }
    public readonly element: HTMLDivElement;
    public readonly input: HTMLTextAreaElement;
    protected readonly layer: NDomLayer;
    protected readonly width: number;
    protected readonly height: number;
    protected readonly arrSlices: HTMLDivElement[];
    protected readonly thumb: HTMLDivElement;
    protected readonly thumbCenter: HTMLDivElement;
    protected readonly thumbBottom: HTMLDivElement;
    protected readonly rowHeight: number;
    protected value = "";
    protected pasteValue: string = null;
    protected inputStart = 0;
    protected inputEnd = 0;
    protected inputHeight = 0;
    protected thumbPosition = 0;
    protected thumbLength = 0;
    protected repeatElapsed = 0;
    protected repeatDirection = 0;
    protected isRepeatPressed = false;

    public constructor(layer: NDomLayer, parent: HTMLElement, x: number, y: number, width = 50, height = 40) {
        this.layer = layer;
        this.width = width;
        this.height = height;
        this.rowHeight = layer.getManager().canvas.getLineHeight() + 2;

        this.element = layer.createWindow(x, y, width, height, parent);
        this.element.style.overflow = "hidden";
        this.arrSlices = Array.from({ length: 9 }, (_, index) => {
            const column = index % 3, row = Math.trunc(index / 3), w = column === 1 ? width - 8 : 4, h = row === 1 ? height - 8 : 4;
            const path = arrFrameTextures[index + 9], image = layer.getManager().canvas.getTexture(path), corner = column !== 1 && row !== 1;

            return layer.tile(this.element, column === 2 ? width - 4 : column * 4, row === 2 ? height - 4 : row * 4, w, h, 0, 0, corner ? 4 : image.width, corner ? 4 : image.height, path);
        });

        this.input = document.createElement("textarea");
        this.input.className = "ndom-input ndom-multi-edit";
        this.input.spellcheck = false;
        this.input.style.lineHeight = `${this.rowHeight}px`;
        layer.place(this.input, 0, 0, width - 15, height);
        this.element.appendChild(this.input);

        this.input.addEventListener("focus", () => this.paintFrame());
        this.input.addEventListener("blur", () => this.paintFrame());
        this.input.addEventListener("paste", event => { this.pasteValue = event.clipboardData.getData("text/plain"); });
        this.input.addEventListener("beforeinput", () => { this.inputStart = this.input.selectionStart; this.inputEnd = this.input.selectionEnd; });
        this.input.addEventListener("input", event => this.updateValue(event as InputEvent));
        this.input.addEventListener("scroll", () => this.updateThumb());

        this.createArrow(0, -1);
        this.createArrow(height - 15, 1);
        this.thumb = layer.createWindow(width - 15, 15, 15, Math.max(height - 30, 0), this.element);
        layer.tile(this.thumb, 0, 0, 15, 8, 0, 0, 15, 8, arrScrollTextures[4]);
        this.thumbCenter = layer.tile(this.thumb, 0, 8, 15, 8, 0, 0, 15, 8, arrScrollTextures[5]);
        this.thumbBottom = layer.tile(this.thumb, 0, 8, 15, 8, 0, 0, 15, 8, arrScrollTextures[6]);
        this.thumb.addEventListener("mousedown", event => this.beginThumbDrag(event));
        this.element.addEventListener("wheel", event => {
            event.stopPropagation();
            if (event.target === this.input) return;

            event.preventDefault();
            const rows = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? Math.trunc(event.deltaY) : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? Math.trunc(event.deltaY * this.input.clientHeight / this.rowHeight) : Math.trunc(event.deltaY / 120);

            this.scrollRows(rows);
        }, { passive: false });
        this.updateThumb();
    }

    public getValue() { return this.value; }

    public setValue(value: string) {
        this.value = value;
        this.input.value = value;
        this.updateThumb();
    }

    protected updateValue(event: InputEvent = null) {
        const previous = normalizeValue(this.value), current = this.input.value;
        let start = 0, end = previous.length, nextEnd = current.length;

        while (start < end && start < nextEnd && previous[start] === current[start]) start++;
        while (end > start && nextEnd > start && previous[end - 1] === current[nextEnd - 1]) { end--; nextEnd--; }

        let inserted = current.slice(start, nextEnd);

        if (event && (event.inputType === "insertLineBreak" || event.inputType === "insertParagraph")) inserted = inserted.replace(/\n/g, "\r\n");
        if (event && event.inputType === "insertFromPaste" && this.pasteValue !== null && normalizeValue(this.pasteValue) === inserted) inserted = this.pasteValue;

        let nextValue = this.value.slice(0, rawIndex(this.value, start)) + inserted + this.value.slice(rawIndex(this.value, end));
        const replacement = !event ? null : event.inputType === "insertFromPaste" ? this.pasteValue : event.inputType === "insertLineBreak" || event.inputType === "insertParagraph" ? "\r\n" : event.inputType === "insertText" ? event.data : null;

        if (replacement !== null) {
            const candidate = this.value.slice(0, rawIndex(this.value, this.inputStart)) + replacement + this.value.slice(rawIndex(this.value, this.inputEnd));

            if (normalizeValue(candidate) === current) nextValue = candidate;
        }
        this.value = nextValue;
        this.pasteValue = null;
        this.updateThumb();
    }

    protected scrollRows(rows: number) { this.input.scrollTop += rows * this.rowHeight; }

    protected paintFrame() {
        this.arrSlices.forEach((slice, index) => {
            const column = index % 3, row = Math.trunc(index / 3), path = arrFrameTextures[index + (document.activeElement === this.input ? 0 : 9)];
            const image = this.layer.getManager().canvas.getTexture(path), corner = column !== 1 && row !== 1;

            this.layer.setTile(slice, column === 1 ? this.width - 8 : 4, row === 1 ? this.height - 8 : 4, 0, 0, corner ? 4 : image.width, corner ? 4 : image.height, path);
        });
    }

    protected updateThumb() {
        const height = this.inputHeight = this.input.clientHeight, scrollHeight = this.input.scrollHeight;
        const trackHeight = Math.max(Math.trunc(this.height) - 30, 0), scrollRange = scrollHeight - height;

        this.thumb.hidden = height === 0 || scrollRange <= 0 || trackHeight <= 0;
        if (this.thumb.hidden) return;

        this.thumbLength = Math.min(trackHeight, Math.max(15, Math.trunc(height * trackHeight / scrollHeight)));
        this.thumbPosition = Math.round((trackHeight - this.thumbLength) * this.input.scrollTop / scrollRange);
        this.layer.place(this.thumb, this.width - 15, 15 + this.thumbPosition, 15, this.thumbLength);
        this.layer.place(this.thumbBottom, 0, this.thumbLength - 8);
        this.layer.place(this.thumbCenter, 0, 8, 15, Math.max(0, this.thumbLength - 16));
        this.layer.setTile(this.thumbCenter, 15, Math.max(0, this.thumbLength - 16), 0, 0, 15, 8, arrScrollTextures[5]);
    }

    protected createArrow(y: number, direction: number) {
        const index = direction < 0 ? 0 : 2;
        const button = this.layer.tile(this.element, this.width - 15, y, 15, 15, 0, 0, 15, 15, arrScrollTextures[index]);
        const paint = () => this.layer.setTile(button, 15, 15, 0, 0, 15, 15, arrScrollTextures[index + (this.repeatDirection === direction && this.isRepeatPressed ? 1 : 0)]);

        button.style.pointerEvents = "auto";
        button.addEventListener("mousedown", event => {
            if (event.button !== 0 || event.detail === 2) return;

            event.preventDefault();
            event.stopPropagation();
            this.repeatDirection = direction;
            this.repeatElapsed = 0;
            this.isRepeatPressed = true;
            this.layer.getManager().playButtonSound(true);
            this.scrollRows(direction);
            paint();
            this.layer.beginDrag(move => {
                const rect = button.getBoundingClientRect();

                this.isRepeatPressed = move.clientX >= rect.left && move.clientX <= rect.right && move.clientY >= rect.top && move.clientY <= rect.bottom;
                paint();
            }, () => {
                this.repeatDirection = 0;
                this.isRepeatPressed = false;
                paint();
            });
        });
    }

    protected beginThumbDrag(event: MouseEvent) {
        const travel = Math.max(Math.trunc(this.height) - 30, 0) - this.thumbLength;

        if (event.button !== 0 || event.detail === 2 || this.thumb.hidden || travel <= 0) return;

        event.preventDefault();
        event.stopPropagation();
        const startY = this.layer.toUI(event.clientY), startPosition = this.thumbPosition;

        this.layer.beginDrag(move => {
            const position = Math.max(0, Math.min(travel, startPosition + this.layer.toUI(move.clientY) - startY));

            this.input.scrollTop = (this.input.scrollHeight - this.input.clientHeight) * position / travel;
        });
    }

    public tick(deltaSeconds: number) {
        if (this.input.clientHeight !== this.inputHeight) this.updateThumb();
        if (!this.repeatDirection) return;

        const repeatPeriod = keyRepeatPeriod, repeatElapsed = this.repeatElapsed + Math.fround(deltaSeconds);

        this.repeatElapsed = Math.fround(repeatElapsed);
        if (repeatElapsed > repeatPeriod) {
            this.repeatElapsed = Math.fround(repeatElapsed - repeatPeriod);
            if (this.isRepeatPressed) this.scrollRows(this.repeatDirection);
        }
    }
}

export default CHtmlMultiEdit;
