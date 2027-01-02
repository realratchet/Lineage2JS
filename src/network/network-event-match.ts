import { BufferGeometry, Group, Line, LineBasicMaterial, Points, PointsMaterial, Vector3 } from "three";
import type NetworkManager from "./network-manager";
import type PacketReader from "./packet-reader";
import { GameServerExPacket_T, EventMatchMessage_T, type AbnormalStatus_T } from "@chronicle/network/game-packets";
import FireCrackerAction from "../assets/unreal/skills/firecracker-action";
import SkillEffectHost from "@chronicle/objects/components/skill-effect-host";
import type { NpcSkillAttack_T } from "@l2js/engine/contracts/pawn";
import type { NetObject_T } from "./network-actors";
import type { SkillActor_T } from "../assets/unreal/skills/skill-effect-host";
import type CollidingMesh from "../objects/colliding-mesh";
import { APPENDIX_SELECTED_BLUE, APPENDIX_SELECTED_RED, APPENDIX_TEAM_BLUE, APPENDIX_TEAM_RED } from "@chronicle/objects/components/pawn-appendix-component";
import type DecodeLibrary from "@l2js/engine/decode-library";
import Nameplate from "../rendering/nameplate";

export type EventMatchPlayer_T = { objectId: number, name: string, hp: number, maxHp: number, mp: number, maxMp: number, cp: number, maxCp: number, attributes: number[], effects: AbnormalStatus_T[] };
export type EventMatchManagePlayer_T = { team: number, role: number, objectId: number, name: string, classId: number, level: number };
export type EventMatchManage_T = { id: number, state: number, team1State: number, team1: string, team2State: number, team2: string, fenceState: number, players: EventMatchManagePlayer_T[] };
export type EventMatchState_T = { id: number, observing: boolean, teamNames: [string, string], scores: [number, number], teams: [EventMatchPlayer_T[], EventMatchPlayer_T[]], gmVisible: boolean, management: EventMatchManage_T | null };

class ServerPrimitive extends Group {
    public constructor(name: string, origin: Vector3, public readonly collisionRadius: number, public readonly collisionHeight: number) {
        super();
        this.name = name;
        this.position.copy(origin);
    }
}

type Fence_T = { state: number, position: Vector3, width: number, height: number, meshes: CollidingMesh[] };

const FENCE_MESHES = ["Aden_Colosseum.aden_colosseum_fence01", "Aden_Colosseum.aden_colosseum_fence02"];
const FIRECRACKERS = [...Array.from({ length: 4 }, (_, i) => `LineageEffect.e_u519_fireseed_${i}`), ...Array.from({ length: 4 }, (_, i) => `LineageEffect.e_u519_firecracker_${i}`)];

function readPlayer(packet: PacketReader, count: number): EventMatchPlayer_T {
    return { objectId: packet.d(), name: packet.S(), hp: packet.d(), maxHp: packet.d(), mp: packet.d(), maxMp: packet.d(), cp: packet.d(), maxCp: packet.d(), attributes: Array.from({ length: count - 6 }, () => packet.d()), effects: [] };
}

function checkPacket(packet: PacketReader) {
    if (packet.getRemaining()) throw new Error(`Invalid event match packet trailing data.`);
}

function readCount(packet: PacketReader, minSize: number): number {
    const count = packet.d();
    if (count < 0 || count > Math.floor(packet.getRemaining() / minSize)) throw new Error(`Invalid event match count '${count}'.`);
    return count;
}

function readPosition(packet: PacketReader): Vector3 { return new Vector3(packet.d(), packet.d(), packet.d()); }

export class NetworkEventMatch {
    protected readonly state: EventMatchState_T = { id: -1, observing: false, teamNames: ["", ""], scores: [0, 0], teams: [[], []], gmVisible: false, management: null };
    protected readonly fences = new Map<number, Fence_T>();
    protected fenceFactory: Promise<(() => CollidingMesh)[]> = null;
    protected firecrackerLibrary: Promise<DecodeLibrary> = null;
    protected readonly fireworks: FireCrackerAction[] = [];
    protected readonly primitives = new Set<Group>();
    protected readonly primitiveLabels = new Set<Nameplate>();
    protected generation = 0;

    public constructor(protected readonly network: NetworkManager) {}

    public getState(): EventMatchState_T { return this.state; }

