import type AssetManager from "../assets/asset-manager";
import fetchAsset from "../assets/asset-source";
import { isSkinImageUrl, type SkinTextures } from "./skin-textures";
import NWindowStyle from "./nwindow-style";

const TEX_DEFAULT_ICON = "NWindow.BlackTexture"; // item windows take this one for an icon that did not load, C4 0x100981d9

export const UI_SCALES = [0.75, 0.8, 0.85, 0.9, 0.95, 1, 1.25, 1.5, 1.75, 2];

type UIImage_T = { frames: ImageBitmap[], frameTime: number };
type Glyph_T = { u: number, v: number, w: number, h: number };
type Font_T = { css: string, lineHeight: number, baseline: number, texture?: string, glyphs?: Map<number, Glyph_T> };

declare const BITMAP_NAMEPLATES: boolean;

export enum FontType_T { SMALL, LARGE, BITMAP_LARGE }
export const NAMEPLATE_FONT = BITMAP_NAMEPLATES ? FontType_T.BITMAP_LARGE : FontType_T.LARGE;

export enum DigitFont_T { SMALL, NORMAL, LARGE } // NWindow 0x10013570 canvas digit strips for UCanvas::DrawSpecialDigit (Engine 0x105284e0): texture, cell width, cell height.

export const DIGIT_FONTS: [string, number, number][] = [["SEK.cbui13", 5, 5], ["L2UI.NWindow.Number", 8, 8], ["L2UI_CH3.Etc.XLargeNumber", 11, 14]];
export const DIGIT_CELLS = "0123456789HMP/%.C:";

function isIcon(path: string): boolean { return /^icon\./i.test(path); }

export function parseGlyphs(buffer: ArrayBuffer): Map<number, Glyph_T> { // NL2Font::Load 0x10088a50 legacy layout; GetGlyph 0x10088400 takes the first range holding a non-empty rect.
    const view = new DataView(buffer);
    const glyphs = new Map<number, Glyph_T>();
    const rangeCount = view.getUint32(8, true);

    for (let range = 0, offset = 12; range < rangeCount; range++) {
        const first = view.getInt32(offset, true), count = view.getInt32(offset + 4, true);

        offset += 8;

        for (let i = 0; i < count; i++, offset += 16) {
            const u = view.getInt32(offset, true);
            const w = view.getInt32(offset + 4, true);
            const v = view.getInt32(offset + 8, true);
            const h = view.getInt32(offset + 12, true);

            if (w > 0 && h > 0 && !glyphs.has(first + i)) glyphs.set(first + i, { u, v, w, h });
        }
    }

    return glyphs;
}

export class NWindowCanvas { // Mirrors the two NWindow paint primitives: 0x10012d90 (texture tile) and 0x10012aa0 (text).
    public readonly element = document.createElement("canvas");
    protected readonly context = this.element.getContext("2d");
    protected readonly asset: AssetManager;
    protected readonly skin: SkinTextures;
    protected readonly textures = new Map<string, UIImage_T>();
    protected readonly pending = new Map<string, Promise<void>>();
    protected readonly skinImageFallbacks = new Set<string>();
    protected readonly fonts = new Map<FontType_T, Font_T>();
    protected readonly textContext = document.createElement("canvas").getContext("2d");
    protected readonly tinted = new Map<string, HTMLCanvasElement>();
    protected smallGlyphs: Map<number, Glyph_T> = null;
    public scale = 1;
    public uiScale = 1;
    public cssScale = 1;
    public width = 0;
    public height = 0;
    public isAnimating = false;
    public onSkinImageError: (text: string) => void = null;

    public constructor(asset: AssetManager, skin: SkinTextures) {
        this.asset = asset;
        this.skin = skin;
        this.element.className = "nwindow-canvas";
    }

    public resize(width: number, height: number) {
        const ratio = window.devicePixelRatio || 1;

        this.cssScale = UI_SCALES.filter(scale => scale <= this.uiScale && this.fitsScreen(scale)).pop();
        this.scale = ratio * this.cssScale;
        this.width = Math.floor(width / this.cssScale);
        this.height = Math.floor(height / this.cssScale);
        this.element.width = Math.round(this.width * this.scale);
        this.element.height = Math.round(this.height * this.scale);
        this.element.style.width = `${this.width * this.cssScale}px`;
        this.element.style.height = `${this.height * this.cssScale}px`;
    }

    public fitsScreen(scale: number) { return scale <= 1 || Math.floor(window.innerWidth / scale) >= 800 && Math.floor(window.innerHeight / scale) >= 600; }
    public toUI(client: number) { return Math.floor(client / this.cssScale); }

