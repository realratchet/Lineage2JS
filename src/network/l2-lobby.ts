import { Object3D, Vector3 } from "three";
import BaseActor from "@chronicle/base-actor";
import { EActorViewType_T } from "@l2js/engine/contracts/actor";
import { PawnMeshType_T } from "@l2js/engine/contracts/pawn";
import type PawnRenderableComponent from "../rendering/components/pawn-renderable-component";
import MatineePlayer from "../rendering/camera/matinee-player";
import type GameManager from "../game/game-manager";
import type { SectorObject, ZoneObject } from "../objects/zone-object";
import type { Appearance_T, Race_T } from "./game-packets";
import type { PawnCreateSelection_T } from "../nwindow/nc-pawn-create-wnd";
import type { LobbyPawnLabel_T } from "../nwindow/nc-lobby-wnd";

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
const LOGIN_SCREEN_MUSIC = "assets/music/INTRO.ogg"; // game tries to play s28_f.ogg but it's missing in retail, but it generally should be "Call of Destinty" which is INTRO.ogg
const CHARACTER_SELECT_MUSIC = "assets/music/nt_oren.ogg";

const tmpLabelPosition = new Vector3();

export class L2Lobby {
    protected readonly manGame: GameManager;
    protected readonly loadAppearance: AppearanceLoader_T;
    protected sector: SectorObject = null;
    protected matinee: MatineePlayer = null;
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
    protected backdropPlanes: [Object3D, Vector3][] = [];
    protected isBackdropExpanded = false;
    protected readonly onResize: () => void;

    public constructor(game: GameManager, loadAppearance: AppearanceLoader_T) {
        this.manGame = game;
        this.loadAppearance = loadAppearance;
        this.onResize = this.resizeBackdrop.bind(this);
    }

    public isActive() { return !!this.sector; }

    public async enter(spots: [number, number, number, number][]) {
        this.spots = spots;

        if (this.sector) return;
        if (this.enterPromise) return this.enterPromise;

        this.enterPromise = this.load(spots);

        try {
            await this.enterPromise;
        } finally {
            this.enterPromise = null;
        }
    }

    protected async load(spots: [number, number, number, number][]) {

        const asset = this.manGame.getComponent("asset"), render = this.manGame.getComponent("render");
        const [x, y] = render.getSectorId(new Vector3(spots[0][0], spots[0][1], spots[0][2]));

        asset.setStreaming(render, false);
        render.getEnvironment().setEntryMap(true);
        render.getEnvironment().setTimeToLobbyTime();
        this.manGame.getComponent("input").setCameraLocked(true);
        render.player.visible = false;

        const [sector, scenes] = await Promise.all([asset.setAlwaysLoaded(render, LOBBY_LEVEL, [x, y]), asset.decodeMatineeScenes(LOBBY_LEVEL)]);

        render.setLevel(sector);
        while (!render.isSectorWarm(sector)) await new Promise(resolve => setTimeout(resolve, 50));
        this.sector = sector;
        const skyZone = (sector.zones.children as ZoneObject[]).find(zone => zone.isSkyZoneInfo);

        if (!skyZone) throw new Error(`Lobby SkyZoneInfo is missing`);

        render.skyRenderer.setSkyZone(skyZone);
        render.setHorizontalFov(50);
        this.backdropPlanes = ["StaticMeshActor1", "StaticMeshActor43", "StaticMeshActor90"].map(name => { // widescreen fix
            const object = skyZone.getObjectByName(name);

            if (!object) throw new Error(`Lobby backdrop '${name}' is missing`);

            return [object, object.scale.clone()];
        });
        this.resizeBackdrop();
        window.addEventListener("resize", this.onResize);
        this.matinee = new MatineePlayer(render.camera, scenes);
    }

    protected resizeBackdrop() {
        const render = this.manGame.getComponent("render");
        const scale = this.isBackdropExpanded ? Math.max(1, render.camera.aspect / (4 / 3)) : 1;

        for (const [object, originalScale] of this.backdropPlanes) {
            object.scale.set(originalScale.x * scale, originalScale.y, originalScale.z * scale);
            object.updateMatrix();
            object.updateWorldMatrix(true, false);
        }

        render.needsUpdate = true;
    }