    public onPacket(opcode: GameServerExPacket_T, packet: PacketReader): void {
        const state = this.state;
        switch (opcode) {
            case GameServerExPacket_T.ExEventMatchObserver: { // Engine 0x6db1a0.
                const id = packet.d(), observing = packet.c();
                packet.c();
                const first = packet.S(), second = packet.S();
                packet.d(); packet.d(); packet.d();
                checkPacket(packet);
                if (observing !== 1 && state.observing) state.teams.forEach((_, team) => this.clearRings(team));
                if (observing === 1) {
                    state.id = id;
                    state.teamNames = [first, second];
                    state.scores = [0, 0];
                    state.teams = [[], []];
                }
                state.observing = observing === 1;
                break;
            }
            case GameServerExPacket_T.ExEventMatchMessage: {
                const type = packet.c() as EventMatchMessage_T, message = type === EventMatchMessage_T.STRING ? packet.S() : "";
                checkPacket(packet);
                if (type > EventMatchMessage_T.STATIC_5) throw new Error(`Invalid event match message '${type}'.`);
                this.network.community.eventMatchMessageType = type;
                this.network.ui.showEventMatchMessage(type, message);
                return;
            }
            case GameServerExPacket_T.ExEventMatchScore: {
                const id = packet.d(), first = packet.d(), second = packet.d();
                checkPacket(packet);
                if (id === state.id) state.scores = [first, second];
                break;
            }
            case GameServerExPacket_T.ExEventMatchTeamInfo: {
                const id = packet.d(), team = packet.c(), count = readCount(packet, 46);
                const players = Array.from({ length: count }, () => readPlayer(packet, 10));
                checkPacket(packet);
                if (players.length > 9) players.length = 9;
                if (team >= 1 && team <= 2) {
                    if (id === state.id) {
                        state.teams[team - 1] = players;
                        for (const player of players) this.markFighter(this.network.actors.objects.get(player.objectId));
                    }
                    if (state.management?.id === id) {
                        state.management.players = state.management.players.filter(player => player.team !== team);
                        for (const player of players)
                            state.management.players.push({ team, role: 0, objectId: player.objectId, name: player.name, classId: player.attributes[1], level: player.attributes[0] });
                    }
                }
                break;
            }
            case GameServerExPacket_T.ExEventMatchCreate: {
                const id = packet.d();
                checkPacket(packet);
                state.gmVisible = true;
                state.management = { id, state: 0, team1State: 0, team1: "", team2State: 0, team2: "", fenceState: 0, players: [] };
                break;
            }
            case GameServerExPacket_T.ExEventMatchUserInfo: {
                const player = readPlayer(packet, 8);
                checkPacket(packet);
                for (const team of state.teams) {
                    const previous = team.find(entry => entry.objectId === player.objectId);
                    if (previous) Object.assign(previous, player, { attributes: [...player.attributes, ...previous.attributes.slice(2)], effects: previous.effects });
                }
                break;
            }
            case GameServerExPacket_T.ExColosseumFenceInfo: {
                const id = packet.d(), fenceState = packet.d(), position = readPosition(packet), width = packet.d(), height = packet.d();
                checkPacket(packet);
                void this.setFence(id, fenceState, position, width, height);
                break;
            }
            case GameServerExPacket_T.ExEventMatchSpelledInfo: {
                const id = packet.d(), objectId = packet.d(), count = readCount(packet, 10);
                const effects = Array.from({ length: count }, () => ({ id: packet.d(), level: packet.h(), duration: packet.d() }));
                checkPacket(packet);
                if (id === state.id) for (const team of state.teams) {
                    const player = team.find(entry => entry.objectId === objectId);
                    if (player) player.effects = effects;
                }
                break;
            }
            case GameServerExPacket_T.ExEventMatchFirecracker: {
                const objectId = packet.d();
                checkPacket(packet);
                void this.firecracker(objectId);
                break;
            }
            case GameServerExPacket_T.ExEventMatchTeamUnlocked: {
                const id = packet.d(), team = packet.c();
                checkPacket(packet);
                if (id === state.id && team >= 1 && team <= 2) this.unlockTeam(team - 1);
                if (state.management?.id === id && team >= 1 && team <= 2) {
                    if (team === 1) state.management.team1State = 0;
                    else state.management.team2State = 0;
                    state.management.players = state.management.players.filter(player => player.team !== team);
                }
                break;
            }
            case GameServerExPacket_T.ExEventMatchGMTest:
                checkPacket(packet);
                state.gmVisible = true;
                break;
            case GameServerExPacket_T.ExEventMatchManage: {
                const id = packet.d(), status = packet.c(), team1State = packet.c(), team1 = packet.S(), team2State = packet.c(), team2 = packet.S(), fenceState = packet.c();
                const count = readCount(packet, 16);
                const players = Array.from({ length: count }, () => ({ team: packet.c(), role: packet.c(), objectId: packet.d(), name: packet.S(), classId: packet.d(), level: packet.d() }));
                checkPacket(packet);
                state.gmVisible = true;
                state.management = { id, state: status, team1State, team1, team2State, team2, fenceState, players };
                break;
            }
            case GameServerExPacket_T.ExServerPrimitive:
                this.onServerPrimitive(packet);
                return;
        }
        this.network.ui.setEventMatch(state);
        state.gmVisible = false;
    }

