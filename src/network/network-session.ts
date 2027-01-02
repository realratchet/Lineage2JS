import { characterCreationRaces } from "../build-settings";
import type NetworkManager from "./network-manager";
import { Vector3 } from "three";
import BaseActor from "../base-actor";
import SystemMessage_T from "../nwindow/system-message";
import LoginClient, { type SessionKey_T } from "@chronicle/network/login-client";
import GameClient, { type CharacterCreate_T } from "@chronicle/network/game-client";
import L2Lobby from "@chronicle/network/l2-lobby";
import L2ReplayFile from "@chronicle/network/l2-replay-file";
import { isReplayCameraInput } from "./l2-replay-input";
import { saveReplayFile } from "./replay-files";
import * as GamePackets from "@chronicle/network/game-packets";
import PacketReader from "@chronicle/network/packet-reader";
import PacketWriter from "./packet-writer";
import type PawnMovementComponent from "../physics/components/pawn-movement-component";
import type { PawnCreateSelection_T } from "../nwindow/nc-pawn-create-wnd";
import { setVector } from "./network-location";
import { setLoadingProgress, showLoadingError, loadingTexts } from "../loading-progress";
import { minChronicle } from "../chronicle-range";

export enum GMTransferPhase_T { Idle, Queued, Restart, Reconnect, Login, SelectServer, SelectCharacter, Complete }

type GMServerTransfer_T = { phase: GMTransferPhase_T, lastPhase: GMTransferPhase_T, serverId: number, position: GamePackets.Location_T, selectedSlot: number, error: string };

const GAME_TIME_SCALE = 1 / 6; // GameTimeController: one in-game day lasts four real hours.

type TimeCheck_T = { interval: number, count: number };

export class NetworkSession {
    public login: LoginClient = null;
    public lobby: L2Lobby = null;
    protected loginUrl: string = null;
    protected connectingGame: LoginClient = null;
    public gameServerUrl: string = null;
    public game: GameClient = null;
    public account: string = null;
    protected loginAccount: string = null;
    protected loginPassword: string = null;
    public gmTransfer: GMServerTransfer_T = null;
    public sessionKey: SessionKey_T = null;
    public characters: GamePackets.CharSelectEntry_T[] = [];
    public templates: GamePackets.CharTemplate_T[] = [];
    public selectedSlot = -1;
    public replayLoading = false;
    public replayStopAt = -1;
    public timeCheck: TimeCheck_T = null;
    protected ageLimit = 0;

    public constructor(protected readonly network: NetworkManager) {}

    public async showLogin(url: string) {
        this.loginUrl = url;

        const login = this.login, game = this.game;
        const asset = this.network.getParent().getComponent("asset"), render = this.network.getParent().getComponent("render");

        asset.setStreaming(render, false);
        setLoadingProgress(0.1, loadingTexts.loginInterface(), true);

        const firstLogin = !this.lobby;
        if (firstLogin) {
            if (!this.network.ui) {
                this.network.ui = this.network.getParent().getComponent("gui");
                this.network.ui.create();
                await this.network.ui.setStrings(await asset.getGameStrings());
            }
            this.lobby = new L2Lobby(this.network.getParent(), (appearance, actor, deferSoundsAndEffects) => this.network.actors.loadAppearance(appearance, actor, deferSoundsAndEffects));

            void this.network.actors.loadNpcNames();
            void this.network.community.loadRadar();

            const tasks = {
                "interface textures": this.network.ui.createScreens(),
                "login scene": this.lobby.enter(this.network.ui.getStrings().logonSpots)
            };
            const pending = new Set(Object.keys(tasks));
            const total = pending.size;
            setLoadingProgress(0.2, loadingTexts.loginScreens(0, total, [...pending]), true);
            await Promise.all(Object.entries(tasks).map(async ([stage, task]) => {
                await task;
                pending.delete(stage);
                const done = total - pending.size;
                setLoadingProgress(0.2 + done * 0.3, loadingTexts.loginScreens(done, total, [...pending]), true);
            }));
        } else await this.lobby.enter(this.network.ui.getStrings().logonSpots);

        if (this.login !== login || this.game !== game) return;
        this.lobby.showLogin();
        setLoadingProgress(0.9, loadingTexts.loginLighting(), true);
        while (!render.isSectorWarm(render.getLevel())) {
            await new Promise(resolve => setTimeout(resolve, 50));
            if (this.login !== login || this.game !== game) return;
        }
        this.network.ui.showLogin();
        if (firstLogin) void asset.precacheCharacters();
    }