    public leave() {
        if (!this.sector) return;

        const asset = this.manGame.getComponent("asset"), render = this.manGame.getComponent("render");

        this.clearPawns();
        window.removeEventListener("resize", this.onResize);
        this.backdropPlanes = [];
        this.isBackdropExpanded = false;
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

    public showLogin() {
        this.clearPawns();
        this.manGame.getComponent("render").skyRenderer.setSkyZoneCloudsVisible(false);
        this.manGame.getComponent("render").setHorizontalFov(50, 4 / 3); // widescreen fix
        this.isBackdropExpanded = true;
        this.resizeBackdrop();
        this.matinee.trigger("LogOn_Warp"); // MoveCameraByState 0x1042e9e0: to-state 2 fires LogOn_Warp, 4 fires Char_Select_Warp.
        void this.manGame.getComponent("render").audioManager.playMusic(LOGIN_SCREEN_MUSIC, true, true); // SetState 0x1042e1d0: state 2 plays S28_F.
    }

    public async showSelect(characters: Appearance_T[], lastUsed = -1) {
        const render = this.manGame.getComponent("render");
        render.skyRenderer.setSkyZoneCloudsVisible(true);
        render.setHorizontalFov(50);
        this.isBackdropExpanded = false;
        this.resizeBackdrop();
        this.matinee.trigger("Char_Select_Warp");
        this.clearPawns();
        void render.audioManager.playMusic(CHARACTER_SELECT_MUSIC, true, true); // SetState 0x1042e1d0: state 4 plays table 0x109f1348[1] NT_Oren.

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

            actor.setWalking(true);
            render.addPawn(actor);
            actor.setRotationYaw(yaw);
            if (this.selected === i) this.moveToSelectedSpot(actor);
        }));
    }

    public select(index: number) {
        if (index === this.selected) return;

        const previous = this.pawns[this.selected];

        if (previous && previous.parent) {
            previous.goTo(new Vector3(this.spots[this.selected][0], this.spots[this.selected][1], this.spots[this.selected][2]));
            this.pendingRestYaws.set(previous, this.spots[this.selected][3]);
        }

        this.selected = index;

        const pawn = this.pawns[index];

        if (pawn && pawn.parent) this.moveToSelectedSpot(pawn);
    }

    protected moveToSelectedSpot(pawn: BaseActor) {
        pawn.goTo(new Vector3(this.spots[SELECTED_SPOT][0], this.spots[SELECTED_SPOT][1], this.spots[SELECTED_SPOT][2]));
        this.pendingRestYaws.delete(pawn);
    }

    public getPawn(index: number) { return this.pawns[index] || null; }
    public getSelectedPawn() { return this.getPawn(this.selected); }
    public getPawnIndex(actor: BaseActor) { return this.pawns.indexOf(actor); }

    public isLoadingRoster() { return this.pawns.some(pawn => this.loadingPawns.has(pawn)); }

    public getPawnLabels(characters: { name: string, karma: number, deleteSeconds: number }[], width: number, height: number): LobbyPawnLabel_T[] {
        const camera = this.manGame.getComponent("render").camera;
        const labels: LobbyPawnLabel_T[] = [];

        for (let i = 0; i < this.pawns.length; i++) {
            const pawn = this.pawns[i];

            if (!pawn.parent) continue;

            tmpLabelPosition.copy(pawn.position);
            tmpLabelPosition.z += pawn.getCollisionHeight() * 1.5 + 7; // NWindow 0x1009c885: Location.Z (cylinder centre, CollisionHeight above the feet) + CollisionHeight * 0.5 + 7.
            if (pawn.charClassId === PawnMeshType_T.MFighter) tmpLabelPosition.z += 4;
            tmpLabelPosition.project(camera);

            if (tmpLabelPosition.z >= 1) continue;

            labels.push({ x: Math.round((tmpLabelPosition.x + 1) * 0.5 * width), y: Math.round((1 - tmpLabelPosition.y) * 0.5 * height), name: characters[i].name, karma: characters[i].karma, deleteSeconds: characters[i].deleteSeconds });
        }

        return labels;
    }

    public showCreate() {
        this.manGame.getComponent("render").skyRenderer.setSkyZoneCloudsVisible(false);
        this.manGame.getComponent("render").setHorizontalFov(50, 4 / 3); // widescreen fix
        this.isBackdropExpanded = true;
        this.resizeBackdrop();
        this.clearPawns();
        this.createSelection = null;
        this.createStage = 0;
        this.matinee.trigger("Char_Create_Warp");
        void this.manGame.getComponent("render").audioManager.playMusic(LOGIN_SCREEN_MUSIC, true, true); // SetState 0x1042e1d0: 4 -> 3 plays S28_F.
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
            this.manGame.getComponent("render").skyRenderer.setSkyZoneCloudsVisible(true);
            this.isBackdropExpanded = false;
            this.resizeBackdrop();
            this.triggerScene(race);
            this.createStage = 1;
            void this.manGame.getComponent("render").audioManager.playMusic(`assets/music/${RACE_MUSIC[selection.race].toLowerCase()}.ogg`, true, true);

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

export default L2Lobby;
