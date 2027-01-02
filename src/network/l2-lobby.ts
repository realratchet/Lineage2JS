import { Vector3 } from "three";
import BaseActor from "@chronicle/base-actor";
import { EActorViewType_T } from "@l2js/engine/contracts/actor";
import { PawnMeshType_T } from "@l2js/engine/contracts/pawn";
import type PawnRenderableComponent from "../rendering/components/pawn-renderable-component";
import MatineePlayer from "../rendering/camera/matinee-player";
import type GameManager from "../game/game-manager";
import type { MatineeScene_T } from "../assets/decode-worker/decode-protocol";
import type { SectorObject, ZoneObject } from "../objects/zone-object";
import type { Appearance_T, Race_T } from "./game-packets";
import type { PawnCreateSelection_T } from "../nwindow/nc-pawn-create-wnd";
import type { LobbyPawnLabel_T } from "../nwindow/nc-lobby-wnd";

export type LobbyView_T = "login" | "select" | "create" | "race";

type AppearanceLoader_T = (appearance: Appearance_T, actor: BaseActor, deferSoundsAndEffects?: boolean) => Promise<void>;

const LOBBY_LEVEL = "lobby";
const SELECTED_SPOT = 7; // Logongrp rows: 0..6 select slots, 7 the spot a selected pawn walks to (Engine.dll SelectedCharacterNum 0x1042d540).
const MAX_SELECT_PAWNS = 7;
const SPAWN_TRACE_HEIGHT = 60; // InsertSelectCharacterInfo traces down from Z+60 (0x1042ef1f, 0x107ccf44); the rows sit at floor height.
const PREVIEW_ROW_OFFSET = 8; // SpawnDefaultCharacter 0x1042e450: preview pawn i = race*4 + class*2 + sex stands at Logongrp row 8+i.
const PREVIEW_CLASS_IDS = [[0, 10], [18, 25], [31, 38], [44, 49], [53, 53]]; // Pawn table 0x1093cec8 base class ids per race: fighter, mystic.
const RACE_EVENT_NAMES = ["HUMAN", "ELF", "DARKELF", "ORC", "DWARF"]; // NWindow 0x10262098 event-name tables.
const RACE_MUSIC = ["CT_Human", "CT_Elf", "CT_Darkelf", "CT_Orc", "CT_Dwarf"]; // UL2ConsoleWnd::SetCurrentMakingRace 0x1042dba0
const CLASS_EVENT_NAMES = ["KNIGHT", "WIZARD"];
const SEX_EVENT_NAMES = ["MAN", "WOMAN"]; // noooo not the hecking transpobia q_q literally shidding and farding
const CHARACTER_SELECT_MUSIC = "assets/music/nt_oren.ogg"; // C4 SetState 0x1042e1d0 uses table 0x109f1348[1] NT_Oren.

const tmpLabelPosition = new Vector3();

export abstract class L2LobbyBase {
    protected readonly manGame: GameManager;
    protected readonly loadAppearance: AppearanceLoader_T;
    protected sector: SectorObject = null;
    protected matinee: MatineePlayer = null;
    protected scenes: MatineeScene_T[] = null;
    protected spots: [number, number, number, number][] = [];
    protected pawns: BaseActor[] = [];
    protected readonly previewPawns = new Map<number, BaseActor>();
    protected readonly previewLoads = new WeakMap<BaseActor, number>();
    protected readonly loadingPawns = new WeakSet<BaseActor>();
    protected readonly pendingRestYaws = new Map<BaseActor, number>();
    protected createSelection: PawnCreateSelection_T = null;
    protected createStage = 0;
    protected selected = -1;
    protected generation = 0;
    protected enterPromise: Promise<void> = null;
    protected abstract loginMusic: string;
    protected abstract createMusic: string;
    protected selectMusic = CHARACTER_SELECT_MUSIC;
    protected raceMusic = RACE_MUSIC.map(name => `assets/music/${name.toLowerCase()}.ogg`);