    public async connectLogin(account: string, password: string) {
        if (this.game?.isPlayingReplay()) throw new Error(`Cannot log in during replay playback.`);
        this.gmTransfer = null;
        if (this.login) this.login.close();

        this.loginAccount = account;
        this.loginPassword = password;
        const login = this.login = new LoginClient();
        this.account = account.toLowerCase();
        this.network.ui.setLoginBusy(true);

        try {
            const servers = await login.login(this.loginUrl, account, password);

            if (this.login !== login) return;
            this.network.ui.showServers(servers, login.lastServerId);
            this.startServerPings(login);
        } catch (e) {
            if (this.login !== login) return;
            this.network.ui.showLogin();
            this.network.ui.showMessage(this.getLoginErrorMessage(e));
        }
    }

    @minChronicle("C1")
    protected startServerPings(login: LoginClient) {
        void login.pingServers((serverId, ping) => this.network.ui.setServerPing(serverId, ping));
    }

    public cancelLogin() {
        this.gmTransfer = null;
        this.timeCheck = null;
        const login = this.login, game = this.game;

        this.login = null;
        this.game = null;
        if (login) login.close();
        if (game) game.close();
        this.network.ui.showLogin();
    }

    public isContentLimited(): boolean { return this.ageLimit !== 18; } // NWindow 0x10100c5d, Engine C4 0x1059820a

    public async connectGame(serverId: number) {
        const login = this.login, transfer = this.gmTransfer;

        if (this.connectingGame === login || this.game?.isConnected()) return;
        const server = login.servers.find(entry => entry.id === serverId);

        this.connectingGame = login;
        try {
            const key = await login.selectServer(server.id);

            if (this.login !== login || this.gmTransfer !== transfer) return;
            this.sessionKey = key;
            this.ageLimit = server.ageLimit;
            this.network.ui.setCrestServer(server.id);
            const game = this.game = new GameClient();

            game.onTargetRequest = () => this.network.combat.onManualTargetRequest();
            game.clipMove = (target, origin) => this.network.plugins.clipMove(target, origin);
            game.onPacket = (opcode, packet) => { if (this.game === game) this.network.onPacket(opcode, packet); };
            game.onClose = () => { if (this.game === game) void this.onServerClose(); };

            this.gameServerUrl = login.getGameServerUrl(server);
            await game.connect(this.gameServerUrl, login.takeSelectedServerSocket());
        } catch (e) {
            if (this.login !== login || this.gmTransfer !== transfer) return;
            if (transfer) transfer.error = (e as Error).message;
            this.network.ui.showLogin();
            this.network.ui.showMessage(this.getLoginErrorMessage(e));
        } finally { if (this.connectingGame === login) this.connectingGame = null; }
    }

    protected getLoginErrorMessage(e: any): string {
        if (!e.systemMessageIds) return e.message;

        return e.systemMessageIds.map((id: number) => this.network.ui.getSystemMessage(id)).join(" ");
    }

    public relogin() {
        this.game.close();
        this.game = null;
        this.lobby.showLogin();
        this.network.ui.showLogin();
    }