    public getTextureKey(path: string, useIntrinsicAlpha = true) {
        const key = (path[0] === "?" ? path.slice(1) : path).toLowerCase();

        return useIntrinsicAlpha ? key : `${key}:normal`;
    }

    public async loadTextures(paths: string[], useIntrinsicAlpha = true) {
        const missing = paths.filter(path => {
            const key = this.getTextureKey(path, useIntrinsicAlpha);

            return !this.textures.has(key) && !this.pending.has(key);
        });

        const defaultIcon = this.getTextureKey(TEX_DEFAULT_ICON, useIntrinsicAlpha);

        if (missing.some(isIcon) && !this.textures.has(defaultIcon) && !missing.some(path => this.getTextureKey(path, useIntrinsicAlpha) === defaultIcon)) missing.push(TEX_DEFAULT_ICON);

        const pending = paths.map(path => this.pending.get(this.getTextureKey(path, useIntrinsicAlpha))).filter(Boolean);

        if (missing.length) {
            const loading = this.loadMissingTextures(missing, useIntrinsicAlpha);

            for (const path of missing) this.pending.set(this.getTextureKey(path, useIntrinsicAlpha), loading);

            pending.push(loading);
        }

        await Promise.all(pending);
    }

    protected async loadMissingTextures(missing: string[], useIntrinsicAlpha: boolean) {
        const byPackage = new Map<string, string[]>();
        const keysBySource = new Map<string, string[]>();
        const images: [string, string][] = [];
        const imageFallbacks = new Set<string>();

        function addTexture(path: string, key: string, source: string) {
            const name = source.split(".")[0].toLowerCase();

            if (!keysBySource.has(source.toLowerCase())) keysBySource.set(source.toLowerCase(), []);
            if (!byPackage.has(name)) byPackage.set(name, []);

            keysBySource.get(source.toLowerCase()).push(key);
            byPackage.get(name).push(path.startsWith("?") || isIcon(path) ? `?${source}` : source);
        }

        try {
            for (const path of missing) {
                const texture = path.replace(/^\?/, "").toLowerCase(), source = this.skin.resolve(texture);
                const key = this.getTextureKey(path, useIntrinsicAlpha);

                if (isSkinImageUrl(source)) images.push([path, source]);
                else addTexture(path, key, source);
            }

            if (images.length) await Promise.all(images.map(async ([path, source]) => {
                const key = this.getTextureKey(path, useIntrinsicAlpha);

                try {
                    const response = await fetchAsset(source);

                    if (!response.ok) throw new Error(`HTTP ${response.status}`);

                    this.textures.set(key, { frames: [await createImageBitmap(await response.blob())], frameTime: 0 });
                } catch (error) {
                    if (!this.onSkinImageError) throw error;

                    const detail = error instanceof Error ? error.message : String(error);

                    this.onSkinImageError(`Skin image for '${path.replace(/^\?/, "")}' failed to load (${detail}). Using the original texture.`);
                    addTexture(path, key, path.replace(/^\?/, ""));
                    imageFallbacks.add(key);
                }
            }));

            const decoded = (await Promise.all([...byPackage.values()].map(group => this.asset.decodeUITextures(group, useIntrinsicAlpha)))).flat();

            for (const texture of decoded) {
                const image = { frames: await Promise.all(texture.frames.map(frame => createImageBitmap(new ImageData(new Uint8ClampedArray(frame), texture.width, texture.height)))), frameTime: texture.frameTime };

                for (const key of keysBySource.get(texture.path.toLowerCase())) {
                    this.textures.set(key, image);
                    if (imageFallbacks.has(key)) this.skinImageFallbacks.add(key);
                }
            }

            const absent = missing.filter(path => !this.textures.has(this.getTextureKey(path, useIntrinsicAlpha)));

            for (const path of absent) this.textures.set(this.getTextureKey(path, useIntrinsicAlpha), isIcon(path) ? this.textures.get(this.getTextureKey(TEX_DEFAULT_ICON, useIntrinsicAlpha)) : null);
        } finally {
            for (const path of missing) this.pending.delete(this.getTextureKey(path, useIntrinsicAlpha));
        }
    }

    public getTextureSource(path: string, useIntrinsicAlpha = true) {
        return this.skinImageFallbacks.has(this.getTextureKey(path, useIntrinsicAlpha)) ? path.replace(/^\?/, "") : this.skin.resolve(path);
    }
    public hasTexture(path: string, useIntrinsicAlpha = true): boolean { return !!this.textures.get(this.getTextureKey(path, useIntrinsicAlpha)); }
    public getTextureAnimation(path: string, useIntrinsicAlpha = true): UIImage_T { return this.textures.get(this.getTextureKey(path, useIntrinsicAlpha)); }

