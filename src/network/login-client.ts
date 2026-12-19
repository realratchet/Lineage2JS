import L2Socket from "./l2-socket";
import { GameSocket } from "@chronicle/network/game-socket";
import PacketReader from "@chronicle/network/packet-reader";
import PacketWriter from "./packet-writer";
import { L2Blowfish, LOGIN_STATIC_KEY, LOGIN_RSA_BLOCK_SIZE, buildLoginCredentials, encryptRSANoPadding, openLoginPacket, sealLoginPacket, unscrambleModulus } from "@chronicle/network/l2-crypt";
import SystemMessage_T from "../nwindow/system-message";

const LOGIN_PROTOCOL_REVISION = 0xc621;
const PING_SOCKET_KEEP_MS = 45000;

export enum LoginServerPacket_T {
    Init = 0x00,
    LoginFail = 0x01,
    AccountKicked = 0x02,
    LoginOk = 0x03,
    ServerList = 0x04,
    PlayFail = 0x06,
    PlayOk = 0x07,
    GGAuth = 0x0b
}

export enum LoginClientPacket_T {
    RequestAuthLogin = 0x00,
    RequestServerLogin = 0x02,
    RequestServerList = 0x05,
    RequestAuthGG = 0x07
}

export type GameServerInfo_T = {
    id: number;
    address: string;
    port: number;
    ageLimit: number;
    pvp: boolean;
    currentPlayers: number;
    maxPlayers: number;
    isUp: boolean;
    isTestServer: boolean;
    showClock: boolean;
    brackets: boolean;
    bits: number;
};

export type SessionKey_T = { loginOk1: number, loginOk2: number, playOk1: number, playOk2: number };

const LOGIN_FAIL_MESSAGES: Record<number, number[]> = { // NWindow 0x1006f1d0 OnAuthLoginFail switch, joined with "%s %s" / "%s %s %s"
    1: [SystemMessage_T.LoginSystemError], 2: [SystemMessage_T.PasswordMismatch, SystemMessage_T.ConfirmAccountInfo], 3: [SystemMessage_T.PasswordMismatch, SystemMessage_T.ConfirmAccountInfo], 4: [SystemMessage_T.AccessFailed, SystemMessage_T.TryAgainLater, SystemMessage_T.LoginMessagePeriod], 5: [SystemMessage_T.AccountInfoIncorrect, SystemMessage_T.ContactCustomerService], 6: [SystemMessage_T.AccessFailed, SystemMessage_T.TryAgainLater, SystemMessage_T.LoginMessagePeriod], 7: [SystemMessage_T.AccountInUse],
    8: [SystemMessage_T.AccessFailed, SystemMessage_T.TryAgainLater, SystemMessage_T.LoginMessagePeriod], 9: [SystemMessage_T.AccessFailed, SystemMessage_T.TryAgainLater, SystemMessage_T.LoginMessagePeriod], 10: [SystemMessage_T.AccessFailed, SystemMessage_T.TryAgainLater, SystemMessage_T.LoginMessagePeriod], 11: [SystemMessage_T.AccessFailed, SystemMessage_T.TryAgainLater, SystemMessage_T.LoginMessagePeriod], 12: [SystemMessage_T.AgeRestriction], 13: [SystemMessage_T.AccessFailed, SystemMessage_T.TryAgainLater, SystemMessage_T.LoginMessagePeriod], 14: [SystemMessage_T.AccessFailed, SystemMessage_T.TryAgainLater, SystemMessage_T.LoginMessagePeriod],
    15: [SystemMessage_T.ServerOverloaded], 16: [SystemMessage_T.ServerUnderMaintenance], 17: [SystemMessage_T.ChangeTemporaryPassword], 18: [SystemMessage_T.UsageTermExpired, SystemMessage_T.VisitOfficialWebsite, SystemMessage_T.ToReactivateAccount], 19: [SystemMessage_T.NoTimeLeftOnAccount], 20: [SystemMessage_T.SystemError], 21: [SystemMessage_T.AccessFailed], 22: [SystemMessage_T.KoreaOnlyServer],
    30: [SystemMessage_T.WeeklyUsageTimeFinished], 31: [SystemMessage_T.InvalidSecurityCardNumber], 32: [SystemMessage_T.AgeUnverifiedNightLogin], 33: [SystemMessage_T.CouponServerDenied], 35: [SystemMessage_T.DualLoginNotAllowed]
};

