import type { Object3D, PerspectiveCamera, Scene } from "three";
import Player from "../../player";
import type PlayerController from "../../objects/player-controller";
import type WaterEffectsComponent from "../../physics/components/water-effects-component";
import { getProperty } from "../../ue-script/vm";
import type RenderManager from "../render-manager";

export class LocalPlayerComponent {
    protected player: Player;

    public constructor(renderManager: RenderManager, protected readonly scene: Scene, protected readonly getController: () => PlayerController) {
        this.player = new Player(renderManager);
    }

    public attachPlayer(): void {
        this.scene.add(this.player);
        this.player.name = "Player";
        // this.player.visible = false;
        // this.player.position.set(-87063.33997244012, -3257.2213744465607, 239964.66910649382);   // outside village
        // this.player.position.set(-87063.33997244012, -3637.2213744465607, 239964.66910649382);   // outside village
        this.player.position.set(-87063.33997244012, 239964.66910649382, -3637.2213744465607);   // outside village
        // this.player.position.set(-85824.17160558623, -2420.568413807578+100, 247100.09013224754); // on the hill
    }

    public getPlayer(): Player { return this.player; }
    public getWaterEffects(): WaterEffectsComponent { return this.player.getComponent<WaterEffectsComponent>("waterEffects"); }
    public attachWaterEffects(): void { this.scene.add(this.getWaterEffects().underWaterEffect); }

    public setPlayer(player: Player): void {
        this.getWaterEffects().underWaterEffect.removeFromParent();
        this.player.deleteLandmark();
        this.player = player;
        this.getController().setPawn(player);
        this.attachWaterEffects();
    }

    public getViewTarget(): Object3D {
        const controller = this.getController();
        const target = getProperty(controller, "ViewTarget");

        return !target || target === controller ? this.player : target as unknown as Object3D;
    }

    public updateWaterPresentation(camera: PerspectiveCamera, timeOfDay: number): void {
        const water = this.getWaterEffects();

        // UL2NEnvManager::IsDay (L2.exe 0x7b7320): 6.0 <= time <= 24.0.
        water.setUnderWaterState(camera.position, timeOfDay >= 6 && timeOfDay <= 24);
        water.underWaterEffect.updatePresentation(camera);
    }
}

export default LocalPlayerComponent;