    public selectFighter(team: number, index: number): void {
        const ring = team ? APPENDIX_SELECTED_BLUE : APPENDIX_SELECTED_RED; // C4 0x1012e330

        this.state.teams[team].forEach((player, i) => {
            const object = this.network.actors.objects.get(player.objectId);

            if (object) this.network.combat.updateAppendixState(object, i === index ? object.appendixState | ring : object.appendixState & ~ring);
        });
    }

    public markFighter(object: NetObject_T): void { // C4 0x1012dc40, 0x1012e850
        const team = object && this.state.observing ? this.state.teams.findIndex(members => members.some(player => player.objectId === object.objectId)) : -1;

        if (team >= 0) this.network.combat.updateAppendixState(object, object.appendixState | (team ? APPENDIX_TEAM_BLUE : APPENDIX_TEAM_RED));
    }

    protected unlockTeam(team: number): void {
        this.clearRings(team);
        this.state.teams[team] = [];
    }

    protected clearRings(team: number): void { // C4 0x1012ed70, 0x1012df60
        for (const player of this.state.teams[team]) {
            const object = this.network.actors.objects.get(player.objectId);

            if (object) this.network.combat.updateAppendixState(object, 0);
        }
    }

    protected async firecracker(objectId: number): Promise<void> {
        const actor = this.network.actors.objects.get(objectId)?.actor;
        if (!actor) return;
        const generation = this.generation, render = this.network.getParent().getComponent("render"), asset = this.network.getParent().getComponent("asset");
        if (!this.firecrackerLibrary) this.firecrackerLibrary = asset.loadEffectTemplates(FIRECRACKERS);
        const assets = await this.firecrackerLibrary;
        if (generation !== this.generation || !actor.parent) return;
        const host = new SkillEffectHost(render, (effect, owner) => render.addTransientEffect(effect, owner as any), effect => render.removeTransientEffect(effect));
        this.fireworks.push(new FireCrackerAction(host, actor as unknown as SkillActor_T, { assets } as NpcSkillAttack_T, 0, this.network.getParent().getCurrentTime()));
    }

    protected async setFence(id: number, state: number, position: Vector3, width: number, height: number): Promise<void> {
        let fence = this.fences.get(id);
        if (!fence) {
            fence = { state, position, width: Math.trunc(width / 100) * 100, height: Math.trunc(height / 100) * 100, meshes: [] };
            this.fences.set(id, fence);
        } else {
            if (fence.state === state) return;
            fence.state = state;
        }

        this.clearFence(fence);
        if (!state) return;
        if (state < 1 || state > 2) throw new Error(`Invalid fence state '${state}'.`);
        if (!this.fenceFactory) this.fenceFactory = this.network.getParent().getComponent("asset").loadStaticMeshes(FENCE_MESHES);
        const target = fence, generation = this.generation;
        const factories = await this.fenceFactory;
        if (generation !== this.generation || this.fences.get(id) !== target || target.state !== state || target.meshes.length) return;
        const render = this.network.getParent().getComponent("render"), physics = render.getPhysicsManager();
        const { x, y, z } = target.position, w = target.width / 2, h = target.height / 2;
        const place = (kind: number, px: number, py: number, yaw: number) => {
            const mesh = factories[kind]();
            const location = new Vector3(px, py, z), delta = new Vector3(), extent = new Vector3(15, 15, kind ? 8 : 10.5);
            const query = { location, delta, extent, traceWorld: true, sourceIsPlayer: false, ignorePawns: true };
            let hit;
            for (let i = 1; i <= 30; i++) {
                location.z = z + 30 * i;
                delta.z = -60 * i;
                hit = physics.singleLineCheck(query);
                if (hit && hit.location.z !== 0) break;
            }
            mesh.position.copy(hit ? hit.location : location.setZ(z));
            mesh.rotation.z = yaw;
            mesh.name = `ColosseumFence${id}`;
            render.scene.add(mesh);
            mesh.updateMatrixWorld(true);
            physics.registerSimulationObjects(mesh);
            target.meshes.push(mesh);
            render.queueShaderCompile(mesh);
        };
        // Engine.dll MakeColumn 0x7394a4, MakeWall 0x739914 and 0x739d4d.
        for (const side of [-1, 1]) for (const end of [-1, 1]) place(0, x + side * (w + 7.5), y + end * (h + 7.5), 0);
        if (state === 2) {
            for (let dx = -w + 50; dx < w; dx += 100) for (const side of [-1, 1]) place(1, x + dx, y + side * (h + 7.5), 0);
            for (let dy = -h + 50; dy < h; dy += 100) for (const side of [-1, 1]) place(1, x + side * (w + 7.5), y + dy, Math.PI / 2);
        }
    }

