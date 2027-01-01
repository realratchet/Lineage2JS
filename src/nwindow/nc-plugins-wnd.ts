import NCFrameCtrl from "./nc-frame-ctrl";
import { NDOM_SCROLL_TEXTURES, type default as NDomLayer, type NDomButton_T, type NDomScrollPane_T } from "./ndom";
import type PluginHost from "../plugins/plugin-host";
import { importPlugin } from "../plugins/plugin-file";
import { SKIN_SLOTS } from "./skin-textures";
import { PLUGIN_STYLE } from "@chronicle/nwindow/window-style";

const WIDTH = 420;
const HEIGHT = 300;
const BODY_INSET = 11;
const TEX_BUTTON = SKIN_SLOTS.smallButton;
const TEX_BUTTON_DOWN = SKIN_SLOTS.smallButtonDown;

export class NCPluginsWnd {
    public static getTextures() { return [PLUGIN_STYLE.back, TEX_BUTTON, TEX_BUTTON_DOWN, ...NCFrameCtrl.getTextures(), ...NDOM_SCROLL_TEXTURES]; }

    public readonly element: HTMLDivElement;
    protected readonly background: HTMLCanvasElement;
    protected readonly list: NDomScrollPane_T;
    protected readonly content: HTMLDivElement;
    protected readonly reload: NDomButton_T;

    public constructor(protected readonly layer: NDomLayer, protected readonly host: PluginHost, protected readonly onError: (text: string) => void) {
        this.element = layer.createWindow(0, 0, WIDTH, HEIGHT);
        this.element.hidden = true;
        this.element.classList.add("ndom-plugins");
        this.background = document.createElement("canvas");
        this.background.className = "ndom-tile";
        this.background.width = WIDTH;
        this.background.height = HEIGHT - 20;
        layer.place(this.background, 0, 20, WIDTH, HEIGHT - 20);
        this.element.appendChild(this.background);

        const body = document.createElement("div"), toolbar = document.createElement("div"), file = document.createElement("input"), list = document.createElement("div");
        this.list = layer.scrollPane(list, 0, 0, WIDTH - 2 * BODY_INSET, 0, 16, true);
        this.list.style.overflow = "clip";
        this.content = document.createElement("div");

        body.className = "ndom-plugins-body";
        body.style.font = layer.getManager().canvas.getFont().css;
        toolbar.className = "ndom-plugins-toolbar";
        list.className = "ndom-plugins-list";
        this.content.className = "ndom-plugins-list-content";
        this.list.content.appendChild(this.content);

        const observer = new ResizeObserver(entries => {
            const height = list.clientHeight;

            if (!height) return;

            if (entries.some(({ target }) => target === list)) {
                this.list.setHeight(height);
                this.updateBackground(list);
            }

            const contentHeight = this.content.offsetHeight;
            const maxScroll = Math.max(0, contentHeight - height);

            this.list.setContentHeight(contentHeight, true);
            if (this.list.getScroll() > maxScroll) this.list.setScroll(maxScroll, false);
        });

        observer.observe(list);
        observer.observe(this.content);
        this.content.addEventListener("focusin", event => {
            const row = (event.target as HTMLElement).closest<HTMLElement>(".ndom-plugins-row");
            if (!row) return;

            const top = this.list.getScroll(), height = this.list.clientHeight;
            if (row.offsetTop < top) this.list.setScroll(row.offsetTop);
            else if (row.offsetTop + row.offsetHeight > top + height)
                this.list.setScroll(Math.min(row.offsetTop, row.offsetTop + row.offsetHeight - height));
        });

        file.type = "file";
        file.accept = ".js,.json";
        file.hidden = true;
        file.addEventListener("change", () => {
            if (file.files.length) void this.importFile(file.files[0]);
            file.value = "";
        });

        this.button(toolbar, "Import", () => file.click());
        this.reload = this.button(toolbar, "Reload to apply skin", () => {
            const url = new URL(location.href);

            url.searchParams.delete("skipPluginSkins");
            location.assign(url);
        });
        toolbar.appendChild(file);
        body.append(list, toolbar);
        this.element.appendChild(body);
        NCFrameCtrl.createDOM(layer, this.element, WIDTH, "Plugins", false, () => this.setVisible(false));

        this.element.addEventListener("dragover", event => event.preventDefault());
        this.element.addEventListener("drop", event => {
            event.preventDefault();
            if (event.dataTransfer.files.length) void this.importFile(event.dataTransfer.files[0]);
        });
    }