    public pickLobbyPawn(actor: BaseActor) {
        if (!this.lobby || !this.network.ui.isLobbyVisible()) return;

        const index = this.lobby.getPawnIndex(actor);

        if (index < 0) return;
        if (actor === this.lobby.getSelectedPawn()) this.network.combat.playSocialAction(actor, 3);
        this.network.ui.pickCharacter(index);
    }

    public previewCharacter(index: number) {
        if (this.gmTransfer) this.gmTransfer.selectedSlot = index;
        this.lobby.select(index);
        this.network.ui.setSelectedCharacter(index);
    }

    public cancelCreate() {
        this.network.ui.showCharacters(this.characters);
        void this.lobby.showSelect(this.characters);
    }

    public previewCreate(selection: PawnCreateSelection_T) { void this.lobby.previewCreate(selection); }

    public rotateCreatePreview(direction: number) { this.lobby.rotateCreate(direction); }

    public zoomCreatePreview(isIn: boolean) { this.lobby.zoomCreate(isIn); }

    public selectCharacter(slot: number) {
        const character = this.characters[slot];

        if (slot < 0 || slot >= 7 || !character || character.deleteSeconds > 0 || character.isDeletionMarked) return;
        if (character.name && !this.network.ui.getScreenCanvas().hasCharacterNameGlyphs(character.name)) { this.network.ui.showMessage(this.network.ui.getSystemMessage(SystemMessage_T.IncorrectCharacterName)); return; }

        this.selectedSlot = slot;
        this.network.ui.showLoading();
        this.game.characterSelected(slot, this.gmTransfer ? this.gmTransfer.position : null);
    }

    public startGMServerTransfer(serverId: number) {
        if (!this.network.actors.inWorld) return;
        if (this.loginAccount === null || this.loginPassword === null) throw new Error(`GM server transfer has no saved authentication.`);
        const position = this.network.getParent().getComponent("render").player.position;

        this.gmTransfer = { phase: GMTransferPhase_T.Queued, lastPhase: GMTransferPhase_T.Idle, serverId, position: { x: Math.fround(position.x), y: Math.fround(position.y), z: Math.fround(position.z) }, selectedSlot: -1, error: null };
    }

    public tickGMServerTransfer() {
        const transfer = this.gmTransfer;

        if (!transfer || transfer.error || transfer.phase === transfer.lastPhase) return;
        transfer.lastPhase = transfer.phase;
        switch (transfer.phase) {
            case GMTransferPhase_T.Queued: transfer.phase = GMTransferPhase_T.Restart; break;
            case GMTransferPhase_T.Restart: this.game.requestRestart(); break;
            case GMTransferPhase_T.Reconnect: void this.reconnectGMServer(transfer); break;
            case GMTransferPhase_T.Login: break;
            case GMTransferPhase_T.SelectServer:
                if (transfer.serverId > 0 && this.login.servers.some(server => server.id === transfer.serverId)) void this.connectGame(transfer.serverId);
                break;
            case GMTransferPhase_T.SelectCharacter:
                this.selectCharacter(transfer.selectedSlot);
                transfer.phase = GMTransferPhase_T.Complete;
                this.gmTransfer = null;
                break;
            case GMTransferPhase_T.Complete: this.gmTransfer = null; break;
            default: throw new Error(`Invalid GM transfer phase ${transfer.phase}.`);
        }
    }

    protected async reconnectGMServer(transfer: GMServerTransfer_T) {
        this.game.logout();
        this.game.onClose = null;
        this.game.close();
        this.game = null;
        this.login.close();
        const login = this.login = new LoginClient();

        login.onLoginOk = async () => {
            if (this.gmTransfer !== transfer || transfer.phase !== GMTransferPhase_T.Reconnect) return;
            transfer.phase = GMTransferPhase_T.Login;
            await this.network.waitNextTick();
        };
        try {
            await login.login(this.loginUrl, this.loginAccount, this.loginPassword);
            if (this.gmTransfer === transfer && transfer.phase === GMTransferPhase_T.Login) transfer.phase = GMTransferPhase_T.SelectServer;
        } catch (e) {
            if (this.gmTransfer !== transfer) return;
            transfer.error = (e as Error).message;
            this.network.ui.showLogin();
            this.network.ui.showMessage(transfer.error);
        }
    }

