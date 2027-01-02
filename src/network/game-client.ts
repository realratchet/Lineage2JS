import L2Socket from "./l2-socket";
import { EWebSocketCloseCode_T, GameSocket, GameSocketCloseEvent } from "@chronicle/network/game-socket";
import PacketReader from "@chronicle/network/packet-reader";
import PacketWriter from "./packet-writer";
import { checkPacketSize } from "./packet-frame";
import GameCrypt from "@chronicle/network/l2-crypt";
import L2ReplayFile, { type ReplayCameraInstruction_T, type ReplayPacket_T } from "@chronicle/network/l2-replay-file";
import L2ReplayRecorder, { isReplayPacket } from "@chronicle/network/l2-replay-recorder";
import * as GamePackets from "@chronicle/network/game-packets";
import type { SessionKey_T } from "./login-client";
import { CommandType_T, ActionType_T } from "@chronicle/network/command-parser";
import SystemMessage_T from "../nwindow/system-message";
import { EInputKey_T, EInputAction_T } from "@l2js/engine/contracts/input";

type GamePacketHandler_T = (opcode: GamePackets.GameServerPacket_T, packet: PacketReader) => void;
type PacketLogEntry_T = { at: number, direction: "inbound" | "outbound", opcode: number, extendedOpcode: number, bytes: number };
type ReplayPlayback_T = { file: L2ReplayFile, time: number, duration: number, packetIndex: number, cameraIndex: number, lockCamera: boolean, useChatData: boolean, prepared: boolean, ended: boolean, paused: boolean, speed: number };

const PACKET_LOG_SIZE = 256;

export type CharacterCreate_T = { name: string, race: number, sex: number, classId: number, INT: number, STR: number, CON: number, MEN: number, DEX: number, WIT: number, hairStyle: number, hairColor: number, face: number };

export class GameClient {
    protected readonly socket = new L2Socket(url => new GameSocket(url));
    protected crypt = new GameCrypt();
    protected replayRecorder: L2ReplayRecorder = null;
    protected replayPlayback: ReplayPlayback_T = null;
    protected isConnecting = false;
    protected readonly arrRecentPackets: PacketLogEntry_T[] = [];
    protected packetLogIndex = 0;

    public onPacket: GamePacketHandler_T = null;
    public onTargetRequest: () => void = null;
    public clipMove: (target: GamePackets.Location_T, origin: GamePackets.Location_T) => GamePackets.Location_T = null;
    public onClose: (code: number, reason: string) => void = null;
    public onReplayCamera: (instruction: ReplayCameraInstruction_T) => void = null;

    public constructor() {
        this.socket.onPacket = body => this.receive(body);
        this.socket.onClose = (code, reason, event) => {
            if (!event.wasClean || code === EWebSocketCloseCode_T.NoStatusReceived || code === EWebSocketCloseCode_T.AbnormalClosure || code === EWebSocketCloseCode_T.QueueFull) this.logDisconnect(event);
            if (this.onClose) this.onClose(code, reason);
        };
    }

    protected logPacket(direction: PacketLogEntry_T["direction"], body: Uint8Array, extended: boolean) {
        const extendedOpcode = extended && body.length >= 3 ? body[1] | (body[2] << 8) : null;

        this.arrRecentPackets[this.packetLogIndex] = { at: performance.timeOrigin + performance.now(), direction, opcode: body[0], extendedOpcode, bytes: body.length };
        this.packetLogIndex = (this.packetLogIndex + 1) % PACKET_LOG_SIZE;
    }

    protected logDisconnect(event: CloseEvent) {
        const { code, reason, wasClean } = event;
        const packets = this.arrRecentPackets.length === PACKET_LOG_SIZE
            ? this.arrRecentPackets.slice(this.packetLogIndex).concat(this.arrRecentPackets.slice(0, this.packetLogIndex))
            : this.arrRecentPackets.slice();
        const report = {
            at: new Date().toISOString(), code, reason, wasClean,
            online: navigator.onLine, visibility: document.visibilityState,
            transport: event instanceof GameSocketCloseEvent ? event.details : { source: "main-thread-websocket" },
            packets
        };

        try { localStorage.setItem("l2js:last-game-disconnect", JSON.stringify(report)); } catch {}
        console.warn(`[game-socket] Disconnected (${code})`, report);
    }

    protected receive(body: Uint8Array) {
        if (this.replayPlayback) throw new Error(`Network packet received during replay playback.`);
        this.crypt.decrypt(body);

        const packet = new PacketReader(body);
        const opcode = packet.c();

        this.logPacket("inbound", body, opcode === GamePackets.GameServerPacket_T.Extended);

        if (opcode === GamePackets.GameServerPacket_T.KeyPacket && !this.crypt.isActive()) {
            if (packet.c() === 0) throw new Error(`Game server rejected protocol revision ${GamePackets.PROTOCOL_REVISION}.`);

            this.readKey(packet);
        }

        if (this.replayRecorder) this.replayRecorder.addPacket(body, performance.now() / 1000);
        this.onPacket(opcode, packet);
    }

    protected readKey(packet: PacketReader) { // Engine 0x103fe04f..0x103fe08f, the second number turns the cipher on
        const key = new DataView(new ArrayBuffer(8));
        const low = packet.d();

        key.setInt32(0, low, true);
        key.setInt32(4, (low | 0) >> 31 | 0x87546ca1, true);
        if (packet.d()) this.crypt.setKey(new Uint8Array(key.buffer));
    }

    protected send(writer: PacketWriter) {
        if (this.replayPlayback) return;
        const body = writer.toBytes();
        if (this.socket.isRetrying() && body[0] !== GamePackets.GameClientPacket_T.Logout && body[0] !== GamePackets.GameClientPacket_T.RequestRestart) return;

        checkPacketSize(body.length);
        this.logPacket("outbound", body, body[0] === GamePackets.GameClientPacket_T.Extended);
        this.crypt.encrypt(body);
        this.socket.send(body);
    }