    public placeOnScreen(width: number, height: number) { this.layer.place(this.element, Math.trunc((width - WIDTH) / 2), Math.trunc((height - HEIGHT) / 2)); }
    public isVisible() { return !this.element.hidden; }

    public setVisible(visible: boolean) {
        this.element.hidden = !visible;
        if (visible) this.refresh();
    }

    public refresh() {
        if (!this.isVisible()) return;

        this.reload.hidden = !this.host.skinChanged;
        const rows = this.host.getRows();
        const focused = document.activeElement as HTMLElement;

        this.content.replaceChildren();
        for (const row of rows) {
            const element = document.createElement("div"), details = document.createElement("div"), name = document.createElement("strong"), status = document.createElement("div");
            const label = row.enabled ? "Disable" : row.fullAccess ? "Trust & enable" : "Enable";
            const state = row.enabled ? "Enabled" : "Disabled";

            element.className = "ndom-plugins-row";
            name.textContent = row.name;
            status.textContent = row.required ? "Required by server · Enabled" : row.blocked ? "Conflicts with required server plugin" : row.kind === "skin" ? `${row.fullAccess ? "GUI module · Full client access" : "Skin"} · ${state}` : state;
            details.append(name, status);
            element.appendChild(details);

            const toggle = this.button(element, label, () => {
                if (!row.required && !row.blocked) this.change(() => this.host.setEnabled(row.id, !row.enabled));
            });
            toggle.dataset.pluginAction = `${row.id}:toggle`;
            toggle.setAttribute("aria-label", `${label} ${row.name}`);
            if (row.required || row.blocked) {
                toggle.setEnabled(false);
                toggle.setAttribute("aria-disabled", "true");
                toggle.tabIndex = -1;
            }

            if (!row.builtIn && !row.required) {
                const remove = this.button(element, "Remove", () => this.change(() => this.host.remove(row.id)));

                remove.dataset.pluginAction = `${row.id}:remove`;
                remove.setAttribute("aria-label", `Remove ${row.name}`);
            }
            this.content.appendChild(element);
        }

        if (focused?.dataset.pluginAction)
            this.list.querySelector<HTMLElement>(`[data-plugin-action="${focused.dataset.pluginAction}"]`)?.focus({ preventScroll: true });
    }

    protected updateBackground(list: HTMLDivElement) {
        const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = list;

        const canvas = this.layer.getManager().canvas;
        const { width, height } = this.background, context = this.background.getContext("2d");
        const panel = canvas.getTexture(PLUGIN_STYLE.back);

        context.clearRect(0, 0, width, height);
        context.imageSmoothingEnabled = false;
        this.drawBackground(context, panel, width, height, x, y, w, h);
    }

    protected drawBackground(context: CanvasRenderingContext2D, panel: ImageBitmap, width: number, height: number, x: number, y: number, w: number, h: number) {
        context.drawImage(panel, 0, 0, 256, 12, 0, 0, width, 12);
        context.drawImage(panel, 0, 12, 256, 1, 0, 12, width, height - 17);
        context.drawImage(panel, 0, 376, 256, 5, 0, height - 5, width, 5);

        if (!w || h < 2) return;

        context.clearRect(x, y, w, h);
        // The Macro list starts at row 25, above the slot grid at row 28.
        context.drawImage(panel, 6, 25, 244, 1, x, y, w, 1);
        context.drawImage(panel, 6, 26, 244, 1, x, y + 1, w, h - 2);
        context.drawImage(panel, 6, 309, 244, 1, x, y + h - 1, w, 1);
    }

    protected button(parent: HTMLElement, label: string, press: () => void) {
        const width = Math.ceil(this.layer.measureText(label)) + 18;
        const button = this.layer.button(parent, 0, 0, width, 21, TEX_BUTTON, TEX_BUTTON_DOWN, null, label, press, null, 66);

        button.tabIndex = 0;
        button.setAttribute("role", "button");
        button.setAttribute("aria-label", label);
        button.addEventListener("keydown", event => {
            if (event.repeat || event.key !== "Enter" && event.key !== " ") return;

            event.preventDefault();
            this.layer.getManager().playButtonSound(true);
            press();
        });
        return button;
    }

    protected change(change: () => void) {
        try {
            change();
        } catch (error) {
            this.onError(error instanceof Error ? error.message : String(error));
        }
    }

    protected async importFile(file: File) {
        try {
            if (file.size > 256 * 1024) throw new Error("Plugin files must be 256 KiB or smaller.");

            const plugin = await importPlugin(await file.text());

            this.host.install(plugin);
        } catch (error) {
            this.onError(error instanceof Error ? error.message : String(error));
        }
    }
}

export default NCPluginsWnd;