    public requestNewCharacter() { this.game.newCharacter(); }

    public createCharacter(info: CharacterCreate_T) {
        if (!characterCreationRaces.includes(info.race)) throw new Error(`Character creation is disabled for race ${info.race}.`);

        this.game.characterCreate(info);
    }

    public deleteCharacter(slot: number) { this.game.characterDelete(slot); }

    public restoreCharacter(slot: number) { this.game.characterRestore(slot); }

    public onServerClose() { return this.onDisconnected(this.network.ui.getSystemMessage(SystemMessage_T.ServerDisconnected)); } // C4 0x10076ae0

    public async onDisconnected(reason: string) {
        const login = this.login;

        if (this.gmTransfer) this.gmTransfer.error = reason;
        this.network.leaveWorld();
        this.game = null;
        this.network.ui.showMessage(reason);
        try {
            await this.showLogin(this.loginUrl);
            if (this.login === login && !this.game) this.network.ui.showMessage(reason);
        } catch (error) {
            this.reportLoginRecoveryFailure("Unable to return to login", reason, error, login, null);
        }
    }

    public onCharDeleteOk(packet: PacketReader) {
        if (packet.getRemaining()) throw new Error("Invalid CharDeleteOk payload.");
    }

    public onCharSelected(packet: PacketReader) {
        const selected = GamePackets.readCharSelected(packet);
        const entry = this.characters[this.selectedSlot];
        const render = this.network.getParent().getComponent("render");
        const environment = render.getEnvironment();

        environment.setTimeOfDay(selected.gameTime / 60);
        environment.setTimeScale(GAME_TIME_SCALE);

        this.lobby.leave();
        render.player.teleportTo(setVector(new Vector3(), selected), true);
        this.network.getParent().getComponent("input").resetFollowCamera();

        void this.enterSelectedWorld(entry);
    }

    protected async enterSelectedWorld(entry: GamePackets.Appearance_T): Promise<void> {
        const game = this.game, actors = this.network.actors, generation = actors.teleportGeneration;

        try {
            await actors.enterWorld(entry);
        } catch (error) {
            if (this.game !== game || actors.teleportGeneration !== generation) return;

            await this.reportWorldEntryFailure("Unable to enter the world", error, async reason => {
                game.onClose = null;
                game.close();
                await this.onDisconnected(reason);
            });
        }
    }

    protected async reportWorldEntryFailure(title: string, error: unknown, recover: (reason: string) => Promise<void>): Promise<string> {
        const detail = (error instanceof Error ? error.message : String(error ?? "")).trim();
        const reason = `${title}. ${detail || "No error details were provided."}`;
        const login = this.login, game = this.game;

        console.error(`[network] ${title}:`, error);
        try {
            await recover(reason);
            return reason;
        } catch (recoveryError) {
            return this.reportLoginRecoveryFailure(title, reason, recoveryError, login, game);
        }
    }

    protected reportLoginRecoveryFailure(title: string, reason: string, error: unknown, login: LoginClient, game: GameClient) {
        console.error("[network] Could not restore the login screen:", error);
        const detail = (error instanceof Error ? error.message : String(error ?? "")).trim();
        const message = `${reason}\nCould not restore the login screen.${detail ? ` ${detail}` : ""} Reload the page to retry.`;

        if (this.login === login && (!this.game || this.game === game)) {
            this.game = null;
            this.network.ui.showLogin();
            this.network.ui.setLoginBusy(true);
            setLoadingProgress(0, { stage: title }, true, false);
            showLoadingError(message);
        }
        return message;
    }