    protected write(opcode: GamePackets.GameClientPacket_T): PacketWriter { return new PacketWriter().c(opcode); }

    public async connect(url: string, openSocket: WebSocket | GameSocket = null) {
        if (this.replayPlayback) throw new Error(`Cannot connect during replay playback.`);
        if (this.isConnecting) throw new Error(`Game connection is already pending.`);

        this.isConnecting = true;
        try {
            this.arrRecentPackets.length = this.packetLogIndex = 0;
            this.crypt = new GameCrypt();
            if (openSocket?.readyState === WebSocket.OPEN) this.socket.adopt(openSocket);
            else {
                if (openSocket) openSocket.close(1000);
                await this.socket.connect(url);
            }
            this.send(this.write(GamePackets.GameClientPacket_T.ProtocolVersion).d(GamePackets.PROTOCOL_REVISION));
        } finally { this.isConnecting = false; }
    }

    public isConnected() { return this.socket.isOpen(); }
    public close() {
        this.stopReplayPlayback();
        this.socket.close();
    }

    public startReplayPlayback(file: L2ReplayFile, lockCamera = true, useChatData = false): void {
        if (this.isConnecting || this.isConnected() || this.replayRecorder || this.replayPlayback) throw new Error(`Replay playback requires an idle game client.`);
        const copy = new L2ReplayFile(file.toBytes()), duration = copy.getScene().duration;

        if (!Number.isFinite(duration) || duration < 0) throw new Error(`Invalid replay duration '${duration}'.`);
        if (lockCamera && copy.arrCameraInstructions.length && !this.onReplayCamera) throw new Error(`Replay camera handler is missing.`);

        this.replayPlayback = { file: copy, time: 0, duration, packetIndex: 0, cameraIndex: 0, lockCamera, useChatData, prepared: false, ended: false, paused: false, speed: 1 };
    }

    public isReplayPaused() { return !!this.replayPlayback?.paused; }
    public useCameraInst() { return !!this.replayPlayback?.lockCamera; }
    public getReplayPlaySpeed() { return this.replayPlayback?.speed ?? 1; }
    public inputReplay(key: EInputKey_T, action: EInputAction_T): boolean {
        const playback = this.replayPlayback;

        if (!playback || key !== EInputKey_T.IK_Space && key !== EInputKey_T.IK_GreyPlus && key !== EInputKey_T.IK_GreyMinus || action !== EInputAction_T.IST_Press && action !== EInputAction_T.IST_Release) return false;
        if (action === EInputAction_T.IST_Release) {
            if (key === EInputKey_T.IK_Space) playback.paused = !playback.paused;
            else if (key === EInputKey_T.IK_GreyPlus && playback.speed <= 4) playback.speed *= 2;
            else if (key === EInputKey_T.IK_GreyMinus && playback.speed >= 0.25) playback.speed *= 0.5;
        }
        return true;
    }

    protected dispatchReplayPacket(packet: ReplayPacket_T): void {
        const body = new PacketWriter().c(packet.opcode);

        if (packet.opcode === 254) body.h(packet.extendedOpcode);
        const reader = new PacketReader(body.b(packet.payload).toBytes());

        this.onPacket(reader.c(), reader);
    }

    public prepareReplayPlayback(): boolean {
        const playback = this.replayPlayback;

        if (!playback || playback.prepared || playback.time !== 0 || playback.packetIndex || playback.cameraIndex || playback.ended) throw new Error(`Replay preparation requires a new playback session.`);
        const arrUserIds = playback.file.arrUserIds.slice(), arrPackets = playback.file.arrPackets;

        // FL2ReplayManager::Tick 0x75f9a5..0x75fb24 advances the index after erasing a listed snapshot.
        for (let i = 0; arrUserIds.length && i < arrPackets.length; i++) {
            const packet = arrPackets[i];
            let index = -1;

            if (packet.opcode === GamePackets.GameServerPacket_T.CharInfo || packet.opcode === GamePackets.GameServerPacket_T.UserInfo || packet.opcode === GamePackets.GameServerPacket_T.NpcInfo ||
                packet.opcode === GamePackets.GameServerPacket_T.ServerObjectInfo) {
                const reader = new PacketReader(packet.payload);

                if (packet.opcode === GamePackets.GameServerPacket_T.CharInfo || packet.opcode === GamePackets.GameServerPacket_T.UserInfo) reader.skip(16);
                index = arrUserIds.indexOf(reader.d());
            }
            if (index !== -1) {
                arrUserIds.splice(index, 1);
                this.dispatchReplayPacket(packet);
                if (this.replayPlayback !== playback) return false;
                arrPackets.splice(i, 1);
            }
        }
        playback.prepared = true;
        return true;
    }

    public tickReplayPlayback(deltaTime: number): boolean {
        const playback = this.replayPlayback;

        if (!playback) throw new Error(`Replay playback is not active.`);
        if (!Number.isFinite(Math.fround(deltaTime)) || deltaTime < 0) throw new Error(`Invalid replay time step '${deltaTime}'.`);
        if (playback.ended) return false;

        // FL2ReplayManager::Tick 0x75fc33: packets, then camera; finish strictly after duration.
        playback.time += Math.fround(deltaTime);
        if (playback.time > playback.duration) {
            playback.ended = true;
            return false;
        }

        const file = playback.file;

        while (playback.packetIndex < file.arrPackets.length && file.arrPackets[playback.packetIndex].time <= playback.time) {
            const packet = file.arrPackets[playback.packetIndex++];

            if (!isReplayPacket(packet.opcode, packet.extendedOpcode, playback.useChatData)) continue;
            this.dispatchReplayPacket(packet);
            if (this.replayPlayback !== playback) return false;
        }

        while (playback.lockCamera && playback.cameraIndex < file.arrCameraInstructions.length && file.arrCameraInstructions[playback.cameraIndex].time <= playback.time) {
            this.onReplayCamera(file.arrCameraInstructions[playback.cameraIndex++]);
            if (this.replayPlayback !== playback) return false;
        }
        return true;
    }

