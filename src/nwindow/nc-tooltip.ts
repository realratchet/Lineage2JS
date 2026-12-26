import { FontType_T, type default as NWindowCanvas } from "./nwindow-canvas";
import type NDomLayer from "./ndom";
import { CrystalGrade_T, type GameStrings_T } from "@chronicle/assets/decode-worker/decode-protocol";
import { SKIN_SLOTS } from "./skin-textures";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";
import { TOOLTIP_LAYOUT } from "@chronicle/nwindow/window-layout";

const TEXT_COLOR = NWindowStyle.DEFAULT_COLOR;
const TEX_TOOLTIP_SLICES = [SKIN_SLOTS.tooltip1, SKIN_SLOTS.tooltip2, SKIN_SLOTS.tooltip3, SKIN_SLOTS.tooltip4, SKIN_SLOTS.tooltip5, SKIN_SLOTS.tooltip6, SKIN_SLOTS.tooltip7, SKIN_SLOTS.tooltip8, SKIN_SLOTS.tooltip9];

type TooltipRun_T = { text: string; color: number; symbol?: string };
export type TooltipInfo_T = { title: string; extentTitle?: string; titleRuns?: (TooltipRun_T & { gap?: number })[]; lines: { label: string; value: string; color?: number; gap?: number }[]; description: string; minimumWidth?: number; };
export type TooltipSource_T = string | TooltipInfo_T | (() => string | TooltipInfo_T);
type TooltipLayout_T = { width: number; height: number; runs: (TooltipRun_T & { x: number; y: number })[]; };

export class NCTooltip { // Tooltip helper owned by every NCWnd ([wnd+0x8c], NCWnd::OnCreate 0x100360d6); nine 8x8 slices.
    public static getTextures(): string[] { return TEX_TOOLTIP_SLICES; }

    public static skill(strings: GameStrings_T, id: number, level: number): TooltipInfo_T { // NWindow 0x100317f3: type, HP, MP, range, then the level-specific description.
        const info = strings.skillInfos[`${id}:${level}`];
        const lines: TooltipInfo_T["lines"] = [];

        if (info) {
            lines.push({ label: "", value: strings.sysStrings[info.type] });
            if (info.hpConsume) lines.push({ label: strings.sysStrings[SysString_T.HPCost], value: String(info.hpConsume) });
            if (info.mpConsume) lines.push({ label: strings.sysStrings[SysString_T.MPCost], value: String(info.mpConsume) });
            if (info.range >= 0) lines.push({ label: strings.sysStrings[SysString_T.Range], value: String(info.range) });
        }

        const name = info ? info.name : strings.skillNames[id] || "", label = ` ${strings.sysStrings[SysString_T.Level]} `;
        const enchantName = info && info.isEnchanted ? info.enchantName : ""; // NWindow 0x100706e0, 0x1002fe44.
        const shownLevel = enchantName ? info.enchantSkillLevel : level;
        const titleRuns: TooltipInfo_T["titleRuns"] = [{ text: name, color: TEXT_COLOR }];
        const titleName = enchantName ? `${name} ${enchantName}` : name;

        if (enchantName) titleRuns.push({ text: enchantName, color: NWindowStyle.ITEM_ADD_NAME_COLOR, gap: 5 });
        titleRuns.push({ text: label, color: NWindowStyle.MUTED_LABEL_COLOR }, { text: String(shownLevel), color: NWindowStyle.VALUE_COLOR });

        return { title: `${titleName}${label}${shownLevel}`, extentTitle: enchantName ? `${titleName}${label}${level}` : undefined, titleRuns, lines, description: info ? info.description : "", minimumWidth: 144 };
    }

    public static shortcutItem(title: [string, number][], grade: CrystalGrade_T): TooltipInfo_T { // C4 0x1002f9be.
        const titleRuns = title.map(([text, color]) => color ? { text, color } : { text: CrystalGrade_T[grade], color: TEXT_COLOR, symbol: text.slice(1) });

        return { title: titleRuns.map(run => run.text).join(""), titleRuns, lines: [], description: "" };
    }

    public static shortcutSkill(strings: GameStrings_T, id: number, level: number): TooltipInfo_T { // NWindow 0x1002fbb8: shortcut type 2 adds level and MP to the title.
        const info = this.skill(strings, id, level), skill = strings.skillInfos[`${id}:${level}`];

        info.lines = [];
        info.description = "";
        info.minimumWidth = 0;
        info.extentTitle = undefined;
        if (skill && skill.mpConsume > 0) {
            const text = ` (${strings.sysStrings[SysString_T.MP]}:${skill.mpConsume})`;

            info.title += text;
            info.titleRuns.push({ text, color: TEXT_COLOR });
        }

        return info;
    }