    public requestRestart() { if (this.game?.isPlayingReplay()) void this.stopReplayPlayback(); else if (this.network.actors.inWorld) this.game.requestRestart(); }

    public logout() { if (this.game?.isPlayingReplay()) void this.stopReplayPlayback(); else if (this.network.actors.inWorld) this.game.logout(); }

    public async playReplay(bytes: Uint8Array, lockCamera = true, useChatData = false): Promise<void> {
        if (this.network.actors.inWorld || this.game || this.network.ui.getScreen() !== "login" && this.network.ui.getScreen() !== "replay") throw new Error(`Replay playback requires the login screen.`);
        const file = new L2ReplayFile(bytes), scene = file.getScene(), first = file.arrPackets[0];
        const properties = this.network.getParent().getComponent("asset").playerController.scriptProperties;

        file.setScene(scene);
        const presetCount = properties.get("FixedDefaultViewNum") as number;

        if (scene.fixedCamera < 0 || scene.fixedCamera >= Math.max(1, presetCount)) throw new Error(`Invalid replay camera preset '${scene.fixedCamera}'.`);
        if (!first || first.opcode !== GamePackets.GameServerPacket_T.UserInfo) throw new Error(`Replay requires an initial UserInfo snapshot.`);
        if (lockCamera) {
            for (const { key, action } of file.arrCameraInstructions) {
                if (!isReplayCameraInput(key, action, true)) throw new Error(`Replay camera key/action '${key}/${action}' is not implemented.`);
            }
        }
        const info = GamePackets.readUserInfo(new PacketReader(first.payload)),
            render = this.network.getParent().getComponent("render"),
            input = this.network.getParent().getComponent("input");
        const game = new GameClient();

        game.onPacket = (opcode, packet) => { if (this.game === game) this.network.onPacket(opcode, packet); };
        game.onReplayCamera = instruction => input.applyReplayCamera(instruction);
        game.startReplayPlayback(file, lockCamera, useChatData);
        this.game = game;
        this.replayLoading = true;

        try {
            this.gmTransfer = null;
            const login = this.login;

            this.login = null;
            if (login) login.close();
            this.network.ui.showLoading();
            this.lobby.leave();
            render.player.teleportTo(setVector(new Vector3(), info), true);
            input.resetFollowCamera();
            await this.network.actors.enterWorld(info);
            if (this.game !== game) return;

            if (scene.observerMode) this.network.movement.startReplayObservation(info); // SetCameraPosition 0x10489775: GL2 observer flag and controller observer bit
            render.getEnvironment().setTimeOfDay(scene.hour + scene.minute / 60 + scene.second / 3600);
            render.getEnvironment().setTimeScale(GAME_TIME_SCALE);
            game.prepareReplayPlayback();
            await this.network.actors.worldLoad;
            if (this.game !== game) return;

            const yaw = Math.trunc(scene.actorYaw);

            render.player.setUnrealScriptProperty("Rotation", [0, yaw, 0]);
            render.player.setUnrealScriptProperty("DesiredRotation", [0, yaw, 0]);
            render.player.setRotationYaw(yaw);
            input.startReplayCamera(scene);
            this.network.movement.cameraMode = scene.cameraMode;
            game.tickReplayPlayback(0);
            const vehicle = this.network.movement.vehicles.get(this.network.movement.getVehicleId());

            if (vehicle) await vehicle.actorReady;
            if (this.game !== game) return;

            this.replayLoading = false;
            this.network.ui.showWorld();
        } catch (error) {
            if (this.game !== game) throw error;
            const reason = await this.reportWorldEntryFailure("Unable to enter the replay world", error, () => this.stopReplayPlayback());
            throw new Error(reason, { cause: error });
        }
    }

    public requestReplayStop(): void {
        if (!this.game?.isPlayingReplay() || this.replayStopAt >= 0) return;
        if (this.replayLoading) { void this.stopReplayPlayback(); return; }

        const parent = this.network.getParent();

        this.replayStopAt = parent.getCurrentTime() + 1000;
        parent.getComponent("render").screenFadeOut(1000, [0, 0, 0, 255]);
    }

