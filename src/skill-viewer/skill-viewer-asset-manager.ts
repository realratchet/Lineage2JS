import AssetManager from "@chronicle/assets/asset-manager";
import type { AssetList_T } from "../assets/asset-source";
import SkillViewerDecodeWorkerClient from "@chronicle/skill-viewer/skill-viewer-decode-worker-client";
import { getMintedSoundUri } from "../assets/sound-uris";
import decodeEnv from "../assets/decoders/env-decoder";
import type RenderManager from "../rendering/render-manager";
import type { INpcDefinition } from "@l2js/engine/contracts/pawn";
import type { LoadSettings_T } from "@l2js/engine/contracts/config";

const CHARACTER_POOL_SIZE = 20;

export class SkillViewerAssetManager extends AssetManager {
    declare protected decodeWorker: SkillViewerDecodeWorkerClient;

    public constructor(settings: LoadSettings_T, assets: AssetList_T, protected readonly characterPoolSize: number = CHARACTER_POOL_SIZE) {
        super(settings, assets);
        this.isStreaming = false;
    }

    protected createDecodeWorker(): SkillViewerDecodeWorkerClient { return new SkillViewerDecodeWorkerClient(this.decodeWorkerPoolSize); }

    public async onInit(): Promise<this> {
        this.prepareDecodeWorker();
        await this.decodeWorker.ready;
        this.isWorkerReady = true;

        const [clientConfig, charGroups, envInfo] = await Promise.all([this.decodeWorker.getClientConfig(this.loadSettings), this.decodeWorker.getCharGroups(this.loadSettings), this.decodeWorker.decodeEnv(this.loadSettings)]);

        this.applyClientConfig(clientConfig, charGroups);
        this.getParent().getComponent("render").setEnv(decodeEnv(envInfo));

        this.decodeWorker.preloadCharacters(this.loadSettings, this.characterPoolSize);

        return this;
    }

    public preloadNpcs(npcs: readonly INpcDefinition[]): void { this.decodeWorker.preloadNpcs(this.loadSettings, npcs); }
    public setEnterEventEnabled(enabled: boolean): void { this.decodeWorker.setEnterEventEnabled(enabled); }

    public releaseUsedLibraries(renderManager: RenderManager): void {
        this.cacheNpcLibraries.clear();

        for (const library of this.decodeWorker.takeUsedLibraries())
            for (const sound of library.soundBlobCache.values()) {
                const uri = getMintedSoundUri(sound);

                if (!uri) continue;

                renderManager.audioManager.releaseSound(uri);
            }
    }

    public async tick(_renderManager: RenderManager) { }
}

export default SkillViewerAssetManager;
