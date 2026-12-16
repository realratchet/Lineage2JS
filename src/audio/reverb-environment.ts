import { Box3, Vector3 } from "three";
import type AudioManager from "./audio-manager";
import type PhysicsManager from "../physics/physics-manager";
import type { CollisionQuery_T } from "../physics/collision-world";
import type { SectorObject } from "../objects/zone-object";

const range = 2400;
const outdoorRange = 10000;
const cellSize = 128;
const tmpBounds = new Box3(), tmpCell = new Vector3();
const arrRays: Vector3[] = [];
const arrClip = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
const arrClipped: Vector3[] = [];
const tmpCenter = new Vector3();
const arrOrigins = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];

export const echoDelay = 0.165;
const arrEarlyDelays = [0.009, 0.024, 0.05, 0.095];
export const firstEchoTap = arrEarlyDelays.length;
export const arrReflectionDelays = [...arrEarlyDelays, 0.15, 0.2, 0.26, 0.31, 0.38, 0.45, 0.55];
export type Reflection_T = { x: number, y: number, gain: number };
export type Reverb_T = { short: number, long: number, echo: number, reflections: Reflection_T[] };

export type SoundZone_T = {
    enabled: boolean;
    underwater: boolean;
    sector: string;
    zone: number;
    leaf: number;
    cell: string;
    indoors: boolean;
    cached: boolean;
    reverb: Reverb_T;
};

function isIndoorZone(sector: SectorObject, zone: number): boolean {
    return zone > 0 && !(sector.outdoorZoneMask & (1n << BigInt(zone)));
}

function addReflection(reflections: Reflection_T[], ray: Vector3, distance: number, gain: number): void {
    const delay = 2 * distance / 34300;
    const end = distance > range ? arrReflectionDelays.length : firstEchoTap;
    let tap = distance > range ? firstEchoTap : 0;
    while (tap + 1 < end && 2 * delay > arrReflectionDelays[tap] + arrReflectionDelays[tap + 1]) tap++;
    if (!reflections[tap] || gain > reflections[tap].gain)
        reflections[tap] = { x: ray.x / range, y: ray.y / range, gain };
}

function getLeafOrigins(sector: SectorObject, position: Vector3, cell?: Vector3): boolean {
    const x = Math.fround(position.x), y = Math.fround(position.y), z = Math.fround(position.z);
    const { min, max } = sector.gridBounds;
    const left = cell ? cell.x * cellSize : Math.min(min.x, x);
    const bottom = cell ? cell.y * cellSize : Math.min(min.z, y);
    const right = cell ? left + cellSize : Math.max(max.x, x);
    const top = cell ? bottom + cellSize : Math.max(max.z, y);
    let source = arrClip, target = arrClipped, count = 4;
    source[0].set(left, bottom, z);
    source[1].set(right, bottom, z);
    source[2].set(right, top, z);
    source[3].set(left, top, z);

    // Clip the sector at listener height by the planes on the path to this leaf.
    let index = 0;
    while (index >= 0) {
        const node = sector.bspNodes[index], plane = node.plane;
        const front = y * plane.y + z * plane.z + x * plane.x >= plane.w;
        index = front ? node.front : node.back;
        if (!plane.x && !plane.y) continue;

        const sign = front ? 1 : -1;
        let previous = source[count - 1], distance = sign * (previous.y * plane.y + z * plane.z + previous.x * plane.x - plane.w);
        let next = 0;
        for (let i = 0; i < count; i++) {
            const point = source[i], d = sign * (point.y * plane.y + z * plane.z + point.x * plane.x - plane.w);
            if (distance * d < 0) {
                if (!target[next]) target[next] = new Vector3();
                target[next++].lerpVectors(previous, point, distance / (distance - d));
            }
            if (d >= 0) {
                if (!target[next]) target[next] = new Vector3();
                target[next++].copy(point);
            }
            previous = point;
            distance = d;
        }
        if (!next) throw new Error(`Empty BSP leaf section in ${sector.name} at ${x}, ${y}, ${z}`);
        const tmp = source;
        source = target;
        target = tmp;
        count = next;
    }

    if (!cell) {
        tmpBounds.makeEmpty();
        for (let i = 0; i < count; i++) tmpBounds.expandByPoint(source[i]);
        const { min, max } = tmpBounds;
        if (max.x - min.x > range || max.y - min.y > range) return false;
    }

    tmpCenter.set(0, 0, 0);
    for (let i = 0; i < count; i++) tmpCenter.add(source[i]);
    tmpCenter.divideScalar(count);
    for (let i = 0; i < 4; i++) {
        const t = i * count / 4, j = Math.floor(t);
        arrOrigins[i].lerpVectors(source[j], source[(j + 1) % count], t - j).lerp(tmpCenter, 0.5);
    }
    return true;
}

for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    arrRays.push(new Vector3(Math.cos(angle), Math.sin(angle), 0.08).setLength(range));
}
for (let i = 0; i < 4; i++) {
    const angle = i * Math.PI / 2;
    arrRays.push(new Vector3(Math.cos(angle), Math.sin(angle), 1).setLength(range));
}