    public async stopReplayPlayback(): Promise<void> {
        const game = this.game;

        if (!game || !game.isPlayingReplay()) return;
        this.network.leaveWorld();
        game.close();
        this.game = null;
        this.replayLoading = false;
        if (this.replayStopAt >= 0) this.network.getParent().getComponent("render").resetScreenFade();
        this.replayStopAt = -1;
        this.network.getParent().getComponent("input").endReplayCamera();
        await this.showLogin(this.loginUrl);
    }

    public startReplayRecording(): void {
        if (!this.network.actors.inWorld || this.game.isRecording()) return;
        const render = this.network.getParent().getComponent("render"), properties = this.network.getParent().getComponent("asset").playerController.scriptProperties;
        const file = new L2ReplayFile(), direction = render.camera.getWorldDirection(new Vector3());
        const time = (render.getEnvironment().getTimeSeconds() % (24 * 60 * 60) + (24 * 60 * 60)) % (24 * 60 * 60);
        const zoom = properties.get("CurZoomingDist") as number;
        const fixedCamera = properties.get("CurFixedDefaultCameraNo") as number;

        file.setScene({
            position: render.camera.position.toArray(),
            yaw: Math.trunc(Math.atan2(direction.y, direction.x) * 32768 / Math.PI),
            pitch: Math.trunc(Math.atan2(direction.z, Math.hypot(direction.x, direction.y)) * 32768 / Math.PI),
            zoom,
            desiredZoom: properties.get("DesiredZoomingDist") as number,
            hour: Math.floor(time / 3600),
            minute: Math.floor(time / 60) % 60,
            second: time % 60,
            duration: 0,
            cameraMode: properties.get("bCameraWalking") ? 1 : 0,
            firstPerson: fixedCamera === 1 ? 1 : 0,
            observerMode: this.network.movement.observation ? 1 : 0,
            actorYaw: render.player.getRotationYaw(),
            fixedCamera
        });
        file.arrUserIds = [...this.network.actors.objects.keys()];
        const player = render.player, object = this.network.actors.objects.get(this.network.actors.userId);
        const vehicle = this.network.movement.vehicles.get(this.network.movement.getVehicleId());
        const arrPackets: Uint8Array[] = [], opcodes = GamePackets.GameServerPacket_T;
        let local: Vector3 = null;

        if (object && vehicle && vehicle.actor) {
            const { x, y, z } = vehicle.actor.position;
            local = player.getBaseActor() === vehicle.actor
                ? vehicle.actor.getLocalLocation(new Vector3().fromArray(player.getUnrealScriptProperty("Location") as number[]), new Vector3())
                : vehicle.riders.get(object.objectId);

            arrPackets.push(new PacketWriter().c(opcodes.VehicleInfo).d(vehicle.objectId).d(x).d(y).d(z).d(vehicle.heading).toBytes());
            if (vehicle.destination) {
                const { x, y, z } = vehicle.destination;

                arrPackets.push(new PacketWriter().c(opcodes.VehicleDeparture).d(vehicle.objectId).d(vehicle.moveSpeed).d(vehicle.rotationSpeed).d(x).d(y).d(z).toBytes());
            }
            arrPackets.push(new PacketWriter().c(opcodes.GetOnVehicle).d(object.objectId).d(vehicle.objectId).d(local.x).d(local.y).d(local.z).toBytes());
        }
        if (object && object.waitType === GamePackets.WaitType_T.WT_SITTING) {
            const { x, y, z } = player.position;

            arrPackets.push(new PacketWriter().c(opcodes.ChangeWaitType).d(object.objectId).d(object.waitType).d(x).d(y).d(z).toBytes());
        } else if (object && object.waitType === GamePackets.WaitType_T.WT_STANDING) {
            const move = player.getComponent<PawnMovementComponent>("pawnMovement").getMoveDestination();

            if (move && (local ? move.vehicleId === vehicle.objectId : !move.vehicleId)) {
                const { objectId } = object, destination = move.position;
                const environment = player.getUnrealScriptProperty("Environment") as number;

                arrPackets.push(new PacketWriter().c(opcodes.ChangeMoveType).d(objectId).d(this.network.movement.isRunning ? 1 : 0).d(environment).toBytes());
                if (local) {
                    arrPackets.push(new PacketWriter().c(opcodes.MoveToLocationInVehicle).d(objectId).d(move.vehicleId).d(destination.x).d(destination.y).d(destination.z).d(local.x).d(local.y).d(local.z).toBytes());
                } else {
                    const { x, y, z } = player.position, targetId = this.network.getActorObjectId(move.actor);

                    arrPackets.push(new PacketWriter().c(opcodes.ValidateLocation).d(objectId).d(x).d(y).d(z).d(player.getRotationYaw()).toBytes());
                    if (targetId)
                        arrPackets.push(new PacketWriter().c(opcodes.MoveToPawn).d(objectId).d(targetId).d(move.offset).d(x).d(y).d(z).d(destination.x).d(destination.y).d(destination.z).toBytes());
                    else
                        arrPackets.push(new PacketWriter().c(opcodes.CharMoveToLocation).d(objectId).d(destination.x).d(destination.y).d(destination.z).d(x).d(y).d(z).toBytes());
                }
            }
        }
        this.game.startRecording(file, arrPackets);
        this.network.ui.setReplayRecording(true);
        this.network.community.showSystemMessage(SystemMessage_T.ReplayRecordingStarted);
    }