export class LoginClient {
    protected readonly socket = new L2Socket();
    protected readonly blowfish = new L2Blowfish(LOGIN_STATIC_KEY);
    protected readonly received: PacketReader[] = [];
    protected waiting: { resolve: (packet: PacketReader) => void, reject: (error: Error) => void } = null;
    protected failure: Error = null;
    protected isInitialized = false;
    protected sessionId = 0;
    protected loginOk1 = 0;
    protected loginOk2 = 0;
    protected url: URL;
    protected serverPingsCanceled = false;
    protected cancelServerPing: () => void = null;
    protected readonly pingSockets = new Map<number, { socket: GameSocket, timer: number }>();
    protected selectedServerSocket: GameSocket = null;

    public servers: GameServerInfo_T[] = [];
    public lastServerId = 0;

    public constructor() {
        this.socket.onPacket = body => this.onPacket(body);
        this.socket.onClose = (code, reason) => this.fail(new Error(`Login server closed the connection (${code}${reason ? ` ${reason}` : ""}).`));
    }

    protected onPacket(body: Uint8Array) {
        if (this.isInitialized) openLoginPacket(this.blowfish, body);
        else this.isInitialized = true;

        const packet = new PacketReader(body, true);

        if (this.waiting) {
            const waiting = this.waiting;

            this.waiting = null;
            waiting.resolve(packet);
        } else this.received.push(packet);
    }

    protected fail(error: Error) {
        this.stopServerPings();
        this.closePingSockets();
        this.failure = error;

        if (!this.waiting) return;

        const waiting = this.waiting;

        this.waiting = null;
        waiting.reject(error);
    }

    protected nextPacket(): Promise<PacketReader> {
        if (this.received.length > 0) return Promise.resolve(this.received.shift());
        if (this.failure) return Promise.reject(this.failure);

        return new Promise((resolve, reject) => this.waiting = { resolve, reject });
    }

    protected send(writer: PacketWriter) { this.socket.send(sealLoginPacket(this.blowfish, writer.toBytes())); }

    protected async expect(...opcodes: LoginServerPacket_T[]): Promise<[LoginServerPacket_T, PacketReader]> {
        const packet = await this.nextPacket();
        const opcode = packet.c() as LoginServerPacket_T;

        switch (opcode) {
            case LoginServerPacket_T.LoginFail: {
                const reason = packet.c();

                if (!LOGIN_FAIL_MESSAGES[reason]) throw new Error(`Unknown LoginFail reason ${reason}.`);

                throw Object.assign(new Error(`LoginFail reason ${reason}.`), { systemMessageIds: LOGIN_FAIL_MESSAGES[reason] });
            }
            case LoginServerPacket_T.AccountKicked: throw new Error(`Account was kicked (reason ${packet.d()}).`);
            case LoginServerPacket_T.PlayFail: throw new Error(`PlayFail reason ${packet.c()}.`); // UGameEngine::OnAuthServerSelectFail 0x1046d050 shows nothing
        }

        if (!opcodes.includes(opcode)) throw new Error(`Unexpected login packet 0x${opcode.toString(16)}, expected ${opcodes.map(op => `0x${op.toString(16)}`).join("/")}.`);

        return [opcode, packet];
    }

    public onLoginOk: () => Promise<void> = null;

    public async login(url: string, account: string, password: string): Promise<GameServerInfo_T[]> {
        this.url = new URL(url);

        await this.socket.connect(url);

        const [, init] = await this.expect(LoginServerPacket_T.Init);

        this.sessionId = init.d();

        const revision = init.d();

        if (revision !== LOGIN_PROTOCOL_REVISION) throw new Error(`Unsupported login protocol revision 0x${revision.toString(16)}.`);

        const modulus = unscrambleModulus(init.b(LOGIN_RSA_BLOCK_SIZE));

        this.send(new PacketWriter().c(LoginClientPacket_T.RequestAuthGG).d(this.sessionId).d(0).d(0).d(0).d(0));
        await this.expect(LoginServerPacket_T.GGAuth);

        this.send(new PacketWriter().c(LoginClientPacket_T.RequestAuthLogin).b(await encryptRSANoPadding(buildLoginCredentials(account, password), modulus)));

        let [opcode, packet] = await this.expect(LoginServerPacket_T.LoginOk, LoginServerPacket_T.ServerList);

        if (opcode === LoginServerPacket_T.LoginOk) {
            this.loginOk1 = packet.d();
            this.loginOk2 = packet.d();
            if (this.onLoginOk) await this.onLoginOk();
            this.send(new PacketWriter().c(LoginClientPacket_T.RequestServerList).d(this.loginOk1).d(this.loginOk2).c(4));
            [, packet] = await this.expect(LoginServerPacket_T.ServerList);
        }

        this.readServerList(packet);

        return this.servers;
    }