    public constructor(game: GameManager, loadAppearance: AppearanceLoader_T) {
        this.manGame = game;
        this.loadAppearance = loadAppearance;
    }

    public isActive() { return !!this.sector; }

    public async enter(spots: [number, number, number, number][]) {
        this.spots = spots;

        if (this.enterPromise) return this.enterPromise;
        if (this.sector) return;

        this.enterPromise = this.loadEntry(spots);

        try {
            await this.enterPromise;
        } finally {
            this.enterPromise = null;
        }
    }

    protected async loadEntry(spots: [number, number, number, number][]) {
        await Promise.all([this.loginMusic ? null : this.loadSounds(), this.load(spots)]);
    }

    protected async load(spots: [number, number, number, number][]) {

        const asset = this.manGame.getComponent("asset"), render = this.manGame.getComponent("render");
        const [x, y] = render.getSectorId(new Vector3(spots[0][0], spots[0][1], spots[0][2]));

        asset.setStreaming(render, false);
        render.getEnvironment().setEntryMap(true);
        render.getEnvironment().setTimeToLobbyTime();
        this.manGame.getComponent("input").setCameraLocked(true);
        render.player.visible = false;

        const [sector, scenes] = await Promise.all([asset.setAlwaysLoaded(render, LOBBY_LEVEL, [x, y]), this.scenes || asset.decodeMatineeScenes(LOBBY_LEVEL)]);

        render.setLevel(sector);
        while (!render.isSectorWarm(sector)) await new Promise(resolve => setTimeout(resolve, 50));
        this.sector = sector;
        this.scenes = scenes;
        const skyZone = (sector.zones.children as ZoneObject[]).find(zone => zone.isSkyZoneInfo);

        if (!skyZone) throw new Error(`Lobby SkyZoneInfo is missing`);

        render.skyRenderer.setSkyZone(skyZone, sector);
        render.setHorizontalFov(50);
        this.setupSky(skyZone);
        this.matinee = new MatineePlayer(render.camera, scenes);
    }

    protected abstract loadSounds(): Promise<void>; // the UL2ConsoleWnd constructor reads them once
    protected abstract setupSky(skyZone: ZoneObject): void;
    protected abstract releaseSky(): void;
    protected abstract setView(view: LobbyView_T): void;

    public leave() {
        if (!this.sector) return;

        const asset = this.manGame.getComponent("asset"), render = this.manGame.getComponent("render");

        this.clearPawns();
        this.releaseSky();
        render.getEnvironment().setEntryMap(false);
        render.setLevel(null);
        render.skyRenderer.setSkyZone(null);
        render.setHorizontalFov();
        void render.audioManager.stopMusic();
        asset.unloadAlwaysLoaded(render, LOBBY_LEVEL, this.sector);
        asset.setStreaming(render, true);
        this.manGame.getComponent("input").setCameraLocked(false);
        render.player.visible = true;
        this.sector = null;
        this.matinee = null;
    }

    public getLoginMusic() { return this.loginMusic; }

    public showLogin() {
        this.clearPawns();
        this.setView("login");
        this.matinee.trigger("LogOn_Warp"); // MoveCameraByState 0x1042e9e0: to-state 2 fires LogOn_Warp, 4 fires Char_Select_Warp.
        void this.manGame.getComponent("render").audioManager.playMusic(this.loginMusic, true, true);
    }