    public async stopReplayRecording(): Promise<void> {
        if (!this.game || !this.game.isRecording()) return;
        const file = this.game.stopRecording();

        this.network.ui.setReplayRecording(false);
        try {
            const name = await saveReplayFile(file.toBytes());

            this.network.community.showSystemMessage(SystemMessage_T.ReplayFileStored, this.network.ui.getSystemMessage(SystemMessage_T.ReplayFileStored).replace("$s1", name.replace(/\.l2r$/i, ""))); // OnSaveStop 0x1048f2a0 passes the bare name.
        } catch (error) {
            console.error("[network] Could not save the replay file:", error);
            this.network.community.showSystemMessage(SystemMessage_T.ReplayRecordingFailed);
        }
    }

    public getReplayRecordingTime() { return this.game ? this.game.getRecordingTime() : null; }

    public async showLobby() {
        const game = this.game, characters = this.characters, transfer = this.gmTransfer;
        const isTransferList = transfer && transfer.phase === GMTransferPhase_T.SelectServer;

        this.network.ui.hideCharacters();
        await this.lobby.enter(this.network.ui.getStrings().logonSpots);
        if (this.game !== game || this.characters !== characters) return;

        this.network.ui.showCharacters(characters);
        let lastUsed = -1;

        characters.slice(0, 7).forEach((character, index) => { // C4 0x1009c54e skips a waiting character on initial selection.
            if (character.isLastUsed && (character.deleteSeconds <= 0 || character.isDeletionMarked)) lastUsed = index;
        });
        if (isTransferList) transfer.selectedSlot = lastUsed;

        const isMarked = lastUsed >= 0 && characters[lastUsed].isDeletionMarked;
        const loading = this.lobby.showSelect(characters, isMarked ? -1 : lastUsed);
        if (isMarked) this.network.ui.setSelectedCharacter(lastUsed);
        else if (lastUsed >= 0) this.previewCharacter(lastUsed);
        if (isTransferList && this.gmTransfer === transfer && transfer.phase === GMTransferPhase_T.SelectServer) transfer.phase = GMTransferPhase_T.SelectCharacter;
        await loading;
    }
}

export default NetworkSession;