    public getTexture(path: string, useIntrinsicAlpha = true): ImageBitmap {
        const key = this.getTextureKey(path, useIntrinsicAlpha);

        if (!this.textures.has(key) && !this.pending.has(key)) throw new Error(`UI texture '${path}' was never loaded.`);

        const image = this.textures.get(key);

        if (!image) return null;
        if (image.frames.length === 1) return image.frames[0];

        this.isAnimating = true;

        return image.frames[Math.floor(performance.now() / image.frameTime) % image.frames.length];
    }

    public beginFrame() {
        const context = this.context;

        context.setTransform(this.scale, 0, 0, this.scale, 0, 0);
        context.clearRect(0, 0, this.width, this.height);
        context.imageSmoothingEnabled = true;
        this.isAnimating = false;
    }

    public drawTile(x: number, y: number, w: number, h: number, u: number, v: number, uw: number, vh: number, path: string, alpha: number = 0xff, color: number = NWindowStyle.NO_TINT) {
        this.renderTile(this.context, x, y, w, h, u, v, uw, vh, path, alpha, color);
    }

    public renderTile(context: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, u: number, v: number, uw: number, vh: number, path: string, alpha: number = 0xff, color: number = NWindowStyle.NO_TINT) {
        const texture = color === NWindowStyle.NO_TINT ? this.getTexture(path) : this.getTintedImage(path, color);

        if (!texture || w <= 0 || h <= 0) return;

        context.globalAlpha = alpha / 255;

        if (u >= 0 && v >= 0 && u + uw <= texture.width && v + vh <= texture.height) {
            context.drawImage(texture, u, v, uw, vh, x, y, w, h);
        } else {
            const stepX = w / uw, stepY = h / vh;

            for (let ty = v; ty < v + vh;) {
                const sy = ((ty % texture.height) + texture.height) % texture.height;
                const sh = Math.min(texture.height - sy, v + vh - ty);

                for (let tx = u; tx < u + uw;) {
                    const sx = ((tx % texture.width) + texture.width) % texture.width;
                    const sw = Math.min(texture.width - sx, u + uw - tx);

                    context.drawImage(texture, sx, sy, sw, sh, x + (tx - u) * stepX, y + (ty - v) * stepY, sw * stepX, sh * stepY);
                    tx += sw;
                }

                ty += sh;
            }
        }

        context.globalAlpha = 1;
    }