    public static action(strings: GameStrings_T, id: number): TooltipInfo_T {
        const action = strings.actions[id];

        return { title: action.command, lines: [], description: action.name };
    }

    public static abnormal(strings: GameStrings_T, id: number, level: number, remaining: number, isSecondary = false): TooltipInfo_T {
        const skill = strings.skillInfos[`${id}:${level}`];
        const name = skill ? skill.name : "";
        const addName = !isSecondary && skill && skill.isEnchanted ? skill.enchantName : "";
        const shownLevel = addName ? skill.enchantSkillLevel : level;
        const titleRuns: TooltipInfo_T["titleRuns"] = [{ text: name, color: TEXT_COLOR }];
        const lines: TooltipInfo_T["lines"] = [];
        let title = name;

        if (addName) {
            title += ` ${addName}`;
            titleRuns.push({ text: addName, color: NWindowStyle.ITEM_ADD_NAME_COLOR, gap: 5 });
        }
        if (shownLevel > 0) {
            const label = ` ${strings.sysStrings[SysString_T.Level]} `;

            title += `${label}${shownLevel}`;
            titleRuns.push({ text: label, color: NWindowStyle.MUTED_LABEL_COLOR }, { text: String(shownLevel), color: NWindowStyle.VALUE_COLOR });
        }
        if (remaining >= 0) {
            const seconds = remaining % (24 * 60 * 60), hours = Math.trunc(seconds / 3600), minutes = Math.trunc(seconds % 3600 / 60);
            const value = hours > 0 ? `${hours}${strings.sysStrings[SysString_T.Hours]}` : minutes > 0 ? `${minutes}${strings.sysStrings[SysString_T.Minutes]}` : `${seconds % 60}s`;

            lines.push({ label: strings.sysStrings[SysString_T.RemainingTime], value });
        }

        const extentTitle = `${name}${addName ? ` ${addName}` : ""}${level > 0 ? ` ${strings.sysStrings[SysString_T.Level]} ${level}` : ""}`;

        return { title, extentTitle, titleRuns, lines, description: skill ? skill.description : "", minimumWidth: 144 };
    }

    protected measureTitleRuns(canvas: NWindowCanvas, runs: TooltipInfo_T["titleRuns"]) {
        return runs.reduce((width, run) => width + (run.symbol ? 12 : canvas.measureText(run.text)) + (run.gap || 0), 0);
    }
    protected getTextWidth(canvas: NWindowCanvas, info: TooltipInfo_T) {
        const titleWidth = info.extentTitle === undefined && info.titleRuns?.some(run => run.symbol) ? this.measureTitleRuns(canvas, info.titleRuns) : canvas.measureText(info.extentTitle ?? info.title);

        return Math.ceil(Math.max(info.minimumWidth || 0, info.lines.some(line => line.gap === undefined) || info.description ? 144 : 0, titleWidth));
    }

    protected layout(canvas: NWindowCanvas, text: string | TooltipInfo_T): TooltipLayout_T {
        const { padding, pitch } = TOOLTIP_LAYOUT;

        if (typeof text === "string") {
            const lines = text.split("\n");

            return { width: Math.max(...lines.map(line => canvas.measureText(line))) + 2 * padding, height: lines.length * canvas.getLineHeight() + 2 * padding, runs: [{ x: padding, y: padding, color: TEXT_COLOR, text }] };
        }

        const info = text;
        const width = this.getTextWidth(canvas, info);
        const runs: TooltipLayout_T["runs"] = [];
        let titleX = padding;

        for (const run of info.titleRuns || [{ text: info.title, color: TEXT_COLOR }]) {
            titleX += run.gap || 0;
            runs.push({ x: titleX, y: padding, color: run.color, text: run.text, symbol: run.symbol });
            titleX += run.symbol ? 12 : canvas.measureText(run.text);
        }
        let y = padding;

        info.lines.forEach(line => {
            y += line.gap === undefined ? pitch : canvas.getLineHeight() + line.gap;
            let x = padding;

            if (line.label) {
                runs.push({ x, y, color: NWindowStyle.MUTED_LABEL_COLOR, text: line.label });
                x += canvas.measureText(line.label);
                runs.push({ x, y, color: TEXT_COLOR, text: " : " });
                x += canvas.measureText(" : ");
            }
            runs.push({ x, y, color: line.color ?? NWindowStyle.VALUE_COLOR, text: line.value });
        });
        if (info.description) y = this.layoutDescription(canvas, info.description.replace(/\\n/g, "\n"), y + pitch, width, runs);

        return { width: width + 2 * padding, height: y + canvas.getLineHeight() + padding, runs };
    }

