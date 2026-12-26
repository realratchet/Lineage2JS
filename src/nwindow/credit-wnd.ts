import type AssetManager from "../assets/asset-manager";
import type AudioManager from "../audio/audio-manager";
import type { CreditPage_T } from "../assets/decode-worker/decode-protocol";
import fetchAsset, { hasAssetPath } from "../assets/asset-source";
import UConfigIni from "../assets/unreal/conf-files/un-conf-ini";
import { type default as NDomLayer, glyphHtml } from "./ndom";
import CreditHtmlViewer from "@chronicle/nwindow/credit-html-viewer";
import { parseGlyphs } from "./nwindow-canvas";

const TEX_FONT = "L2UI.CreditWnd.CreditFont";

export class NCCreditWnd {
    public readonly element: HTMLDivElement;
    public onExit: () => void = null;
    protected readonly image: HTMLDivElement;
    protected readonly viewer: CreditHtmlViewer;
    protected glyphs: ReturnType<typeof parseGlyphs> = null;
    protected index = 0;
    protected request = 0;
    protected timer = 0;
    protected isLoading = false;
    protected loginMusic: string = null;
    protected page: CreditPage_T = null;

    public constructor(protected readonly layer: NDomLayer, protected readonly asset: AssetManager, protected readonly audio: AudioManager, protected readonly pages: CreditPage_T[]) {
        this.element = layer.createWindow(0, 0, 0, 0);
        this.element.style.backgroundColor = "black";
        this.element.style.pointerEvents = "auto";
        this.element.tabIndex = -1;
        this.element.style.outline = "none";
        this.element.hidden = true;
        this.image = layer.createWindow(0, 0, 0, 0, this.element);
        this.viewer = new CreditHtmlViewer(this.createTextLayer(), this.element, 30, 30, 400, 550);
        this.viewer.hideScrollBar();
        this.element.addEventListener("keydown", event => {
            if (event.key === "Escape" && this.onExit) this.onExit();
        });
        this.element.addEventListener("click", () => { if (!this.isLoading) void this.next(); });
    }

    protected createTextLayer() {
        const layer: NDomLayer = Object.create(this.layer);

        layer.measureText = text => Math.max(...text.split("\n").map(line => Array.from(line).reduce((width, char) => width + (this.glyphs.get(char.codePointAt(0))?.w || 0), 0)));
        layer.renderText = (element, text, color) => {
            const lineHeight = this.glyphs.get(0x41).h, lines = text.split("\n");
            let html = "";

            lines.forEach((line, row) => {
                let x = 0;

                for (const char of line) {
                    const glyph = this.glyphs.get(char.codePointAt(0));
                    if (!glyph) continue;

                    html += glyphHtml(x, row * lineHeight, glyph.w, glyph.h, glyph.u, glyph.v);
                    x += glyph.w;
                }
            });
            layer["setGlyphs"](element, html, Math.max(1, layer.measureText(text)), lines.length * lineHeight, TEX_FONT, color);
        };

        return layer;
    }

    protected async loadFont() { // NCCreditWnd 0x12172be3.
        const response = await fetchAsset("assets/system/creditfont.gly");

        if (!response.ok) throw new Error(`Bitmap font 'creditfont.gly' failed to load.`);

        this.glyphs = parseGlyphs(await response.arrayBuffer());
        await this.layer.loadTextures([TEX_FONT]);
    }

    public placeOnScreen(width: number, height: number) {
        this.layer.place(this.element, 0, 0, width, height);
        this.layer.place(this.image, 0, 0, width, height);
        if (!this.page) return;

        // NCCreditWnd 0x12172460, 0x121726e1.
        const align = this.page.align >= 1 && this.page.align <= 9 ? this.page.align - 1 : 0;
        const x = [30, Math.trunc(width / 2) - 200, width - 430][align % 3];
        const y = [30, Math.trunc(height / 2) - 275, height - 580][Math.trunc(align / 3)];

        this.layer.place(this.viewer.element, x, y);
        this.layer.setTile(this.image, width, height, 0, 0, 1024, 768, this.page.image);
    }

    public async open(loginMusic: string) {
        const request = ++this.request;

        this.isLoading = true;
        this.image.hidden = this.viewer.element.hidden = true;
        this.element.hidden = false;
        this.element.focus();
        const config = await new UConfigIni("assets/system/alaudio.int").decode();
        const sections = config.getSections();
        const credit = sections.get("credit").filter(([name]) => /^creditsound[1-5]$/i.test(name));
        const music = credit[Math.trunc(Math.random() * credit.length)][1];

        if (!this.glyphs) await this.loadFont();
        if (request !== this.request) return;

        this.loginMusic = loginMusic;
        this.index = -1;
        void this.audio.playMusic(`assets/music/${music.toLowerCase()}.ogg`, true, true);
        await this.next();
    }

    public close() {
        this.request++;
        window.clearTimeout(this.timer);
        this.element.hidden = true;
        this.isLoading = false;
        this.page = null;
        if (this.loginMusic) {
            void this.audio.playMusic(this.loginMusic, true, true);
            this.loginMusic = null;
        }
    }

    protected async loadPage(name: string) {
        return await hasAssetPath(`l2text/${name}`) ? await this.asset.getL2Text(name) : null;
    }

    protected async next(): Promise<void> {
        window.clearTimeout(this.timer);
        const request = this.request, page = this.pages[++this.index];

        if (!page) {
            if (this.onExit) this.onExit();
            return;
        }
        this.isLoading = true;
        const [html] = await Promise.all([this.loadPage(page.html), this.layer.loadTextures([page.image])]);
        if (request !== this.request) return;

        // NCHtmlViewer load failure at 0x12087883 retains the current page.
        if (html !== null) await this.viewer.setHtml(html);
        if (request !== this.request) return;

        this.image.hidden = this.viewer.element.hidden = false;

        this.page = page;
        const canvas = this.layer.getManager().canvas;

        this.placeOnScreen(canvas.width, canvas.height);
        this.isLoading = false;
        this.timer = window.setTimeout((): void => { void this.next(); }, page.time * 1000);
    }
}

export default NCCreditWnd;
