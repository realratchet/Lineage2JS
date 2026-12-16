import { Vector3 } from "three";
import type RenderManager from "../rendering/render-manager";
import type { SectorObject } from "../objects/zone-object";
import type { CollisionQuery_T } from "../physics/collision-world";

export class SoundRegion {
    protected readonly position = new Vector3();
    protected sectorId = -1;
    protected version = -1;
    public key = "";
    public listener = "";
    public blocked = false;

    public update(sector: SectorObject, position: Vector3): void {
        if (this.key && this.sectorId === sector.id && this.version === sector.doorPortalVersion && this.position.distanceToSquared(position) < 16 * 16) return;

        this.sectorId = sector.id;
        this.version = sector.doorPortalVersion;
        this.position.copy(position);
        this.key = `${sector.id}:${this.version}:${sector.pointRegion(position).iLeaf}:${Math.floor(position.x / 128)}:${Math.floor(position.y / 128)}:${Math.floor(position.z / 128)}`;
        this.listener = "";
    }
}

export class SoundOcclusion {
    protected readonly query: CollisionQuery_T = { location: new Vector3(), delta: new Vector3(), extent: new Vector3(), sourceIsPlayer: false, ignorePawns: true, traceWorld: true };
    protected readonly cacheOcclusion = new Map<string, boolean>();
    protected render: RenderManager = null;
    protected readonly listener = new SoundRegion();
    protected nextUpdate = 0;
    protected remaining = 0;

    public update(currentTime: number, position: Vector3, sector: SectorObject, render: RenderManager): boolean {
        if (!sector || !sector.hasFinishedLoading) {
            if (!this.listener.key) return false;
            this.listener.key = "";
            this.cacheOcclusion.clear();
            return true;
        }

        if (this.listener.key && currentTime < this.nextUpdate) return false;
        this.nextUpdate = currentTime + 100;
        this.remaining = 2;
        this.render = render;
        this.query.location.copy(position);
        this.listener.update(sector, position);
        return true;
    }

    public test(position: Vector3, source: SoundRegion): boolean | undefined {
        const query = this.query;
        if (!this.listener.key || query.location.distanceToSquared(position) < 72 * 72) return false;

        const sector = this.render.getSector(position);
        if (!sector || !sector.hasFinishedLoading) return false;

        source.update(sector, position);
        if (source.listener === this.listener.key) return source.blocked;

        const key = this.listener.key + "/" + source.key;
        let blocked = this.cacheOcclusion.get(key);
        if (blocked === undefined) {
            if (!this.remaining) return undefined;
            this.remaining--;

            query.delta.subVectors(position, query.location);
            const hit = this.render.getPhysicsManager().singleLineCheck(query);
            blocked = !!hit && hit.time > 0 && (1 - hit.time) * query.delta.length() > 16;

            if (this.cacheOcclusion.size >= 1024) this.cacheOcclusion.delete(this.cacheOcclusion.keys().next().value);
            this.cacheOcclusion.set(key, blocked);
        }

        source.listener = this.listener.key;
        source.blocked = blocked;
        return blocked;
    }
}

export default SoundOcclusion;
