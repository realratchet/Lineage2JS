import { DECODE_CACHE_VERSION } from "../assets/decode-version";
import AudioManager from "@chronicle/audio/audio-manager";
import GameManager from "../game/game-manager";
import PhysicsManager from "@chronicle/physics/physics-manager";
import SkillViewerAssetManager from "@chronicle/skill-viewer/skill-viewer-asset-manager";
import SkillViewerRenderManager from "@chronicle/skill-viewer/skill-viewer-render-manager";
import SkillViewerFloor from "./skill-viewer-floor";
import SkillViewerStage from "@chronicle/skill-viewer/skill-viewer-npc";
import PlayerSkillViewerStage from "@chronicle/skill-viewer/skill-viewer-player";
import SkillViewerUI from "./skill-viewer-ui";
import UnScriptVM from "../ue-script/vm";
import { ZUpOrbitControls } from "../rendering/camera/controllers/zup-orbit-controls";
import type { AssetList_T } from "../assets/asset-manager";
import type NetworkManager from "@chronicle/network/network-manager";
import type { HTMLViewportElement_T } from "../rendering/render-manager";
import type { LoadSettings_T } from "@l2js/engine/contracts/config";
import fetchAsset from "../assets/asset-source";
import pickAssetSource from "../asset-source-picker";

const FLOOR_SIZE = 20000;

export class SkillViewerGame extends GameManager {
    public onFrameError: (error: Error) => void = null;

    public static async initialize(viewport: HTMLViewportElement_T, assets: AssetList_T, loadSettings: LoadSettings_T, characterPoolSize?: number): Promise<SkillViewerGame> {
        const game = new SkillViewerGame();

        game.manAsset = new SkillViewerAssetManager(loadSettings, assets, characterPoolSize);
        game.manRender = new SkillViewerRenderManager(viewport);
        game.manPhysics = new PhysicsManager();
        game.manAudio = new AudioManager();
        game.manNetwork = { isObserving: () => false, isInWorld: () => false, isWorldLoading: () => false, getReplayDeltaTime: (frameTime: number) => frameTime } as unknown as NetworkManager;
        game.scriptVM = new UnScriptVM();

        game.attach(game.scriptVM);
        game.attach(game.manPhysics);
        game.attach(game.manRender);
        game.attach(game.manAudio);
        game.attach(game.manAsset);

        return await game.onInit();
    }

    protected tick(currentTime: number): void {
        // one broken skill must not freeze the viewer, report it and keep ticking
        try {
            super.tick(currentTime);
        } catch (e) {
            console.error(e);
            if (this.onFrameError) this.onFrameError(e as Error);
        }

        this.lastTick = Math.max(currentTime, this.lastTick);
    }
}

export async function runSkillViewer(isPlayer: boolean = false): Promise<void> {
    const loadSettings: LoadSettings_T = { textures: "auto", cache: { enabled: true, version: DECODE_CACHE_VERSION }, decodeWorkerPoolSize: isPlayer ? 1 : 3, loadExtendedBoneInfluences: true, loadEmitters: true, loadAudio: true };

    await pickAssetSource();

    const viewport = document.querySelector("viewport") as HTMLViewportElement_T;

    viewport.classList.add("skill-viewer-viewport");

    const assetList = await (await fetchAsset("asset-list.json")).json();
    const game = await SkillViewerGame.initialize(viewport, assetList, loadSettings, isPlayer ? 0 : undefined);
    const renderManager = game.getComponent("render"), assetManager = game.getComponent("asset") as SkillViewerAssetManager;
    const controls = new ZUpOrbitControls(renderManager.camera, renderManager.renderer.domElement);
    const stage = isPlayer ? new PlayerSkillViewerStage(renderManager, assetManager) : new SkillViewerStage(renderManager, assetManager);
    const ui = new SkillViewerUI(stage, controls);

    (global as any).renderManager = renderManager;
    (global as any).skillViewer = { game, stage, ui, controls };

    renderManager.scene.add(new SkillViewerFloor(FLOOR_SIZE));
    renderManager.camera.position.set(0, 900, 450);
    controls.target.set(0, 0, 50);
    controls.update();

    game.onFrameError = error => {
        stage.stop();
        ui.log(`frame error, attacks stopped: ${error.message}`, true);
    };

    game.startTicking(performance.now());

    await ui.init();
}

export default runSkillViewer;