    protected layoutDescription(canvas: NWindowCanvas, text: string, y: number, width: number, runs: TooltipLayout_T["runs"]) { // C4 NWindow 0x100301bf leaves the wrapping to the engine
        canvas.layoutWrappedText(TOOLTIP_LAYOUT.padding, y, text, width, TOOLTIP_LAYOUT.pitch - canvas.getLineHeight(), FontType_T.SMALL, (x, lineY, part) => runs.push({ x, y: y = lineY, color: NWindowStyle.DESCRIPTION_COLOR, text: part }));

        return y;
    }

    public static createDOMFrame(layer: NDomLayer, parent: HTMLElement, w: number, h: number) {
        const widths = [8, w - 16, 8], heights = [8, h - 16, 8];
        const xs = [0, 8, w - 8], ys = [0, 8, h - 8];

        TEX_TOOLTIP_SLICES.forEach((texture, index) => layer.tile(parent, xs[index % 3], ys[Math.trunc(index / 3)], widths[index % 3], heights[Math.trunc(index / 3)], 0, 0, 8, 8, texture));
    }

    public placeDOM(layer: NDomLayer, tooltip: HTMLDivElement, anchorX: number, anchorY: number, topOffset = 32) {
        const canvas = layer.getManager().canvas, scale = canvas.cssScale;
        const x = Math.max(0, Math.min(anchorX, canvas.width - parseFloat(tooltip.style.width)));
        const y = anchorY - parseFloat(tooltip.style.height);

        layer.place(tooltip, x * scale, (y < 0 ? anchorY + topOffset : y) * scale);
        tooltip.style.transform = `scale(${scale})`;
    }

    public createDOM(layer: NDomLayer, parent: HTMLElement, anchorX: number, anchorY: number, info: string | TooltipInfo_T, topOffset = 32) {
        const canvas = layer.getManager().canvas;
        const layout = this.layout(canvas, info);

        const tooltip = layer.createWindow(0, 0, layout.width, layout.height, parent);
        this.placeDOM(layer, tooltip, anchorX, anchorY, topOffset);
        tooltip.classList.add("ndom-opaque", "ndom-tooltip");
        tooltip.setAttribute("role", "tooltip");
        tooltip.setAttribute("aria-label", typeof info === "string" ? info : [info.title, ...info.lines.map(line => `${line.label} ${line.value}`), info.description].join("\n"));
        tooltip.style.zIndex = "2147483647";
        tooltip.style.pointerEvents = "none";
        tooltip.popover = "manual";
        NCTooltip.createDOMFrame(layer, tooltip, layout.width, layout.height);
        for (const run of layout.runs) {
            const texture = run.symbol && layer.getManager().strings.symbols[run.symbol];

            if (texture && layer.hasTexture(texture)) layer.tile(tooltip, run.x, run.y, 12, 12, 0, 0, 12, 12, texture);
            else layer.text(tooltip, run.text, run.color, undefined, run.x, run.y);
        }
        tooltip.showPopover();

        return tooltip;
    }

    public bind(layer: NDomLayer, parent: HTMLElement, button: HTMLElement, info: TooltipSource_T, topOffset = 32) { // 0x10032560 uses 32 at the top edge; NCButton's 0x10032860 uses 0.
        let tooltip: HTMLDivElement = null;
        const hide = () => { if (tooltip) { tooltip.remove(); tooltip = null; } };
        const show = () => {
            hide();
            const rect = button.getBoundingClientRect(), value = typeof info === "function" ? info() : info;

            tooltip = this.createDOM(layer, parent, layer.toUI(rect.left), layer.toUI(rect.top), value, topOffset);
        };

        button.addEventListener("mouseenter", show);
        button.addEventListener("mouseleave", hide);
        button.addEventListener("focus", show);
        button.addEventListener("blur", hide);
    }
}

export default NCTooltip;