    protected clearFence(fence: Fence_T): void {
        const physics = this.network.getParent().getComponent("render").getPhysicsManager();
        for (const mesh of fence.meshes) {
            physics.unregisterSimulationObjects(mesh);
            mesh.removeFromParent();
        }
        fence.meshes.length = 0;
    }

    protected onServerPrimitive(packet: PacketReader): void {
        const name = packet.S(), origin = readPosition(packet), radius = packet.d(), height = packet.d();
        const count = readCount(packet, 1);
        const entries: { name: string, start: Vector3, end: Vector3, color: number, alpha: number }[] = [];
        for (let i = 0; i < count; i++) {
            const type = packet.c();
            if (type !== 1 && type !== 2) throw new Error(`Unknown server primitive '${type}'.`);
            const label = packet.S();
            // Engine.dll 0x6de079 stores integer components in FPlane; FColor 0x641140 multiplies each by 255.
            const r = packet.d() > 0 ? 255 : 0, g = packet.d() > 0 ? 255 : 0, b = packet.d() > 0 ? 255 : 0, alpha = packet.d() > 0 ? 255 : 0;
            const start = readPosition(packet), end = type === 2 ? readPosition(packet) : null;
            entries.push({ name: label, start, end, color: (r << 16) | (g << 8) | b, alpha });
        }
        checkPacket(packet);
        if (!count) return;
        const group = new ServerPrimitive(name, origin, radius, height), canvas = this.network.ui.getScreenCanvas();
        // FDynamicActor::Render 0x8efe71 passes world coordinates, not actor-local coordinates.
        for (const entry of entries) {
            const start = entry.start.sub(origin), end = entry.end?.sub(origin);
            const geometry = new BufferGeometry().setFromPoints(end ? [start, end] : [start]);
            const options = { color: entry.color, transparent: entry.alpha < 255, opacity: entry.alpha / 255, depthTest: !!end, depthWrite: false };
            const primitive = end ? new Line(geometry, new LineBasicMaterial(options)) : new Points(geometry, new PointsMaterial({ ...options, size: 5, sizeAttenuation: false }));
            primitive.name = entry.name;
            group.add(primitive);
            if (entry.name) {
                const label = new Nameplate();
                label.material.depthTest = false;
                label.update(canvas, entry.name, "", (entry.alpha << 24) | entry.color, 0, null);
                label.position.copy(start);
                if (end) label.position.add(end).multiplyScalar(0.5);
                group.add(label);
                this.primitiveLabels.add(label);
            }
        }
        this.network.getParent().getComponent("render").scene.add(group);
        this.primitives.add(group);

    }

    public tick(currentTime: number): void {
        for (let i = this.fireworks.length - 1; i >= 0; i--)
            if (!this.fireworks[i].update(currentTime)) this.fireworks.splice(i, 1);
        if (this.primitiveLabels.size) {
            const render = this.network.getParent().getComponent("render"), renderer = render.renderer, camera = render.camera;
            const height = renderer.domElement.height / renderer.getPixelRatio(), scale = 2 / (height * camera.projectionMatrix.elements[5]);
            for (const label of this.primitiveLabels) label.scale.set(label.width * scale, label.height * scale, 1);
        }
    }

    public reset(): void {
        this.generation++;
        this.state.id = -1;
        this.state.observing = this.state.gmVisible = false;
        this.state.teams = [[], []];
        this.state.teamNames = ["", ""];
        this.state.scores = [0, 0];
        this.state.management = null;
        for (const fence of this.fences.values()) this.clearFence(fence);
        this.fences.clear();
        for (const firework of this.fireworks) firework.clear();
        this.fireworks.length = 0;
        for (const label of this.primitiveLabels) label.dispose();
        this.primitiveLabels.clear();
        for (const group of this.primitives) {
            group.removeFromParent();
            group.traverse(object => {
                const primitive = object as Line | Points;
                if (primitive.geometry) { primitive.geometry.dispose(); (primitive.material as LineBasicMaterial).dispose(); }
            });
        }
        this.primitives.clear();
        this.network.ui?.setEventMatch(this.state);
    }
}

export default NetworkEventMatch;
