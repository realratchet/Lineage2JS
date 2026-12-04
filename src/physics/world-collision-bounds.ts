import { Box3 } from "three";
import { WorldCollisionBox } from "three-wasm/StaticMeshCollision";

export class WorldCollisionBounds extends Box3 {
    public readonly isWorldCollisionBounds = true;
    protected collisionBoxes: Set<WorldCollisionBox> = null;

    public acquireCollisionBox(): WorldCollisionBox {
        const box = WorldCollisionBox.create(this);

        if (box) {
            if (!this.collisionBoxes) this.collisionBoxes = new Set();
            this.collisionBoxes.add(box);
        }

        return box;
    }

    public releaseCollisionBox(box: WorldCollisionBox): void {
        this.collisionBoxes.delete(box);
        box.dispose();
    }

    public updateCollisionBox(): void {
        if (this.collisionBoxes)
            for (const box of this.collisionBoxes) box.update(this);
    }
}
