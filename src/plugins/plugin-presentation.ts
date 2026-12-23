import { BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, FrontSide, BackSide, LinearFilter, Mesh, RepeatWrapping, ShaderMaterial, type Scene } from "three";
import type { UITexture_T } from "../assets/decode-worker/decode-protocol";
import type { Location_T } from "../network/game-packets";
import type { L2Environment, EnvironmentPresentation_T } from "../rendering/l2-env";
import type { PluginPanelView_T } from "../nwindow/skin";
import type { PluginPanelLine_T, PluginPanelButton_T } from "../nwindow/nc-plugin-panel";

type Vector3_T = [number, number, number];
type Uniform_T = number | boolean | number[] | { color: number };
type Texture_T = { path: string, uniform: string, readyUniform?: string, repeat?: boolean };
type Mesh_T = {
    key: string, position: Vector3_T, scale: Vector3_T,
    vertices: Float32Array, uv: Float32Array, indices: Uint16Array,
    vertexShader: string, fragmentShader: string, uniforms: Record<string, Uniform_T>,
    texture?: Texture_T, timeUniform?: string, renderOrder?: number,
    transparent?: boolean, depthWrite?: boolean, side?: "front" | "back" | "double"
};
type OverlayText_T = { text: string, style?: Record<string, string> };
type Overlay_T = { style: Record<string, string>, children: OverlayText_T[], className?: string };
type Panel_T = { title: string, width: number, icon?: string, iconSize?: number, lines: (string | PluginPanelLine_T)[], buttons?: PluginPanelButton_T[] };
type PanelRequest_T = { title: string, width: number, icon: string, iconSize: number, lines: PluginPanelLine_T[], buttons: PluginPanelButton_T[] };
type Movement_T = { planes: Vector3_T[], padding: number };
type PluginEnvironment_T = EnvironmentPresentation_T & { transitionMs?: number };
type Presentation_T = { mesh?: Mesh_T, overlay?: Overlay_T, panel?: Panel_T, movement?: Movement_T, environment?: PluginEnvironment_T };

const STYLE_PROPERTIES = ["position", "left", "right", "top", "bottom", "transform", "zIndex", "padding", "margin", "minWidth", "maxWidth", "background", "color", "border", "borderRadius", "boxShadow", "textAlign", "fontFamily", "fontSize", "fontWeight", "lineHeight", "whiteSpace", "opacity"] as const;

function isVector3(value: unknown): value is Vector3_T {
    return Array.isArray(value) && value.length === 3 && value.every(n => Number.isFinite(n) && Math.abs(n) <= 1000000);
}

function isUniformName(value: unknown): value is string {
    return typeof value === "string" && /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(value);
}