    public async showSelect(characters: Appearance_T[], lastUsed = -1) {
        const render = this.manGame.getComponent("render");
        this.setView("select");
        this.matinee.trigger("Char_Select_Warp");
        this.clearPawns();
        void render.audioManager.playMusic(this.selectMusic, true, true);

        const generation = this.generation;

        const slots = characters.slice(0, MAX_SELECT_PAWNS).map((_, i) => i); // InsertSelectCharacterInfo 0x1042eca0 accepts slots 0..6, in arrival order.
        if (lastUsed > 0 && lastUsed < slots.length) slots.unshift(...slots.splice(lastUsed, 1));

        await Promise.all(slots.map(async i => {
            const actor = new BaseActor(render);
            const [x, y, z, yaw] = this.spots[i];

            actor.position.set(x, y, z + SPAWN_TRACE_HEIGHT);
            this.pawns[i] = actor;

            this.loadingPawns.add(actor);
            try {
                await this.loadAppearance(characters[i], actor, true);
            } finally {
                this.loadingPawns.delete(actor);
            }

            if (generation !== this.generation) return;

            this.prepareSelectPawn(actor, characters[i]);
            render.addPawn(actor);
            actor.setRotationYaw(yaw);
            if (this.selected === i) this.moveToSpot(actor, SELECTED_SPOT);
        }));
    }

    protected prepareSelectPawn(actor: BaseActor, _character: Appearance_T) { actor.setWalking(true); }

    public select(index: number) {
        if (index === this.selected) return;

        const previous = this.pawns[this.selected];

        if (previous && previous.parent) this.moveToSpot(previous, this.selected);

        this.selected = index;

        const pawn = this.pawns[index];

        if (pawn && pawn.parent) this.moveToSpot(pawn, SELECTED_SPOT);
    }

    protected moveToSpot(pawn: BaseActor, index: number) {
        const [x, y, z, yaw] = this.spots[index];

        pawn.goTo(new Vector3(x, y, z), Math.min(pawn.getCollisionRadius(), 30)); // APawn::ReachedDestination 0x105e0946..0x105e0963, 0x105e0b38..0x105e0b64.
        this.pendingRestYaws.set(pawn, yaw); // SelectedCharacterNum 0x1042d666, execPollMoveTo 0x1053d633..0x1053d663.
    }

    public getPawn(index: number) { return this.pawns[index] || null; }
    public getSelectedPawn() { return this.getPawn(this.selected); }
    public getPawnIndex(actor: BaseActor) { return this.pawns.indexOf(actor); }

    public isLoadingRoster() { return this.pawns.some(pawn => this.loadingPawns.has(pawn)); }

    public getPawnLabels(characters: { name: string, karma: number, deleteSeconds: number, isDeletionMarked: boolean }[], width: number, height: number): LobbyPawnLabel_T[] {
        const camera = this.manGame.getComponent("render").camera;
        const labels: LobbyPawnLabel_T[] = [];

        for (let i = 0; i < this.pawns.length; i++) {
            const pawn = this.pawns[i];

            if (!pawn.parent) continue;

            tmpLabelPosition.copy(pawn.position);
            tmpLabelPosition.z += pawn.getCollisionHeight() * 1.5 + 7; // NWindow 0x1009c885: Location.Z (cylinder centre, CollisionHeight above the feet) + CollisionHeight * 0.5 + 7.
            if (pawn.charClassId === PawnMeshType_T.MFighter) tmpLabelPosition.z += 4; // January NWindow 0x1217ce8f..0x1217cebd.
            tmpLabelPosition.project(camera);

            if (tmpLabelPosition.z >= 1) continue;

            const { name, karma, deleteSeconds, isDeletionMarked } = characters[i];

            labels.push({ x: Math.round((tmpLabelPosition.x + 1) * 0.5 * width), y: Math.round((1 - tmpLabelPosition.y) * 0.5 * height), name, karma, deleteSeconds: isDeletionMarked ? 0 : deleteSeconds }); // C4 0x1009c954
        }

        return labels;
    }

    public showCreate() {
        this.setView("create");
        this.clearPawns();
        this.createSelection = null;
        this.createStage = 0;
        this.matinee.trigger("Char_Create_Warp");
        void this.manGame.getComponent("render").audioManager.playMusic(this.createMusic, true, true);
    }

