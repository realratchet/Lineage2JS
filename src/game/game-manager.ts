import UnScriptVM from "../ue-script/vm";
import AssetManager from "@chronicle/assets/asset-manager";
import type { AssetList_T } from "../assets/asset-source";
import AudioManager from "@chronicle/audio/audio-manager";
import { IEngineComponent } from "./components";
import PhysicsManager from "@chronicle/physics/physics-manager";
import RenderManager, { type HTMLViewportElement_T } from "@chronicle/rendering/render-manager";
import UIManager from "@chronicle/game/ui-manager";
import InputManager from "@chronicle/game/input-manager";
import NetworkManager from "@chronicle/network/network-manager";
import NConsoleWnd, { type GameGUI_T } from "@chronicle/nwindow/nconsole-wnd";
import Skin from "@chronicle/nwindow/skin";
import SkinTextures from "@chronicle/nwindow/skin-textures";
import { loadPlugins, type InstalledPlugin_T } from "../plugins/plugin-file";
import type { LoadSettings_T } from "@l2js/engine/contracts/config";

export class GameManager implements IEngineComponent<GameManager> {
    protected scriptVM: UnScriptVM;
    protected manAsset: AssetManager;
    protected manRender: RenderManager;
    protected manAudio: AudioManager;
    protected manPhysics: PhysicsManager;
    protected manUI: UIManager;
    protected manInput: InputManager;
    protected manNetwork: NetworkManager;
    protected manGUI: GameGUI_T;

    protected components: IEngineComponent<any>[] = [];

    protected lastTick: number = 0;
    protected currentTime = 0;
    protected frameInterval = 1000 / 60;
    protected tickCost = 0;
    protected backgroundTime = 0;
    protected readonly animationFrameCallback: FrameRequestCallback;
    protected readonly visibilityCallback: () => void;
    protected animationFrameHandle = 0;
    protected backgroundWorker: Worker = null;

    protected constructor() {
        this.animationFrameCallback = this.onHandleAnimationFrame.bind(this);
        this.visibilityCallback = this.onVisibilityChange.bind(this);
    }

    public static async initialize(viewport: HTMLViewportElement_T, assets: AssetList_T, loadSettings: LoadSettings_T): Promise<GameManager> {
        const game = new GameManager();

        game.manAsset = new AssetManager(loadSettings, assets);
        game.manRender = new RenderManager(viewport);
        game.manPhysics = new PhysicsManager();
        game.manUI = new UIManager();
        game.manInput = new InputManager();
        game.manNetwork = new NetworkManager();
        game.manGUI = new NConsoleWnd();
        game.scriptVM = new UnScriptVM();
        game.manAudio = new AudioManager();

        game.attach(game.scriptVM);
        game.attach(game.manPhysics);
        game.attach(game.manRender);
        game.attach(game.manInput);
        game.attach(game.manAudio);
        game.attach(game.manAsset);
        game.attach(game.manUI);
        game.attach(game.manGUI);
        game.attach(game.manNetwork);

        await game.onInit();
        await game.configureGUI();

        return game;
    }

    public async onInit(): Promise<this> {
        for (const comp of this.components)
            await comp.onInit?.();

        return this;
    }

    public startTicking(currentTime: number): void {
        this.currentTime = this.lastTick = currentTime;

        for (const comp of this.components)
            comp.startTicking?.(this.lastTick);

        // ladies and gentlement, start your engines
        this.tick(this.lastTick);
        document.addEventListener("visibilitychange", this.visibilityCallback);
        window.addEventListener("focus", this.visibilityCallback);
        window.addEventListener("blur", this.visibilityCallback);
        this.manRender.renderer.domElement.addEventListener("webglcontextrestored", this.visibilityCallback); // a GPU process that dies inside a frame can fail it before the loss is reported
        this.onVisibilityChange();
    }

    protected async configureGUI(): Promise<void> {
        let plugins: InstalledPlugin_T[] = [];
        const pluginErrors: string[] = [];

        try {
            plugins = loadPlugins("skin");
        } catch (error) {
            pluginErrors.push(error instanceof Error ? error.message : String(error));
        }

        const params = new URLSearchParams(location.search), url = params.get("skin");
        const skins = params.has("skipPluginSkins") ? [] : plugins.flatMap(({ enabled, plugin }) => enabled && plugin.kind === "skin" ? [plugin] : []);
        const slots = Object.assign({}, ...skins.map(plugin => plugin.slots));
        const textures = Object.assign({}, ...skins.map(plugin => plugin.textures));
        const skin = new Skin(new SkinTextures({ slots, textures }));

        for (const plugin of skins) {
            if (!plugin.source) continue;

            const module = URL.createObjectURL(new Blob([plugin.source], { type: "text/javascript" }));
            try {
                const { overrides } = (await import(/* webpackIgnore: true */ module)).default();

                if (overrides !== undefined && (!overrides || typeof overrides !== "object")) throw new Error("Expected an object of Skin overrides.");
                Object.assign(skin, overrides);
            } catch (error) {
                pluginErrors.push(`${plugin.name}: ${error instanceof Error ? error.message : String(error)}`);
            } finally {
                URL.revokeObjectURL(module);
            }
        }

        if (url) Object.assign(skin, (await import(/* webpackIgnore: true */ url)).default); // user skins duck-type their factory overrides onto the retail skin

        this.manGUI.configureSkin(skin, pluginErrors);
    }