function applyStyle(element: HTMLElement, style: Record<string, string>) {
    element.removeAttribute("style");
    element.style.pointerEvents = "none";
    if (!style) return;

    for (const key of STYLE_PROPERTIES) {
        if (!Object.hasOwn(style, key)) continue;
        const value = style[key];
        if (typeof value === "string" && value.length <= 256 && !/url\s*\(|image-set\s*\(|[\\@]/i.test(value))
            element.style[key] = value;
    }
}

export class PluginPresentation {
    protected mesh: Mesh<BufferGeometry, ShaderMaterial> = null;
    protected meshKey: string = null;
    protected panel: HTMLDivElement = null;
    protected window: PluginPanelView_T = null;
    protected windowRequest: PanelRequest_T = null;
    protected movement: Movement_T = null;
    protected textureFrames: DataTexture[] = [];
    protected frameTime = 0;
    protected environmentFrame = 0;
    protected environmentTime: number = undefined;
    protected environmentTarget: number = undefined;
    protected environmentTint: number = undefined;

    public constructor(protected readonly scene: Scene, protected readonly decodeTextures: (paths: string[]) => Promise<UITexture_T[]>, protected readonly createPanel: (title: string, width: number, icon: string, iconSize: number) => Promise<PluginPanelView_T>, protected readonly environment?: L2Environment, protected readonly invalidate?: () => void, protected readonly onError?: (reason: string) => void) {}

    public getMeshKey() { return this.meshKey; }

    public update(value: unknown) {
        if (value === null) {
            this.clear();
            return;
        }

        if (!value || typeof value !== "object") return;
        const { mesh, overlay, panel, movement, environment } = value as Presentation_T;

        if (mesh && isVector3(mesh.position) && isVector3(mesh.scale) && mesh.scale.every(n => n > 0) && typeof mesh.key === "string" && mesh.key.length <= 64) {
            if (mesh.key !== this.meshKey) {
                this.clearMesh();
                this.createMesh(mesh);
            }

            if (this.mesh) {
                this.mesh.position.fromArray(mesh.position);
                this.mesh.scale.fromArray(mesh.scale);
            }
        } else this.clearMesh();

        if (overlay && Array.isArray(overlay.children) && overlay.children.length <= 32 && overlay.children.every(child => child && typeof child.text === "string")) {
            if (!this.panel) {
                this.panel = document.createElement("div");
                document.body.appendChild(this.panel);
            }

            this.panel.className = typeof overlay.className === "string" && /^[\w-]{1,64}$/.test(overlay.className) ? overlay.className : "plugin-overlay";
            applyStyle(this.panel, overlay.style);
            this.panel.replaceChildren(...overlay.children.map(child => {
                const element = document.createElement("div");
                element.textContent = child.text.slice(0, 256);
                applyStyle(element, child.style);
                return element;
            }));
        } else this.clearOverlay();

        if (panel && typeof panel.title === "string" && panel.title.length > 0 && panel.title.length <= 64
            && Number.isInteger(panel.width) && panel.width >= 180 && panel.width <= 600
            && (panel.icon === undefined || typeof panel.icon === "string" && /^[\w.-]{1,128}$/.test(panel.icon))
            && (panel.iconSize === undefined || Number.isInteger(panel.iconSize) && panel.iconSize > 0 && panel.iconSize <= 256)
            && Array.isArray(panel.lines) && panel.lines.length <= 32 && panel.lines.every(line => typeof line === "string" || line && typeof line.text === "string" && (line.heading === undefined || typeof line.heading === "boolean") && (line.color === undefined || Number.isInteger(line.color) && line.color >= 0 && line.color <= 0xffffff))
            && (panel.buttons === undefined || Array.isArray(panel.buttons) && panel.buttons.length <= 4 && panel.buttons.every(button => button && typeof button.label === "string" && button.label.length > 0 && button.label.length <= 64 && typeof button.command === "string" && /^\.[a-z][a-z0-9]*(?: [\x20-\x7e]{1,80})?$/i.test(button.command) && button.command.length < 100))) {
            const icon = panel.icon ?? "L2UI_CH3.MenuIcon.Menuicon4";
            const iconSize = panel.iconSize ?? 32;
            const lines = panel.lines.map(line => typeof line === "string" ? { text: line.slice(0, 256) } : { text: line.text.slice(0, 256), heading: line.heading, color: line.color });
            this.updatePanel({ title: panel.title, width: panel.width, icon, iconSize, lines, buttons: panel.buttons ?? [] });
        } else this.clearPanel();

        this.movement = movement && Array.isArray(movement.planes) && movement.planes.length >= 3 && movement.planes.length <= 256
            && movement.planes.every(plane => isVector3(plane) && Math.abs(Math.hypot(plane[0], plane[1]) - 1) < 0.0001)
            && Number.isFinite(movement.padding) && movement.padding >= 0 && movement.padding <= 1000 ? movement : null;
        this.updateEnvironment(environment);
    }

    protected updateEnvironment(settings: PluginEnvironment_T) {
        if (!this.environment) return;

        const timeOfDay = settings?.timeOfDay, moonTint = settings?.moonTint;
        const validTime = Number.isFinite(timeOfDay) && timeOfDay >= 0 && timeOfDay < 24;
        const validTint = Number.isInteger(moonTint) && moonTint >= 0 && moonTint <= 0xffffff;
        const target = validTime ? timeOfDay : undefined, duration = Number.isFinite(settings?.transitionMs) ? Math.min(60000, Math.max(0, settings.transitionMs)) : 0;
        this.environmentTint = validTint ? moonTint : undefined;

        if (this.environmentFrame && this.environmentTarget === target && duration > 0) {
            this.applyEnvironment(this.environmentTime);
            return;
        }

        if (this.environmentFrame) cancelAnimationFrame(this.environmentFrame);
        this.environmentFrame = 0;
        this.environmentTarget = target;

        const start = this.environmentTime;
        if (start === undefined || target === undefined || start === target || duration === 0) {
            this.applyEnvironment(target);
            return;
        }

        const startAt = performance.now(), delta = (target - start + 36) % 24 - 12;
        const animate = (now: number) => {
            const progress = Math.max(0, Math.min(1, (now - startAt) / duration));
            this.applyEnvironment(progress === 1 ? target : (start + delta * progress + 24) % 24);
            this.environmentFrame = progress < 1 ? requestAnimationFrame(animate) : 0;
        };
        this.environmentFrame = requestAnimationFrame(animate);
    }

    protected applyEnvironment(time: number) {
        this.environmentTime = time;
        this.environment.setPresentationOverride(this, time !== undefined || this.environmentTint !== undefined ? { timeOfDay: time, moonTint: this.environmentTint } : null);
        this.invalidate?.();
    }

    protected createMesh(info: Mesh_T) {
        const { vertices, uv, indices, vertexShader, fragmentShader, texture, timeUniform } = info;
        if (!(vertices instanceof Float32Array) || vertices.length < 9 || vertices.length % 3 || vertices.length > 65535 * 3
            || !(uv instanceof Float32Array) || uv.length !== vertices.length / 3 * 2
            || !(indices instanceof Uint16Array) || indices.length < 3 || indices.length % 3 || indices.length > 65535 * 6
            || !vertices.every(Number.isFinite) || !uv.every(Number.isFinite) || !indices.every(index => index < vertices.length / 3)
            || typeof vertexShader !== "string" || vertexShader.length > 16384 || typeof fragmentShader !== "string" || fragmentShader.length > 16384
            || !info.uniforms || typeof info.uniforms !== "object" || Object.keys(info.uniforms).length > 32) return;

        const uniforms: ShaderMaterial["uniforms"] = Object.create(null);
        for (const [name, value] of Object.entries(info.uniforms)) {
            if (!isUniformName(name)) return;
            if (typeof value === "boolean" || typeof value === "number" && Number.isFinite(value))
                uniforms[name] = { value };
            else if (Array.isArray(value) && value.length >= 2 && value.length <= 4 && value.every(Number.isFinite))
                uniforms[name] = { value };
            else if (value && typeof value === "object" && "color" in value && Number.isInteger(value.color) && value.color >= 0 && value.color <= 0xffffff)
                uniforms[name] = { value: new Color(value.color) };
            else return;
        }

        if (texture && (!isUniformName(texture.uniform) || typeof texture.path !== "string" || !/^[\w.-]{1,128}$/.test(texture.path)
            || texture.readyUniform !== undefined && !isUniformName(texture.readyUniform))) return;

        if (texture) {
            uniforms[texture.uniform] = { value: null };
            if (texture.readyUniform) uniforms[texture.readyUniform] = { value: false };
        }
        if (timeUniform && isUniformName(timeUniform)) uniforms[timeUniform] = { value: 0 };

        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(vertices, 3));
        geometry.setAttribute("uv", new BufferAttribute(uv, 2));
        geometry.setIndex(new BufferAttribute(indices, 1));
        const side = info.side === "double" ? DoubleSide : info.side === "back" ? BackSide : FrontSide;
        const material = new ShaderMaterial({ transparent: info.transparent === true, depthWrite: info.depthWrite !== false, side, uniforms, vertexShader, fragmentShader });
        const mesh = this.mesh = new Mesh(geometry, material);
        this.meshKey = info.key;
        mesh.renderOrder = Number.isFinite(info.renderOrder) ? info.renderOrder : 0;
        mesh.onBeforeRender = () => {
            const now = performance.now();
            if (timeUniform && uniforms[timeUniform]) uniforms[timeUniform].value = now * 0.001;
            if (texture && this.textureFrames.length > 1 && this.frameTime > 0)
                uniforms[texture.uniform].value = this.textureFrames[Math.floor(now / this.frameTime) % this.textureFrames.length];
        };
        this.scene.add(mesh);

        if (texture) void this.loadTexture(mesh, texture);
    }

    protected async loadTexture(mesh: Mesh<BufferGeometry, ShaderMaterial>, texture: Texture_T) {
        try {
            const [decoded] = await this.decodeTextures([texture.path]);
            if (this.mesh !== mesh || !decoded) return;
            this.textureFrames = decoded.frames.map(frame => {
                const image = new DataTexture(new Uint8Array(frame), decoded.width, decoded.height);
                if (texture.repeat) image.wrapS = image.wrapT = RepeatWrapping;
                image.magFilter = image.minFilter = LinearFilter;
                image.needsUpdate = true;
                return image;
            });
            this.frameTime = decoded.frameTime;
            mesh.material.uniforms[texture.uniform].value = this.textureFrames[0];
            if (texture.readyUniform) mesh.material.uniforms[texture.readyUniform].value = this.textureFrames.length > 0;
        } catch (error) {
            console.warn("Could not load plugin texture", texture.path, error);
        }
    }

    protected clearMesh() {
        this.meshKey = null;
        for (const texture of this.textureFrames) texture.dispose();
        this.textureFrames = [];
        this.frameTime = 0;
        if (!this.mesh) return;

        this.mesh.removeFromParent();
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
        this.mesh = null;
    }

    protected clearOverlay() {
        this.panel?.remove();
        this.panel = null;
    }

    protected updatePanel(request: PanelRequest_T) {
        const previous = this.windowRequest;
        if (previous && previous.title === request.title && previous.width === request.width && previous.icon === request.icon && previous.iconSize === request.iconSize) {
            previous.lines = request.lines;
            previous.buttons = request.buttons;
            this.window?.setContent(request.lines, request.buttons);
            return;
        }

        this.clearPanel();
        this.windowRequest = request;
        void this.openPanel(request);
    }

    protected async openPanel(request: PanelRequest_T) {
        try {
            const panel = await this.createPanel(request.title, request.width, request.icon, request.iconSize);
            if (this.windowRequest !== request) {
                panel.dispose();
                return;
            }

            this.window = panel;
            panel.setContent(request.lines, request.buttons);
        } catch (error) {
            if (this.windowRequest === request) this.onError?.(error instanceof Error ? error.message : String(error));
        }
    }

    protected clearPanel() {
        this.window?.dispose();
        this.window = null;
        this.windowRequest = null;
    }

    public clear() {
        this.clearMesh();
        this.clearOverlay();
        this.clearPanel();
        this.movement = null;
        this.updateEnvironment(null);
    }

    public clipMove(target: Location_T, origin: Location_T): Location_T {
        if (!this.movement) return target;

        const { planes, padding } = this.movement;
        let fraction = 1;

        for (const [x, y, offset] of planes) {
            const start = x * origin.x + y * origin.y - offset;
            if (start < 0) return target;
            const end = x * target.x + y * target.y - offset;
            if (end < padding && end < start)
                fraction = Math.min(fraction, Math.max(0, (start - padding) / (start - end)));
        }

        if (fraction === 1) return target;
        return { x: origin.x + (target.x - origin.x) * fraction, y: origin.y + (target.y - origin.y) * fraction, z: origin.z + (target.z - origin.z) * fraction };
    }
}

export default PluginPresentation;