    protected getPreviewIndex(race: Race_T, isMystic: boolean, sex: number) { return race * 4 + (isMystic ? 1 : 0) * 2 + sex; }

    public isLoadingPreview() {
        const selection = this.createSelection;

        if (!selection) return false;

        const { race, step, isMystic, sex } = selection;
        const first = this.getPreviewIndex(race as Race_T, step !== "race" && isMystic, Math.max(sex, 0));
        const count = step === "race" && race !== 4 ? 4 : sex < 0 ? 2 : 1;

        for (let i = first; i < first + count; i++)
            if (this.loadingPawns.has(this.previewPawns.get(i))) return true;

        return false;
    }

    protected async spawnPreview(race: Race_T, isMystic: boolean, sex: number, hairStyle: number, hairColor: number, face: number) {
        const render = this.manGame.getComponent("render");
        const index = this.getPreviewIndex(race, isMystic, sex);
        const [x, y, z, yaw] = this.spots[PREVIEW_ROW_OFFSET + index];
        const generation = this.generation;
        let actor = this.previewPawns.get(index);
        const isNew = !actor;

        if (isNew) {
            actor = new BaseActor(render);
            actor.position.set(x, y, z + SPAWN_TRACE_HEIGHT);
            this.previewPawns.set(index, actor);
        }

        const request = (this.previewLoads.get(actor) || 0) + 1;

        this.previewLoads.set(actor, request);
        this.loadingPawns.add(actor);

        try {
            await this.loadAppearance({ race, sex, classId: PREVIEW_CLASS_IDS[race][isMystic ? 1 : 0], hairStyle, hairColor, face, enchantLevel: 0, paperdoll: new Array(16).fill(0) }, actor);
        } finally {
            if (this.previewLoads.get(actor) === request) this.loadingPawns.delete(actor);
        }

        if (generation !== this.generation) return;
        if (this.previewLoads.get(actor) !== request || actor.parent) return;

        const height = actor.getCollisionHeight(), radius = actor.getCollisionRadius();
        // SpawnDefaultCharacter 0x1042e6fb..0x1042e7cf traces Z+60 to the row before placement.
        const hit = render.getPhysicsManager().singleLineCheck({
            location: new Vector3(x, y, z + SPAWN_TRACE_HEIGHT),
            delta: new Vector3(0, 0, -SPAWN_TRACE_HEIGHT),
            extent: new Vector3(radius, radius, height),
            sourceActor: actor,
            sourceIsPlayer: false,
            sourceProfile: actor.getCollisionProfile(),
            ignorePawns: true,
            traceWorld: true
        });

        actor.position.set(x, y, hit ? hit.location.z - height + 2.15 : z);
        render.addPawn(actor);
        actor.setRotationYaw(yaw);
        actor.getComponent<PawnRenderableComponent>("pawnRenderable").setActorViewType(EActorViewType_T.EAVT_InSight);
        this.updatePreviewVisibility();
    }

    protected updatePreviewVisibility() {
        const selection = this.createSelection;
        const selected = selection && selection.sex >= 0 && (selection.step === "sex" || selection.step === "appearance") ? this.getPreviewIndex(selection.race as Race_T, selection.isMystic, selection.sex) : -1;

        for (const [index, actor] of this.previewPawns) {
            if (!actor.parent) continue;

            const type = actor.getUnrealScriptProperty("L2ActorViewtype");
            if (selected >= 0 && index !== selected) actor.getComponent<PawnRenderableComponent>("pawnRenderable").setActorViewType(EActorViewType_T.EAVT_Hiding);
            else if (type === EActorViewType_T.EAVT_Hiding) actor.getComponent<PawnRenderableComponent>("pawnRenderable").setActorViewType(EActorViewType_T.EAVT_Showing);
        }
    }