    protected readServerList(packet: PacketReader) {
        const count = packet.c();

        this.lastServerId = packet.c();
        this.servers = [];

        for (let i = 0; i < count; i++) {
            const id = packet.c();
            const address = [packet.c(), packet.c(), packet.c(), packet.c()].join(".");
            const port = packet.d();

            const ageLimit = packet.c();
            const pvp = packet.c() !== 0;
            const currentPlayers = packet.h();
            const maxPlayers = packet.h();
            const isUp = packet.c() !== 0;
            const bits = packet.d();
            const brackets = packet.c() !== 0;

            this.servers.push({ id, address, port, ageLimit, pvp, currentPlayers, maxPlayers, isUp, isTestServer: (bits & 0x04) !== 0, showClock: (bits & 0x02) !== 0, brackets, bits });
        }
    }

    public async selectServer(serverId: number): Promise<SessionKey_T> {
        this.stopServerPings();

        // Before RequestServerLogin: the login server may close after PlayOk, and fail() closes parked sockets
        const parked = this.pingSockets.get(serverId);

        if (parked) {
            clearTimeout(parked.timer);
            this.pingSockets.delete(serverId);
            this.selectedServerSocket = parked.socket;
        }
        this.closePingSockets();

        try {
            this.send(new PacketWriter().c(LoginClientPacket_T.RequestServerLogin).d(this.loginOk1).d(this.loginOk2).c(serverId));

            const [, packet] = await this.expect(LoginServerPacket_T.PlayOk);
            const playOk1 = packet.d();
            const playOk2 = packet.d();

            return { loginOk1: this.loginOk1, loginOk2: this.loginOk2, playOk1, playOk2 };
        } catch (e) {
            this.closeSelectedServerSocket();
            throw e;
        }
    }

    public takeSelectedServerSocket(): GameSocket {
        const socket = this.selectedServerSocket;

        this.selectedServerSocket = null;
        if (socket) socket.onclose = null;

        return socket?.readyState === WebSocket.OPEN ? socket : null;
    }

    protected closeSelectedServerSocket() {
        const socket = this.selectedServerSocket;

        this.selectedServerSocket = null;
        if (socket) {
            socket.onclose = null;
            socket.close(1000);
        }
    }

    protected closePingSockets() {
        for (const { socket, timer } of this.pingSockets.values()) {
            clearTimeout(timer);
            socket.onclose = null;
            socket.close(1000);
        }
        this.pingSockets.clear();
    }

    public getGameServerUrl(server: GameServerInfo_T): string { // WS uses the login host and the advertised game port.
        return `${this.url.protocol}//${this.url.hostname}:${server.port}${this.url.pathname}`;
    }

    public async pingServers(onPing: (serverId: number, ping: number) => void) {
        for (const server of this.servers) {
            if (this.serverPingsCanceled) return;
            if (server.port === 0) {
                onPing(server.id, 9999);
                continue;
            }

            const ping = await new Promise<number>(resolve => {
                const socket = new GameSocket(this.getGameServerUrl(server));
                const finish = (ping: number, keep: boolean) => {
                    clearTimeout(timer);
                    socket.onopen = socket.onerror = socket.onclose = null;
                    if (keep) this.parkPingSocket(server.id, socket);
                    else socket.close();
                    this.cancelServerPing = null;
                    resolve(ping);
                };
                const timer = window.setTimeout(() => finish(9999, false), 10000);

                this.cancelServerPing = () => finish(9999, false);
                // Retail 0x6e062c..0x6e06e1 sends ProtocolVersion(-2) here, which makes the server close; kept open for reuse instead.
                socket.onopen = () => finish(Math.trunc(socket.connectTime), true);
                socket.onerror = socket.onclose = () => finish(9999, false);
            });

            if (this.serverPingsCanceled) return;
            onPing(server.id, ping);
        }
    }

    protected parkPingSocket(serverId: number, socket: GameSocket) {
        // Game server drops unauthenticated connections after 60 s
        const timer = window.setTimeout(() => {
            if (this.pingSockets.get(serverId)?.socket !== socket) return;
            this.pingSockets.delete(serverId);
            socket.onclose = null;
            socket.close(1000);
        }, PING_SOCKET_KEEP_MS);

        socket.onclose = () => {
            if (this.pingSockets.get(serverId)?.socket !== socket) return;
            clearTimeout(timer);
            this.pingSockets.delete(serverId);
        };
        this.pingSockets.set(serverId, { socket, timer });
    }

    protected stopServerPings() {
        this.serverPingsCanceled = true;
        if (this.cancelServerPing) this.cancelServerPing();
    }

    public close() {
        this.socket.close();
        this.fail(new Error(`Login connection canceled.`));
        this.closeSelectedServerSocket();
    }
}

export default LoginClient;