    protected attach<T extends IEngineComponent<any>>(comp: T): T {
        this.components.push(comp.setParent(this));
        return comp;
    }
    public getComponent(component: "script"): UnScriptVM;
    public getComponent(component: "asset"): AssetManager;
    public getComponent(component: "render"): RenderManager;
    public getComponent(component: "audio"): AudioManager;
    public getComponent(component: "physics"): PhysicsManager;
    public getComponent(component: "ui"): UIManager;
    public getComponent(component: "input"): InputManager;
    public getComponent(component: "network"): NetworkManager;
    public getComponent(component: "gui"): GameGUI_T;
    public getComponent(component: unknown): unknown {
        switch (component) {
            case "script": return this.scriptVM;
            case "asset": return this.manAsset;
            case "render": return this.manRender;
            case "audio": return this.manAudio;
            case "physics": return this.manPhysics;
            case "ui": return this.manUI;
            case "input": return this.manInput;
            case "network": return this.manNetwork;
            case "gui": return this.manGUI;
            default: throw new Error(`Unknown component: ${component}`);
        }
    }

    public setParent(_parent: GameManager): this { return this; } // this is the root
    public getParent() { return this; }
    public getCurrentTime() { return this.currentTime; }
    public getBackgroundBudget(): number { return Math.max(0.3, Math.min(8, Math.max(this.frameInterval * 0.12, this.frameInterval - this.tickCost - 1.2)) - this.backgroundTime); }
    public addBackgroundTime(time: number): void { this.backgroundTime += time; }
    public isWorldLoading(): boolean { return this.manNetwork ? this.manNetwork.isWorldLoading() : false; }

    public onBeforeEngineTick(currentTime: number, deltaTime: number): void { for (const comp of this.components) comp.onBeforeEngineTick?.(currentTime, deltaTime); }
    public onEngineTick(currentTime: number, deltaTime: number): void { for (const comp of this.components) comp.onEngineTick?.(currentTime, deltaTime); }
    public onAfterEngineTick(currentTime: number, deltaTime: number): void { for (const comp of this.components) comp.onAfterEngineTick?.(currentTime, deltaTime); }

    protected tick(currentTime: number): void {
        currentTime = Math.max(currentTime, this.lastTick);
        const frameTime = currentTime - this.lastTick, deltaTime = this.manNetwork ? this.manNetwork.getReplayDeltaTime(frameTime) : frameTime;

        this.lastTick = currentTime;
        if (deltaTime === null) return;
        this.currentTime += deltaTime;

        const start = performance.now();

        if (frameTime > 2 && frameTime < 50) this.frameInterval += (frameTime - this.frameInterval) * (frameTime < this.frameInterval ? 1 : 0.02);
        this.backgroundTime = 0;

        this.onBeforeEngineTick(this.currentTime, deltaTime);
        this.onEngineTick(this.currentTime, deltaTime);
        this.onAfterEngineTick(this.currentTime, deltaTime);
        this.tickCost += (performance.now() - start - this.backgroundTime - this.tickCost) * 0.1;
    }

    protected onHandleAnimationFrame(currentTime: number): void {
        if (document.hidden || !document.hasFocus()) return;

        this.tick(currentTime);
        this.animationFrameHandle = requestAnimationFrame(this.animationFrameCallback);
    }

    protected onVisibilityChange(): void {
        cancelAnimationFrame(this.animationFrameHandle);
        if (this.backgroundWorker) {
            this.backgroundWorker.terminate();
            this.backgroundWorker = null;
        }

        if (document.hidden || !document.hasFocus()) {
            const url = URL.createObjectURL(new Blob(["let isReady = true; onmessage = () => isReady = true; setInterval(() => { if (isReady) postMessage(0); isReady = false; }, 1000 / 30);"], { type: "text/javascript" }));
            const worker = this.backgroundWorker = new Worker(url);

            URL.revokeObjectURL(url);
            worker.onmessage = () => {
                worker.postMessage(0); // a tick slower than the interval must not fill the queue, the page stops answering
                if ((document.hidden || !document.hasFocus()) && this.backgroundWorker === worker) this.tick(performance.now());
            };
        } else this.animationFrameHandle = requestAnimationFrame(this.animationFrameCallback);
    }
}

export default GameManager;