    public async previewCreate(selection: PawnCreateSelection_T) { // NWindow 0x100cdee0: stage-specific scene tags and reverse flag.
        const race = RACE_EVENT_NAMES[selection.race];
        const previous = this.createSelection;

        for (const [index, actor] of this.previewPawns)
            if (actor.parent) actor.resetRotationYaw(this.spots[PREVIEW_ROW_OFFSET + index][3]);

        this.createSelection = selection;
        this.updatePreviewVisibility();

        if (selection.step === "race") {
            this.setView("race");
            this.triggerScene(race);
            this.createStage = 1;
            void this.manGame.getComponent("render").audioManager.playMusic(this.raceMusic[selection.race], true, true);

            for (const isMystic of selection.race === 4 ? [false] : [false, true])
                for (const sex of [0, 1]) void this.spawnPreview(selection.race, isMystic, sex, 0, 0, 0);

            return;
        }

        const klass = CLASS_EVENT_NAMES[selection.isMystic ? 1 : 0];

        if (selection.step === "class") {
            if (this.createStage >= 2 && selection.race === 4) return;

            const otherClass = CLASS_EVENT_NAMES[selection.isMystic ? 0 : 1];

            if (this.createStage === 3) this.triggerScene(`${race}_${klass}_${otherClass[0]}${SEX_EVENT_NAMES[previous.sex]}`, true);
            else if (this.createStage === 2) this.triggerScene(`${race}_${otherClass}_${klass}`);
            else this.triggerScene(`${race}_${klass}`);

            this.createStage = 2;
            return;
        }

        const sex = `${klass[0]}${SEX_EVENT_NAMES[selection.sex]}`;

        if (selection.step === "sex") {
            if (this.createStage === 3) this.triggerScene(`${race}_${klass[0]}${SEX_EVENT_NAMES[1 - selection.sex]}_${sex}`);
            else this.triggerScene(`${race}_${klass}_${sex}`);

            this.createStage = 3;
            return;
        }

        await this.spawnPreview(selection.race, selection.isMystic, selection.sex, selection.hairStyle, selection.hairColor, selection.face);
    }

    public rotateCreate(direction: number) { // DefaultCharacterTurn / Stop 0x1042d880 / 0x1042d8d0 use APawn's keyboard rotation.
        const selection = this.createSelection;

        if (!selection || selection.sex < 0) return;

        const actor = this.previewPawns.get(this.getPreviewIndex(selection.race as Race_T, selection.isMystic, selection.sex));

        if (!actor || !actor.parent) return;

        if (direction) actor.startRotating(Math.trunc(direction), 0);
        else actor.stopRotating();
    }

    public zoomCreate(isIn: boolean) {
        const selection = this.createSelection;

        if (!selection || selection.sex < 0) return;

        const race = RACE_EVENT_NAMES[selection.race], klass = CLASS_EVENT_NAMES[selection.isMystic ? 1 : 0];

        this.triggerScene(`${race}_${klass[0]}${SEX_EVENT_NAMES[selection.sex]}_CHEST`, !isIn);
    }

    public triggerScene(tag: string, isReverse = false) { if (this.matinee.hasScene(tag)) this.matinee.trigger(tag, isReverse); }

    protected clearPawns() {
        const render = this.manGame.getComponent("render");

        this.generation++;
        this.pendingRestYaws.clear();

        for (const pawn of [...this.pawns, ...this.previewPawns.values()]) {
            if (pawn.parent) render.removePawn(pawn);
            else pawn.release();
        }

        this.pawns = [];
        this.previewPawns.clear();
        this.selected = -1;
    }

    public tick(deltaTime: number) {
        if (this.matinee && this.matinee.tick(deltaTime / 1000)) this.manGame.getComponent("render").needsUpdate = true;

        for (const [pawn, yaw] of this.pendingRestYaws) {
            if (pawn.isLocomoting()) continue;

            this.pendingRestYaws.delete(pawn);
            if (pawn.parent) pawn.resetRotationYaw(yaw);
        }
    }
}

export default L2LobbyBase;