    public stopReplayPlayback(): void { this.replayPlayback = null; }
    public isPlayingReplay(): boolean { return this.replayPlayback !== null; }
    public useChatData(): boolean { return !!this.replayPlayback?.useChatData; }

    public startRecording(file: L2ReplayFile, arrInitialPackets: Uint8Array[] = []): void {
        if (this.replayRecorder) throw new Error(`Replay recording is already active.`);
        if (!this.isConnected()) throw new Error(`Replay recording requires a game connection.`);

        this.replayRecorder = new L2ReplayRecorder(file, arrInitialPackets);
        try { this.requestRecordInfo(); }
        catch (error) {
            this.replayRecorder = null;
            throw error;
        }
    }

    public stopRecording(): L2ReplayFile {
        if (!this.replayRecorder) throw new Error(`Replay recording is not active.`);
        const file = this.replayRecorder.finish(performance.now() / 1000);

        this.replayRecorder = null;
        return file;
    }

    public recordCameraInput(action: "press" | "release" | "axis" | "wheel", yaw: number, pitch: number): void {
        if (this.replayRecorder) this.replayRecorder.addCameraInput(action, yaw, pitch, performance.now() / 1000);
    }

    public recordCameraKey(key: number, action: number, amount = 0): void {
        if (this.replayRecorder) this.replayRecorder.addCameraKey(key, action, performance.now() / 1000, amount);
    }

    public isRecording() { return this.replayRecorder !== null; }
    public getRecordingTime() { return this.replayRecorder ? this.replayRecorder.getElapsed(performance.now() / 1000) : null; }