export class ReverbEnvironment {
    protected readonly query: CollisionQuery_T = { location: new Vector3(), delta: new Vector3(), extent: new Vector3(), sourceIsPlayer: false, ignorePawns: true, traceWorld: true };
    protected sector: SectorObject = null;
    protected current: Reverb_T = null;
    protected nextUpdate = 0;
    protected zone = 0;
    protected leafIndex = -1;
    protected cell: string = null;
    protected cached = false;

    public getSoundZone(audio: AudioManager): SoundZone_T {
        const index = this.sector?.index;
        return {
            enabled: audio.getEnhancedAudio(),
            underwater: audio.getUnderwater(),
            sector: index ? `${index.x}_${index.y}` : null,
            zone: this.zone,
            leaf: this.leafIndex,
            cell: this.cell,
            indoors: !!this.sector && isIndoorZone(this.sector, this.zone),
            cached: this.cached,
            reverb: this.current
        };
    }

    public update(currentTime: number, position: Vector3, sector: SectorObject, physics: PhysicsManager, audio: AudioManager): void {
        if (!sector || !sector.hasFinishedLoading) {
            if (this.current) audio.setReverb(0, 0);
            this.current = null;
            this.cell = null;
            this.sector = null;
            return;
        }

        const query = this.query;
        if (this.sector === sector && (currentTime < this.nextUpdate || query.location.distanceToSquared(position) < 16 * 16)) return;

        this.sector = sector;
        this.nextUpdate = currentTime + 250;

        const region = sector.pointRegion(position);
        this.zone = region.ZoneNumber;
        this.leafIndex = region.iLeaf;
        const reverb = this.getReverb(position, physics);
        query.location.copy(position);

        if (this.current === reverb) return;

        this.current = reverb;
        if (reverb) audio.setReverb(reverb.short, reverb.long, reverb.echo, reverb.reflections);
        else audio.setReverb(0, 0);
    }

    protected getReverb(position: Vector3, physics: PhysicsManager): Reverb_T {
        const leaf = this.sector.bspLeaves[this.leafIndex];
        this.cell = null;
        this.cached = !!leaf?.reverb;
        if (!leaf) return null;
        if (leaf.reverb) return leaf.reverb;

        if (!leaf.cacheReverb) {
            if (getLeafOrigins(this.sector, position)) {
                leaf.reverb = this.sample(physics);
                return leaf.reverb;
            }
            leaf.cacheReverb = new Map();
        }

        tmpCell.set(Math.fround(position.x), Math.fround(position.y), Math.fround(position.z)).divideScalar(cellSize).floor();
        this.cell = `${tmpCell.x},${tmpCell.y},${tmpCell.z}`;
        let reverb = leaf.cacheReverb.get(this.cell);
        this.cached = !!reverb;
        if (!reverb) {
            getLeafOrigins(this.sector, position, tmpCell);
            reverb = this.sample(physics);
            leaf.cacheReverb.set(this.cell, reverb);
        }
        return reverb;
    }

    protected sample(physics: PhysicsManager): Reverb_T {
        const query = this.query;
        const indoors = isIndoorZone(this.sector, this.zone);
        query.location.copy(tmpCenter);
        query.delta.set(0, 0, indoors ? range * 4 : range);
        const roof = physics.singleLineCheck(query);
        const height = roof ? roof.time * query.delta.z : 0;

        const reflections: Reflection_T[] = [];
        let walls = 0, ceiling = height > 0 ? 1 / 5 : 0;
        let distance = Math.min(height, range), hits = height > 0 ? 1 : 0;
        let openAbove = 1, distantWalls = 0;

        for (let i = 0; i < arrRays.length; i++) {
            const ray = arrRays[i], length = i < 8 && !indoors ? outdoorRange : range;
            query.location.copy(arrOrigins[i % 4]);
            query.delta.copy(ray).multiplyScalar(length / range);
            const hit = physics.singleLineCheck(query);
            if (!hit || hit.time <= 0) continue;

            const travel = hit.time * length;
            if (travel > range) {
                const facing = -hit.normal.dot(ray) / range;
                if (facing < 0.45 || Math.abs(hit.normal.z) > 0.7) continue;

                distantWalls += facing * facing;
                addReflection(reflections, ray, travel, 0.2 * facing * facing / (1 + travel / 4800));
                continue;
            }

            if (i < 8) {
                walls += (1 - 0.6 * travel / range) / 8;
                addReflection(reflections, ray, travel, 0.13 / (1 + travel / range * 4));
            } else {
                ceiling += 1 / 5;
                openAbove -= (1 - hit.time) / 4;
            }
            distance += travel;
            hits++;
        }

        const enclosure = walls * (0.25 + 0.75 * ceiling) + (indoors ? 0.15 : 0) * ceiling;
        const size = hits ? Math.min(1, Math.max(0, (distance / hits - 120) / 800)) : 0;
        const blend = size * ceiling;
        const clearance = Math.min(1, Math.max(0, (openAbove - 0.3) * 2));
        const echo = indoors ? clearance * Math.min(1, Math.max(0, (height - 1300) / 1200)) : 0;
        const tail = Math.min(0.14, Math.max(0, distantWalls - 1) * 0.075);

        return { short: 0.32 * enclosure * Math.sqrt(1 - blend), long: Math.max(0.42 * enclosure * Math.sqrt(blend), 0.34 * echo, tail), echo: 0.22 * echo, reflections };
    }
}

export default ReverbEnvironment;