    public async loadFonts() {
        const fonts = await document.fonts.load("11px L2Tahoma");

        if (!fonts.length) throw new Error(`Tahoma font face was not registered.`);

        for (const [type, size, lineHeight] of [[FontType_T.SMALL, 11, 13], [FontType_T.LARGE, 12, 14]]) {
            const css = `${size}px L2Tahoma, Tahoma, sans-serif`;

            this.textContext.font = css;
            this.textContext.fontKerning = "none";

            const metrics = this.textContext.measureText("Ag");
            const baseline = (lineHeight - metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2 + metrics.fontBoundingBoxAscent;

            this.fonts.set(type, { css, lineHeight, baseline });
        }

        await this.loadTextures(DIGIT_FONTS.map(([texture]) => texture));

        const { bitmapFonts } = await this.asset.getGameStrings();

        this.smallGlyphs = await this.loadGlyphs(bitmapFonts.small.glyph);

        if (BITMAP_NAMEPLATES) {
            const { texture, glyph } = bitmapFonts.large, glyphs = await this.loadGlyphs(glyph);

            await this.loadTextures([texture]);
            this.fonts.set(FontType_T.BITMAP_LARGE, { css: "", baseline: 0, texture, glyphs, lineHeight: glyphs.get(0x41).h });
        }
    }

    protected async loadGlyphs(glyph: string) {
        const response = await fetchAsset(`assets/system/${glyph.toLowerCase()}`);

        if (!response.ok) throw new Error(`Bitmap font '${glyph}' failed to load.`);

        return parseGlyphs(await response.arrayBuffer());
    }

    public getLineHeight(type: FontType_T = FontType_T.SMALL): number { return this.fonts.get(type).lineHeight; }
    public getFont(type: FontType_T = FontType_T.SMALL) { return this.fonts.get(type); }

    public hasGlyphs(text: string): boolean {
        return !!text && !/[\x00-\x1f\x7f-\x9f\uD800-\uDFFF]/u.test(text);
    }

    public hasCharacterNameGlyphs(name: string) { // C4 NWindow 0x1006a570.
        for (let i = 0; i < name.length; i++)
            if (!this.smallGlyphs.has(name.charCodeAt(i))) return false;

        return true;
    }

    public measureText(text: string, type: FontType_T = FontType_T.SMALL): number {
        const font = this.fonts.get(type);

        if (font.glyphs) {
            let width = 0, lineWidth = 0;

            for (const char of text) {
                if (char === "\n") { width = Math.max(width, lineWidth); lineWidth = 0; }
                else lineWidth += font.glyphs.get(char.codePointAt(0))?.w || 0;
            }

            return Math.max(width, lineWidth);
        }

        this.textContext.font = font.css;

        return Math.max(...text.split("\n").map(line => this.textContext.measureText(line).width));
    }

    protected measureGlyphs(text: string, type: FontType_T = FontType_T.SMALL): number { // smallfont-e.gly decides where a line ends, Tahoma only draws it
        if (type !== FontType_T.SMALL) return this.measureText(text, type);

        let width = 0;

        for (const char of text) width += this.smallGlyphs.get(char.codePointAt(0))?.w ?? this.measureText(char, type);

        return width;
    }

    protected splitTokens(text: string) { return text.match(/[^ \n]+| +|\n/g); }
    protected canBreakBefore(token: string, line: string) { return token[0] !== " " && line.trim().length > 0; }
    protected trimLine(line: string) { return line.trimEnd(); }

    public wrapText(text: string, width: number, continuationWidth = width, arrSeparators?: string[], isGlyphWidth = false): string[] {
        const lines: string[] = [];
        const tokens = this.splitTokens(text.replace(/[\x00-\x09\x0b-\x1f]/g, "")) || [];
        let line = "", lineWidth = 0;

        for (const token of tokens) {
            if (token === "\n") {
                lines.push(line);
                if (arrSeparators) arrSeparators.push(" ");
                line = "";
                lineWidth = 0;
                continue;
            }

            const advance = isGlyphWidth ? this.measureGlyphs(token) : this.measureText(token);

            if (this.canBreakBefore(token, line) && lineWidth + advance > (lines.length ? continuationWidth : width)) {
                const trimmed = this.trimLine(line);

                lines.push(trimmed);
                if (arrSeparators) arrSeparators.push(line.slice(trimmed.length));
                line = "";
                lineWidth = 0;
            }

            line += token;
            lineWidth += advance;
        }

        lines.push(line);

        return lines;
    }

    public measureDigits(text: string, type: DigitFont_T = DigitFont_T.NORMAL): number {
        let count = 0;

        for (let i = 0; i < text.length; i++)
            if (DIGIT_CELLS.includes(text[i])) count++;

        return count * DIGIT_FONTS[type][1];
    }

    public getTintedImage(path: string, color: number, alphaRef: number = -1, useIntrinsicAlpha = true): HTMLCanvasElement {
        const key = `${this.getTextureKey(path, useIntrinsicAlpha)}:${color & 0xffffff}` + (alphaRef < 0 ? "" : `:${alphaRef}`);
        let atlas = this.tinted.get(key);

        if (atlas) return atlas;

        const texture = this.getTexture(path, useIntrinsicAlpha);

        atlas = document.createElement("canvas");
        atlas.width = texture.width;
        atlas.height = texture.height;

        const context = atlas.getContext("2d", { willReadFrequently: true });

        context.drawImage(texture, 0, 0);

        const pixels = context.getImageData(0, 0, atlas.width, atlas.height);
        const data = pixels.data;
        const r = (color >>> 16) & 0xff, g = (color >>> 8) & 0xff, b = color & 0xff;

        for (let i = 0; i < data.length; i += 4) {
            data[i] = data[i] * r / 255;
            data[i + 1] = data[i + 1] * g / 255;
            data[i + 2] = data[i + 2] * b / 255;
            if (data[i + 3] <= alphaRef) data[i + 3] = 0;
        }

        context.putImageData(pixels, 0, 0);
        this.tinted.set(key, atlas);

        return atlas;
    }

    public layoutWrappedText(x: number, y: number, text: string, width: number, lineSpacing: number, type: FontType_T, emit: (x: number, y: number, part: string) => void) { // FL2TextAlignParser::GetLineBuffer 0x10521cf0, English bitmap-font path.
        const tokens = text.match(/[^ \n]+| |\n/g) || [];
        const spaceWidth = this.measureGlyphs(" ", type);
        const lineHeight = this.getLineHeight(type) + lineSpacing;
        let line = "", lineWidth = 0, spaces: number[] = [], tokenIndex = 0, lineIndex = 0;
        const canvas = this;

        function drawLine(isJustified = false) {
            const count = spaces.length;
            const adjustment = isJustified ? Math.max(0, width - canvas.measureText(line.replaceAll(" ", ""), type) - spaceWidth * count) : 0;
            const delta = count ? Math.trunc(adjustment / count) : 0;
            const remainder = count ? adjustment - delta * count : 0;
            let penX = x, spaceIndex = 0;

            for (const part of line.split(/( )/)) {
                if (part === " ") {
                    penX += spaces[spaceIndex] + delta + (spaceIndex < remainder ? 1 : 0);
                    spaceIndex++;
                } else {
                    emit(penX, y + lineIndex * lineHeight, part);
                    penX += canvas.measureText(part, type);
                }
            }

            lineIndex++;
            line = "";
            lineWidth = 0;
            spaces = [];
        }

        while (tokenIndex < tokens.length) {
            const token = tokens[tokenIndex];

            if (token === "\n") {
                drawLine();
                tokenIndex++;
                continue;
            }

            if (token === " ") {
                if (lineWidth + spaceWidth >= width) drawLine(true);
                else {
                    line += token;
                    lineWidth += spaceWidth;
                    spaces.push(spaceWidth);
                }

                tokenIndex++;
                continue;
            }

            const tokenWidth = this.measureGlyphs(token, type);
            const nextWidth = lineWidth + tokenWidth;

            if (nextWidth <= width) {
                line += token;
                lineWidth = nextWidth;
                tokenIndex++;
            } else if (!line) {
                let count = 0;

                while (count < token.length) {
                    const nextCount = count + (token.codePointAt(count) > 0xffff ? 2 : 1);
                    const nextWidth = this.measureGlyphs(token.slice(0, nextCount), type);

                    if (nextWidth >= width) break;

                    count = nextCount;
                }

                if (!count) return;

                line = token.slice(0, count);
                tokens[tokenIndex] = token.slice(count);
                if (count === token.length) tokenIndex++;
                drawLine();
            } else if (!spaces.length) {
                line += token;
                tokenIndex++;
                drawLine();
            } else drawLine(true);
        }

        if (line) drawLine();
    }

    public renderText(context: CanvasRenderingContext2D, x: number, y: number, color: number, text: string, type: FontType_T = FontType_T.SMALL, isOutlined = false) {
        const font = this.fonts.get(type), transform = context.getTransform();

        if (font.glyphs) {
            const atlas = this.getTintedImage(font.texture, color);
            const startX = Math.trunc(x);
            let penX = startX, penY = Math.trunc(y);

            context.save();
            context.imageSmoothingEnabled = false;
            context.globalAlpha = ((color >>> 24) & 0xff) / 255;

            for (const char of text) {
                if (char === "\n") { penX = startX; penY += font.lineHeight; continue; }

                const glyph = font.glyphs.get(char.codePointAt(0));

                if (!glyph) continue;

                context.drawImage(atlas, glyph.u, glyph.v, glyph.w, glyph.h, penX, penY, glyph.w, glyph.h);
                penX += glyph.w;
            }

            context.restore();
            return;
        }

        if (!transform.b && !transform.c && transform.a && transform.d) {
            x = (Math.round(x * transform.a + transform.e) - transform.e) / transform.a;
            y = (Math.round(y * transform.d + transform.f) - transform.f) / transform.d;
        }

        context.save();
        context.font = font.css;
        context.fontKerning = "none";
        context.textAlign = "left";
        context.textBaseline = "alphabetic";
        context.fillStyle = `#${(color & 0xffffff).toString(16).padStart(6, "0")}`;
        context.globalAlpha = ((color >>> 24) & 0xff) / 255;

        if (isOutlined) context.lineJoin = "round";

        text.split("\n").forEach((line, index) => {
            const baseline = y + font.baseline + index * font.lineHeight;

            if (isOutlined) {
                context.strokeStyle = NWindowStyle.cssColor(NWindowStyle.BLACK_COLOR);
                context.lineWidth = 2;
                context.strokeText(line, x, baseline);
                context.strokeStyle = context.fillStyle;
                context.lineWidth = 0.3;
                context.strokeText(line, x, baseline);
            }
            context.fillText(line, x, baseline);
        });
        context.restore();
    }
}

export default NWindowCanvas;