    public authLogin(account: string, key: SessionKey_T) { this.send(this.write(GamePackets.GameClientPacket_T.AuthLogin).S(account).d(key.playOk2).d(key.playOk1).d(key.loginOk1).d(key.loginOk2)); }
    public characterSelected(slot: number, position: GamePackets.Location_T = null) {
        this.send(this.write(GamePackets.GameClientPacket_T.CharacterSelected)
            .d(slot).h(position ? 1 : 0)
            .d(position ? Math.trunc(position.x) : 0)
            .d(position ? Math.trunc(position.y) : 0)
            .d(position ? Math.trunc(position.z) : 0));
    }
    public newCharacter() { this.send(this.write(GamePackets.GameClientPacket_T.NewCharacter)); }
    public netPing(id: number, fps: number, pawnRange: number) { this.send(this.write(GamePackets.GameClientPacket_T.NetPing).d(id).d(fps).d(pawnRange)); }
    public sendTimeCheckPacket(first: number, second: number) { this.send(this.write(GamePackets.GameClientPacket_T.SendTimeCheckPacket).d(first).d(second)); }
    public requestMagicSkillList(first: number, second: number) { this.send(new PacketWriter().d(GamePackets.GameClientPacket_T.RequestMagicSkillList).d(second).d(first)); } // UNetworkHandler::RequestMagicSkillList 0x6c8683: "ddd".
    public characterDelete(slot: number) { this.send(this.write(GamePackets.GameClientPacket_T.CharacterDelete).d(slot)); }
    public characterRestore(slot: number) { this.send(this.write(GamePackets.GameClientPacket_T.CharacterRestore).d(slot)); }
    public enterWorld() { this.send(this.write(GamePackets.GameClientPacket_T.EnterWorld)); }
    public requestSkillList() { this.send(this.write(GamePackets.GameClientPacket_T.RequestSkillList)); }
    public requestShortCutUse(slot: number, ctrl: boolean, shift: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.RequestShortCutUse).d(slot).d(ctrl ? 1 : 0).c(shift ? 1 : 0)); }
    public requestShortCutReg(type: number, slot: number, id: number, level: number = 1) { this.send(this.write(GamePackets.GameClientPacket_T.RequestShortCutReg).d(type).d(slot).d(id).d(level)); }
    public requestAutoSoulShot(itemId: number, isEnabled: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestAutoSoulShot)
        .d(itemId)
        .d(isEnabled ? 1 : 0)); }
    public requestSkillCoolTime() { this.send(this.write(GamePackets.GameClientPacket_T.RequestSkillCoolTime)); }
    public dlgAnswer(messageId: SystemMessage_T, isOk: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.DlgAnswer).d(messageId).d(isOk ? 1 : 0)); }
    public appearing() { this.send(this.write(GamePackets.GameClientPacket_T.Appearing)); }
    public logout() { this.send(this.write(GamePackets.GameClientPacket_T.Logout)); }
    public moveWithDelta(delta: GamePackets.Location_T) { this.send(this.write(GamePackets.GameClientPacket_T.MoveWithDelta).d(Math.trunc(delta.x)).d(Math.trunc(delta.y)).d(Math.trunc(delta.z))); }
    public requestTeleport(objectId: number, mode: 2 | 3, x: number, y: number, z?: number) {
        const writer = this.write(GamePackets.GameClientPacket_T.RequestTeleport).d(objectId).d(mode).d(x).d(y);
        if (mode === 3) {
            if (z === undefined) throw new Error("RequestTeleport mode 3 requires a Z coordinate.");
            writer.d(z);
        }
        this.send(writer);
    }
    public sendCharacterInfo(name: string) { this.send(this.write(GamePackets.GameClientPacket_T.SuperCmd).c(0).S(name)); }
    public sendSummonCmd(command: string) { this.send(this.write(GamePackets.GameClientPacket_T.SuperCmd).c(1).S(command)); }
    public sendServerStatus() { this.send(this.write(GamePackets.GameClientPacket_T.SuperCmd).c(2)); }
    public sendL2ParamSetting(id: number, value: number) { this.send(this.write(GamePackets.GameClientPacket_T.SuperCmd).c(3).d(id).d(value)); }
    public requestRestart() { this.send(this.write(GamePackets.GameClientPacket_T.RequestRestart)); }
    public requestRestartPoint(type: GamePackets.RestartPointType_T) { this.send(this.write(GamePackets.GameClientPacket_T.RequestRestartPoint).d(type)); }
    public requestTargetCanceld(notify = true, isForced = false) { if (notify) this.onTargetRequest?.(); this.send(this.write(GamePackets.GameClientPacket_T.RequestTargetCanceld).h(isForced ? 1 : 0)); } // Esc 0, target window 1 (C4 0x1010d6f0)
    public changeMoveType(isRunning: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.ChangeMoveType2).d(isRunning ? 1 : 0)); }
    public changeWaitType(isStanding: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.ChangeWaitType2).d(isStanding ? 1 : 0)); }
    public requestSocialAction(actionId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestSocialAction).d(actionId)); }
    public requestActionUse(actionId: ActionType_T, ctrl: boolean, shift: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.RequestActionUse).d(actionId).d(ctrl ? 1 : 0).c(shift ? 1 : 0)); }
    public requestMagicSkillUse(skillId: number, ctrl: boolean, shift: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.RequestMagicSkillUse).d(skillId).d(ctrl ? 1 : 0).c(shift ? 1 : 0)); }
    public requestBypassToServer(command: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestBypassToServer).S(command)); }
    public requestJoinPledge(objectId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestJoinPledge).d(objectId)); }
    public answerJoinPledge(isAccepted: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.RequestAnswerJoinPledge).d(isAccepted ? 1 : 0)); }
    public requestJoinParty(name: string, itemDistribution: GamePackets.PartyLootType_T) { this.send(this.write(GamePackets.GameClientPacket_T.RequestJoinParty).S(name).d(itemDistribution)); }
    public answerJoinParty(isAccepted: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.RequestAnswerJoinParty).d(isAccepted ? 1 : 0)); }
    public requestFriendInvite(name: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestFriendInvite).S(name)); }
    public answerFriendInvite(isAccepted: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.RequestAnswerFriendInvite).d(isAccepted ? 1 : 0)); }
    public sendBypassBuildCmd(command: string) { this.send(this.write(GamePackets.GameClientPacket_T.SendBypassBuildCmd).S(command)); } // UNetworkHandler::SendBypassBuildCmd, Engine.dll 0x6c8fd0: "cS", 0x5b.
    public requestLinkHtml(link: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestLinkHtml).S(link)); }
    public useItem(objectId: number, ctrl: boolean = false) { this.send(this.write(GamePackets.GameClientPacket_T.UseItem).d(objectId).d(ctrl ? 1 : 0)); }
    public requestEnchantItem(objectId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestEnchantItem).d(objectId)); }
    public requestItemList() { this.send(this.write(GamePackets.GameClientPacket_T.RequestItemList)); }

    public characterCreate(info: CharacterCreate_T) {
        this.send(this.write(GamePackets.GameClientPacket_T.CharacterCreate)
            .S(info.name)
            .d(info.race)
            .d(info.sex)
            .d(info.classId)
            .d(info.INT)
            .d(info.STR)
            .d(info.CON)
            .d(info.MEN)
            .d(info.DEX)
            .d(info.WIT)
            .d(info.hairStyle)
            .d(info.hairColor)
            .d(info.face));
    }

    public moveBackwardToLocation(target: GamePackets.Location_T, origin: GamePackets.Location_T, isKeyboard = false) { // Omitting moveType flags the client as L2Walker.
        if (this.clipMove) target = this.clipMove(target, origin);
        this.send(this.write(GamePackets.GameClientPacket_T.MoveBackwardToLocation)
            .d(Math.round(target.x))
            .d(Math.round(target.y))
            .d(Math.round(target.z))
            .d(Math.round(origin.x))
            .d(Math.round(origin.y))
            .d(Math.round(origin.z))
            .d(isKeyboard ? 0 : 1));
    }

    public validatePosition(position: GamePackets.Location_T, heading: number, vehicleId: number = 0) {
        this.send(this.write(GamePackets.GameClientPacket_T.ValidatePosition).d(Math.trunc(position.x)).d(Math.trunc(position.y)).d(Math.trunc(position.z)).d(heading).d(vehicleId));
    }

    public cannotMoveAnymore(position: GamePackets.Location_T, heading: number) {
        this.send(this.write(GamePackets.GameClientPacket_T.CannotMoveAnymore).d(Math.round(position.x)).d(Math.round(position.y)).d(Math.round(position.z)).d(heading));
    }

    protected sendTargetRequest(opcode: GamePackets.GameClientPacket_T, objectId: number, origin: GamePackets.Location_T, isShift: boolean, notify: boolean) {
        if (objectId <= 0) return;
        if (notify) this.onTargetRequest?.();

        this.send(this.write(opcode)
            .d(objectId)
            .d(Math.trunc(Math.fround(origin.x)))
            .d(Math.trunc(Math.fround(origin.y)))
            .d(Math.trunc(Math.fround(origin.z)))
            .c(isShift ? 1 : 0));
    }

    public action(objectId: number, origin: GamePackets.Location_T, isShift: boolean, notify = true) {
        this.sendTargetRequest(GamePackets.GameClientPacket_T.Action, objectId, origin, isShift, notify);
    }

    public attackRequest(objectId: number, origin: GamePackets.Location_T, isShift: boolean) {
        this.sendTargetRequest(GamePackets.GameClientPacket_T.AttackRequest, objectId, origin, isShift, true);
    }

    public say2(text: string, type: GamePackets.Say2_T, target: string = null) {
        const writer = this.write(GamePackets.GameClientPacket_T.Say2).S(text).d(type);

        if (type === GamePackets.Say2_T.TELL) writer.S(target);

        this.send(writer);
    }

    public requestCreatePledge(name: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestCreatePledge).S(name)); }
    public requestDismissPledge() { this.send(this.write(GamePackets.GameClientPacket_T.RequestDismissPledge)); }
    public requestDismissParty() { this.send(this.write(GamePackets.GameClientPacket_T.RequestDismissParty)); }
    public requestPledgeExtendedInfo(name: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestPledgeExtendedInfo).S(name)); }
    public requestPledgeInfo(clanId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestPledgeInfo).d(clanId)); }
    public requestPledgeMemberList() { this.send(this.write(GamePackets.GameClientPacket_T.RequestPledgeMemberList)); }
    public requestWithdrawalPledge() { this.send(this.write(GamePackets.GameClientPacket_T.RequestWithdrawalPledge)); }
    public requestOustPledgeMember(name: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestOustPledgeMember).S(name)); }
    public requestGiveNickName(name: string, title: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestGiveNickName).S(name).S(title)); }
    public requestPledgePower(objectId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestPledgePower).d(objectId).d(1)); }
    public requestMemberPledgePower(objectId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestPledgePower).d(objectId).d(2)); }
    public setMemberPledgePower(objectId: number, privs: Uint8Array) {
        if (privs.length !== 32) throw new Error(`Invalid pledge power size ${privs.length}.`);

        this.send(this.write(GamePackets.GameClientPacket_T.RequestPledgePower).d(objectId).d(3).b(privs)); // Engine 0x103fb99c sends all 32 bytes.
    }
    public requestStartPledgeWar(pledgeName: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestStartPledgeWar).S(pledgeName)); }
    public requestReplyStartPledgeWar(name: string, isAccepted: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.RequestReplyStartPledgeWar).S(name).d(isAccepted ? 1 : 0)); }
    public requestStopPledgeWar(pledgeName: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestStopPledgeWar).S(pledgeName)); }
    public requestReplyStopPledgeWar(name: string, isAccepted: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.RequestReplyStopPledgeWar).S(name).d(isAccepted ? 1 : 0)); }
    public requestSurrenderPledgeWar(pledgeName: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestSurrenderPledgeWar).S(pledgeName)); }
    public requestReplySurrenderPledgeWar(name: string, isAccepted: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.RequestReplySurrenderPledgeWar).S(name).d(isAccepted ? 1 : 0)); }
    public requestSurrenderPersonally(pledgeName: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestSurrenderPersonally).S(pledgeName)); }
    public requestSetPledgeCrest(data: Uint8Array) { this.send(this.write(GamePackets.GameClientPacket_T.RequestSetPledgeCrest).d(data.length).b(data)); }
    public requestPledgeCrest(crestId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestPledgeCrest).d(crestId)); }
    public requestExPledgeCrestLarge(crestId: number) { this.send(this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestExPledgeCrestLarge).d(crestId)); }
    public requestExSetPledgeCrestLarge(data: Uint8Array) { this.send(this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestExSetPledgeCrestLarge)
        .d(data.length).b(data)); }
    public requestJoinAlly(objectId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestJoinAlly).d(objectId)); }
    public answerJoinAlly(isAccepted: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.RequestAnswerJoinAlly).d(isAccepted ? 1 : 0)); }
    public allyLeave() { this.send(this.write(GamePackets.GameClientPacket_T.AllyLeave)); }
    public allyDismiss(clanName: string) { this.send(this.write(GamePackets.GameClientPacket_T.AllyDismiss).S(clanName)); }
    public requestDismissAlly() { this.send(this.write(GamePackets.GameClientPacket_T.RequestDismissAlly)); }
    public requestSetAllyCrest(data: Uint8Array) { this.send(this.write(GamePackets.GameClientPacket_T.RequestSetAllyCrest).d(data.length).b(data)); }
    public requestAllyCrest(crestId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestAllyCrest).d(crestId)); }
    public requestAllyInfo() { this.send(this.write(GamePackets.GameClientPacket_T.RequestAllyInfo)); }



    public tradeRequest(objectId: number) { this.send(this.write(GamePackets.GameClientPacket_T.TradeRequest).d(objectId)); }
    public addTradeItem(objectId: number, count: number) { this.send(this.write(GamePackets.GameClientPacket_T.AddTradeItem).d(1).d(objectId).d(count)); }
    public tradeDone(isConfirmed: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.TradeDone).d(isConfirmed ? 1 : 0)); }
    public answerTradeRequest(isAccepted: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.AnswerTradeRequest).d(isAccepted ? 1 : 0)); }
    public requestPrivateStoreManageCancel() { this.send(this.write(GamePackets.GameClientPacket_T.RequestPrivateStoreManageCancel)); }
    public requestPrivateStoreList(objectId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestPrivateStoreList).d(objectId)); }
    public requestPrivateStoreBuyList(objectId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestPrivateStoreBuyList).d(objectId)); }
    public requestPrivateStoreManageSell() { this.send(this.write(GamePackets.GameClientPacket_T.RequestPrivateStoreManageSell)); }
    public requestPrivateStoreQuitSell() { this.send(this.write(GamePackets.GameClientPacket_T.RequestPrivateStoreQuitSell)); }
    public setPrivateStoreMsgSell(message: string) { this.send(this.write(GamePackets.GameClientPacket_T.SetPrivateStoreMsgSell).S(message)); }
    public requestPrivateStoreManageBuy() { this.send(this.write(GamePackets.GameClientPacket_T.RequestPrivateStoreManageBuy)); }
    public requestPrivateStoreManageCancelBuy() { this.send(this.write(GamePackets.GameClientPacket_T.RequestPrivateStoreManageCancelBuy)); }
    public requestPrivateStoreQuitBuy() { this.send(this.write(GamePackets.GameClientPacket_T.RequestPrivateStoreQuitBuy)); }
    public setPrivateStoreMsgBuy(message: string) { this.send(this.write(GamePackets.GameClientPacket_T.SetPrivateStoreMsgBuy).S(message)); }
    public requestPackageSendableItemList(objectId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestPackageSendableItemList).d(objectId)); }
    public multiSellChoose(listId: number, entryId: number, amount: number) { this.send(this.write(GamePackets.GameClientPacket_T.MultiSellChoose)
        .d(listId)
        .d(entryId)
        .d(amount)); } // entryId already carries enchant as id*100000+enchant.
    public requestDestroyItem(objectId: number, count: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestDestroyItem).d(objectId).d(count)); }
    public requestUnEquipItem(bodyPart: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestUnEquipItem).d(bodyPart)); }
    public requestCrystallizeItem(objectId: number, count: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestCrystallizeItem).d(objectId).d(count)); }
    public requestGiveItemToPet(objectId: number, count: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestGiveItemToPet).d(objectId).d(count)); }
    public requestGetItemFromPet(objectId: number, count: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestGetItemFromPet).d(objectId).d(count).d(0)); }
    public requestPetUseItem(objectId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestPetUseItem).d(objectId)); }
    public requestPetGetItem(objectId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestPetGetItem).d(objectId)); }
    public requestChangePetName(name: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestChangePetName).S(name)); }

    public requestEquipItem(objectId: number, slot: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestEquipItem).d(objectId).d(slot)); }
    public requestDropItemFromPet(objectId: number, count: number, point: GamePackets.Location_T) { this.requestDropItem(objectId, count, point); }
    public requestDropItem(objectId: number, count: number, point: GamePackets.Location_T) {
        this.send(this.write(GamePackets.GameClientPacket_T.RequestDropItem).d(objectId).d(count).d(Math.trunc(point.x)).d(Math.trunc(point.y)).d(Math.trunc(point.z)));
    }

    public sendWareHouseDepositList(items: GamePackets.ItemCount_T[]) {
        const writer = this.write(GamePackets.GameClientPacket_T.SendWareHouseDepositList).d(items.length);

        for (const item of items) writer.d(item.objectId).d(item.count);

        this.send(writer);
    }

    public sendWareHouseWithDrawList(items: GamePackets.ItemCount_T[]) {
        const writer = this.write(GamePackets.GameClientPacket_T.SendWareHouseWithDrawList).d(items.length);

        for (const item of items) writer.d(item.objectId).d(item.count);

        this.send(writer);
    }

    public setPrivateStoreListSell(isPackage: boolean, items: GamePackets.PrivateStoreOffer_T[]) {
        const writer = this.write(GamePackets.GameClientPacket_T.SetPrivateStoreListSell).d(isPackage ? 1 : 0).d(items.length);

        for (const item of items) writer.d(item.objectId).d(item.count).d(item.price);

        this.send(writer);
    }

    public requestPrivateStoreBuy(storePlayerId: number, items: GamePackets.PrivateStoreOffer_T[]) {
        const writer = this.write(GamePackets.GameClientPacket_T.RequestPrivateStoreBuy).d(storePlayerId).d(items.length);

        for (const item of items) writer.d(item.objectId).d(item.count).d(item.price);

        this.send(writer);
    }

    public setPrivateStoreListBuy(items: GamePackets.PrivateStoreBuyOffer_T[]) {
        const writer = this.write(GamePackets.GameClientPacket_T.SetPrivateStoreListBuy).d(items.length);

        for (const item of items) writer.d(item.itemId).h(item.enchantLevel).h(item.type2).d(item.count).d(item.price);

        this.send(writer);
    }

    public requestPrivateStoreSell(storePlayerId: number, items: GamePackets.PrivateStoreSellOffer_T[]) {
        const writer = this.write(GamePackets.GameClientPacket_T.RequestPrivateStoreSell).d(storePlayerId).d(items.length);

        for (const item of items) writer.d(item.objectId).d(item.itemId).h(item.enchantLevel).h(item.type2).d(item.count).d(item.price);

        this.send(writer);
    }

    public requestPackageSend(objectId: number, items: GamePackets.ItemCount_T[]) {
        const writer = this.write(GamePackets.GameClientPacket_T.RequestPackageSend).d(objectId).d(items.length);

        for (const item of items) writer.d(item.objectId).d(item.count);

        this.send(writer);
    }

    public requestPreviewItem(unknown: number, listId: number, itemIds: number[]) {
        const writer = this.write(GamePackets.GameClientPacket_T.RequestPreviewItem).d(unknown).d(listId).d(itemIds.length);

        for (const itemId of itemIds) writer.d(itemId);

        this.send(writer);
    }

    public requestBuySeed(manorId: number, items: GamePackets.ItemIdCount_T[]) {
        const writer = this.write(GamePackets.GameClientPacket_T.RequestBuySeed).d(manorId).d(items.length);

        for (const item of items) writer.d(item.itemId).d(item.count);

        this.send(writer);
    }

    public requestBuyProcure(listId: number, items: GamePackets.SellItemRequest_T[]) {
        const writer = this.write(GamePackets.GameClientPacket_T.RequestBuyProcure).d(listId).d(items.length);

        for (const item of items) writer.d(item.objectId).d(item.itemId).d(item.count);

        this.send(writer);
    }

    public requestSellItem(listId: number, items: GamePackets.SellItemRequest_T[]) {
        const writer = this.write(GamePackets.GameClientPacket_T.RequestSellItem).d(listId).d(items.length);

        for (const item of items) writer.d(item.objectId).d(item.itemId).d(item.count);

        this.send(writer);
    }

    public requestBuyItem(listId: number, items: GamePackets.ItemIdCount_T[]) {
        const writer = this.write(GamePackets.GameClientPacket_T.RequestBuyItem).d(listId).d(items.length);

        for (const item of items) writer.d(item.itemId).d(item.count);

        this.send(writer);
    }

    public observerReturn() { this.send(this.write(GamePackets.GameClientPacket_T.ObserverReturn)); }
    public requestSSQStatus(page: GamePackets.SSQPage_T) { this.send(this.write(GamePackets.GameClientPacket_T.RequestSSQStatus).c(page)); }
    public requestSiegeInfo() { this.send(this.write(GamePackets.GameClientPacket_T.RequestSiegeInfo)); }
    public requestCastleSiegeInfo(castleId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestCastleSiegeInfo).d(castleId)); }
    public requestSetCastleSiegeTime(castleId: number, time: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestSetCastleSiegeTime).d(castleId).d(time)); }
    public requestSiegeAttackerList(castleId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestSiegeAttackerList).d(castleId)); }
    public requestSiegeDefenderList(castleId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestSiegeDefenderList).d(castleId)); }
    public requestJoinSiege(castleId: number, isAttacker: boolean, isJoining: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.RequestJoinSiege)
        .d(castleId)
        .d(isAttacker ? 1 : 0)
        .d(isJoining ? 1 : 0)); }
    public requestConfirmSiegeWaitingList(castleId: number, clanId: number, isApproved: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.RequestConfirmSiegeWaitingList)
        .d(castleId)
        .d(clanId)
        .d(isApproved ? 1 : 0)); }
    public gameGuardReply() { this.send(this.write(GamePackets.GameClientPacket_T.GameGuardReply)); } // GameGuardReply.readImpl reads nothing; runImpl just flags the client gg-ok.
    public startRotating(heading: number, side: number) { this.send(this.write(GamePackets.GameClientPacket_T.StartRotating).d(heading).d(side)); }
    public finishRotating(heading: number, unknown: number) { this.send(this.write(GamePackets.GameClientPacket_T.FinishRotating).d(heading).d(unknown)); }
    public requestRecordInfo() { this.send(this.write(GamePackets.GameClientPacket_T.RequestRecordInfo)); }
    public requestShowMiniMap() { this.send(this.write(GamePackets.GameClientPacket_T.RequestShowMiniMap)); }

    public requestGetOnVehicle(vehicleId: number, position: GamePackets.Location_T) {
        this.send(this.write(GamePackets.GameClientPacket_T.RequestGetOnVehicle).d(vehicleId).d(Math.trunc(position.x)).d(Math.trunc(position.y)).d(Math.trunc(position.z)));
    }

    public requestGetOffVehicle(vehicleId: number, position: GamePackets.Location_T) {
        this.send(this.write(GamePackets.GameClientPacket_T.RequestGetOffVehicle).d(vehicleId).d(Math.trunc(position.x)).d(Math.trunc(position.y)).d(Math.trunc(position.z)));
    }

    public requestMoveToLocationInVehicle(vehicleId: number, target: GamePackets.Location_T, origin: GamePackets.Location_T) {
        this.send(this.write(GamePackets.GameClientPacket_T.RequestMoveToLocationInVehicle)
            .d(vehicleId)
            .d(Math.trunc(target.x))
            .d(Math.trunc(target.y))
            .d(Math.trunc(target.z))
            .d(Math.trunc(origin.x))
            .d(Math.trunc(origin.y))
            .d(Math.trunc(origin.z)));
    }

    public cannotMoveAnymoreInVehicle(vehicleId: number, position: GamePackets.Location_T, heading: number) {
        this.send(this.write(GamePackets.GameClientPacket_T.CannotMoveAnymoreInVehicle).d(vehicleId).d(Math.trunc(position.x)).d(Math.trunc(position.y)).d(Math.trunc(position.z)).d(heading));
    }

    public requestRecipeBookOpen(isDwarven: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.RequestRecipeBookOpen).d(isDwarven ? 0 : 1)); }
    public requestRecipeBookDestroy(recipeId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestRecipeBookDestroy).d(recipeId)); }
    public requestRecipeItemMakeInfo(recipeId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestRecipeItemMakeInfo).d(recipeId)); }
    public requestRecipeItemMakeSelf(recipeId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestRecipeItemMakeSelf).d(recipeId)); }
    public requestRecipeShopManageList() { this.send(this.write(GamePackets.GameClientPacket_T.RequestRecipeShopManageList)); }
    public requestRecipeShopMessageSet(name: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestRecipeShopMessageSet).S(name)); }
    public requestRecipeShopManageQuit() { this.send(this.write(GamePackets.GameClientPacket_T.RequestRecipeShopManageQuit)); }
    public requestRecipeShopManageCancel() { this.send(this.write(GamePackets.GameClientPacket_T.RequestRecipeShopManageCancel)); }
    public requestRecipeShopMakeInfo(objectId: number, recipeId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestRecipeShopMakeInfo).d(objectId).d(recipeId)); }
    public requestRecipeShopMakeItem(objectId: number, recipeId: number, price: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestRecipeShopMakeItem).d(objectId).d(recipeId).d(price)); }
    public requestRecipeShopManagePrev(objectId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestRecipeShopManagePrev).d(objectId)); }
    public requestHennaList(unknown: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestHennaList).d(unknown)); }
    public requestHennaItemInfo(symbolId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestHennaItemInfo).d(symbolId)); }
    public requestHennaEquip(symbolId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestHennaEquip).d(symbolId)); }
    public requestHennaUnequipList(unknown: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestHennaUnequipList).d(unknown)); }
    public requestHennaUnequipInfo(symbolId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestHennaUnequipInfo).d(symbolId)); }
    public requestHennaUnequip(symbolId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestHennaUnequip).d(symbolId)); }
    public requestPartyMatchConfig(page: number, location: number, limit: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestPartyMatchConfig).d(page).d(location).d(limit)); }
    public requestPartyMatchList(roomId: number, maxMembers: number, minLevel: number, maxLevel: number, lootType: GamePackets.PartyLootType_T, title: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestPartyMatchList)
        .d(roomId)
        .d(maxMembers)
        .d(minLevel)
        .d(maxLevel)
        .d(lootType)
        .S(title)); }
    public requestPartyMatchDetail(roomId: number, location: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestPartyMatchDetail).d(roomId).d(location)); }
    public requestWithDrawalParty() { this.send(this.write(GamePackets.GameClientPacket_T.RequestWithDrawalParty)); }
    public requestOustPartyMember(name: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestOustPartyMember).S(name)); }
    public requestTutorialLinkHtml(link: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestTutorialLinkHtml).S(link)); }
    public requestTutorialPassCmdToServer(command: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestTutorialPassCmdToServer).S(command)); }
    public requestTutorialQuestionMark(id: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestTutorialQuestionMark).d(id)); }
    public requestTutorialClientEvent(eventId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestTutorialClientEvent).d(eventId)); }
    public requestGMCommand(targetName: string, command: GamePackets.GMCommand_T) { this.send(this.write(GamePackets.GameClientPacket_T.RequestGMCommand).S(targetName).d(command).d(0)); }
    public requestGmList() { this.send(this.write(GamePackets.GameClientPacket_T.RequestGmList)); }
    public snoopQuit(objectId: number) { this.send(this.write(GamePackets.GameClientPacket_T.SnoopQuit).d(objectId)); }
    public requestPetition(content: string, type: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestPetition).S(content).d(type)); }
    public petitionVote(rating: number, text: string) { this.send(this.write(GamePackets.GameClientPacket_T.PetitionVote).d(1).d(rating).S(text)); }
    public requestPetitionCancel() { this.send(this.write(GamePackets.GameClientPacket_T.RequestPetitionCancel)); }
    public requestFriendList() { this.send(this.write(GamePackets.GameClientPacket_T.RequestFriendList)); }
    public requestFriendDel(name: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestFriendDel).S(name)); }
    public requestSendFriendMsg(message: string, receiver: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestSendFriendMsg).S(message).S(receiver)); }
    public requestQuestList() { this.send(this.write(GamePackets.GameClientPacket_T.RequestQuestList)); }
    public requestQuestAbort(questId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestQuestAbort).d(questId)); }
    public requestDeleteMacro(id: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestDeleteMacro).d(id)); }
    public requestShortCutDel(slot: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestShortCutDel).d(slot)); }
    public requestUserCommand(id: CommandType_T) { this.send(this.write(GamePackets.GameClientPacket_T.RequestUserCommand).d(id)); }
    public requestRemainTime() { this.send(this.write(GamePackets.GameClientPacket_T.RequestRemainTime)); }
    public requestEvaluate(objectId: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestEvaluate).d(objectId)); }
    public requestShowBoard(unknown: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestShowBoard).d(unknown)); }
    public requestBBSwrite(url: string, arg1: string, arg2: string, arg3: string, arg4: string, arg5: string) { this.send(this.write(GamePackets.GameClientPacket_T.RequestBBSwrite)
        .S(url)
        .S(arg1)
        .S(arg2)
        .S(arg3)
        .S(arg4)
        .S(arg5)); }
    public requestAquireSkillInfo(id: number, level: number, mode: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestAquireSkillInfo).d(id).d(level).d(mode)); }
    public requestAquireSkill(id: number, level: number, mode: number) { this.send(this.write(GamePackets.GameClientPacket_T.RequestAquireSkill).d(id).d(level).d(mode)); }

    public requestRecipeShopListSet(items: GamePackets.RecipeShopListEntry_T[]) {
        const writer = this.write(GamePackets.GameClientPacket_T.RequestRecipeShopListSet).d(items.length);

        for (const item of items) writer.d(item.recipeId).d(item.cost);

        this.send(writer);
    }

    public requestMakeMacro(macro: GamePackets.Macro_T) {
        const writer = this.write(GamePackets.GameClientPacket_T.RequestMakeMacro).d(macro.id).S(macro.name).S(macro.description).S(macro.acronym).c(macro.icon).c(macro.commands.length);

        for (const command of macro.commands) writer.c(command.index).c(command.type).d(command.data1).c(command.data2).S(command.command);

        this.send(writer);
    }

    public requestBlock(type: GamePackets.BlockType_T, name: string = null) {
        const writer = this.write(GamePackets.GameClientPacket_T.RequestBlock).d(type);

        if (type === GamePackets.BlockType_T.BLOCK || type === GamePackets.BlockType_T.UNBLOCK) writer.S(name);

        this.send(writer);
    }

    public requestOustFromPartyRoom(objectId: number) { this.send(this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestOustFromPartyRoom).d(objectId)); }
    public requestDismissPartyRoom(roomId: number) { this.send(this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestDismissPartyRoom).d(roomId).d(0)); }
    public requestWithdrawPartyRoom(roomId: number) { this.send(this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestWithdrawPartyRoom).d(roomId).d(0)); }
    public requestChangePartyLeader(name: string) { this.send(this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestChangePartyLeader).S(name)); }
    public requestExEnchantSkillInfo(id: number, level: number) { this.send(this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestExEnchantSkillInfo).d(id).d(level)); }
    public requestExEnchantSkill(id: number, level: number) { this.send(this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestExEnchantSkill).d(id).d(level)); }
    public requestManorList() { this.send(this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestManorList)); }
    public requestWriteHeroWords(words: string) { this.send(this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestWriteHeroWords).S(words)); }
    public requestExAskJoinMPCC(name: string) { this.send(this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestExAskJoinMPCC).S(name)); }
    public requestExAcceptJoinMPCC(isAccepted: boolean) { this.send(this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestExAcceptJoinMPCC).d(isAccepted ? 1 : 0)); }
    public requestExOustFromMPCC(name: string) { this.send(this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestExOustFromMPCC).S(name)); }
    public requestOlympiadObserverEnd() { this.send(this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestOlympiadObserverEnd)); }
    public requestOlympiadMatchList() { this.send(this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestOlympiadMatchList)); }

    public requestProcureCropList(items: GamePackets.ProcureCropRequest_T[]) {
        const writer = this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestProcureCropList).d(items.length);

        for (const item of items) writer.d(item.objectId).d(item.itemId).d(item.manorId).d(item.count);

        this.send(writer);
    }

    public requestSetSeed(manorId: number, items: GamePackets.SeedSettingRequest_T[]) {
        const writer = this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestSetSeed).d(manorId).d(items.length);

        for (const item of items) writer.d(item.seedId).d(item.sales).d(item.price);

        this.send(writer);
    }

    public requestSetCrop(manorId: number, items: GamePackets.CropSettingRequest_T[]) {
        const writer = this.write(GamePackets.GameClientPacket_T.Extended).h(GamePackets.GameClientExPacket_T.RequestSetCrop).d(manorId).d(items.length);

        for (const item of items) writer.d(item.cropId).d(item.sales).d(item.price).c(item.rewardType);

        this.send(writer);
    }
}

export default GameClient;
