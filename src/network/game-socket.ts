export enum EWebSocketCloseCode_T {
    NormalClosure = 1000,
    NoStatusReceived = 1005,
    AbnormalClosure = 1006,
    ServiceRestart = 1012,
    TryAgainLater = 1013,
    QueueFull = 4000,
    CFRetryFailed = 4001
}

type SocketCommand_T =
    | { type: "connect", url: string, cfRetry: boolean }
    | { type: "send", data: Uint8Array }
    | { type: "close", code?: number }
    | { type: "received", bytes: number };

type SocketEvent_T =
    | { type: "open", handshakeTime: number }
    | { type: "error" }
    | { type: "cf-retry", active: boolean }
    | { type: "message", data: ArrayBuffer | string }
    | { type: "close", code: number, reason: string, wasClean: boolean, details: SocketCloseDetails_T };

type SocketCloseDetails_T =
    | { source: "websocket", at: number, hadError: boolean, lastReceivedAt: number, pendingBytes: number, pendingMessages: number }
    | { source: "websocket-constructor" | "close-timeout" }
    | { source: "worker-error", message: string, line: number, column: number };

export class GameSocketCloseEvent extends CloseEvent {
    public constructor(init: CloseEventInit, public readonly details: SocketCloseDetails_T) {
        super("close", init);
    }
}

function runGameSocket(closeCode: typeof EWebSocketCloseCode_T) {
    const protocol = "cf-retry-v1", dataFrame = 0, ackFrame = 1, tokenFrame = 2, resumeFrame = 3, resumedFrame = 4, startFrame = 5;
    const retryDelays = [250, 500, 1000, 2000, 3000];
    const sendQueue: Uint8Array[] = [];
    let socket: WebSocket, url: string, token: Uint8Array = null;
    let pendingBytes = 0, pendingMessages = 0, lastReceivedAt: number = null, hadError = false;
    let sendBytes = 0, sent = 0, acknowledged = 0, received = 0;
    let opened = false, closedByUs = false, retrying = false;
    let retryTimer = 0, deadlineTimer = 0, handshakeTimer = 0, attempt = 0;
    let originalClose: Extract<SocketEvent_T, { type: "close" }>;
    const scope = self as unknown as {
        onmessage: (event: MessageEvent<SocketCommand_T>) => void;
        postMessage: (event: SocketEvent_T, transfer?: Transferable[]) => void;
    };

    function closeEvent(code: number, reason: string, wasClean: boolean): Extract<SocketEvent_T, { type: "close" }> {
        return { type: "close", code, reason, wasClean,
            details: { source: "websocket", at: performance.timeOrigin + performance.now(), hadError, lastReceivedAt, pendingBytes, pendingMessages } };
    }

    function finishRetry() {
        clearTimeout(retryTimer);
        clearTimeout(deadlineTimer);
        clearTimeout(handshakeTimer);
        retrying = false;
    }

    function failRetry() {
        finishRetry();
        closedByUs = true;
        if (socket.readyState < WebSocket.CLOSING) socket.close(closeCode.CFRetryFailed, "CF retry unavailable");
        scope.postMessage(originalClose);
    }

    function retry() {
        if (attempt === retryDelays.length) {
            failRetry();
            return;
        }
        retryTimer = self.setTimeout(() => connect(true), retryDelays[attempt++]);
    }

    function deliver(data: ArrayBuffer | string) {
        const bytes = typeof data === "string" ? 2 * data.length : data.byteLength;
        lastReceivedAt = performance.timeOrigin + performance.now();
        pendingBytes += bytes;
        pendingMessages++;
        if (pendingBytes > 8 * 1024 * 1024 || pendingMessages > 8192) {
            socket.close(closeCode.QueueFull, "Game client receive queue full");
            return false;
        }
        scope.postMessage({ type: "message", data }, typeof data === "string" ? [] : [data]);
        return true;
    }

    function acknowledge(count: number) {
        // The peer counts packets accepted into its queue, including packets whose ACK was lost.
        if (count < acknowledged || count > sent) return false;
        while (acknowledged < count) {
            sendBytes -= sendQueue.shift().length;
            acknowledged++;
        }
        return true;
    }

    function counterFrame(type: number, count: number) {
        const frame = new DataView(new ArrayBuffer(5));
        frame.setUint8(0, type);
        frame.setUint32(1, count);
        return frame.buffer;
    }

    function handleFrame(data: ArrayBuffer | string, started: number) {
        if (typeof data !== "string") {
            const frame = new DataView(data), type = frame.byteLength ? frame.getUint8(0) : -1;
            if (!opened && type === tokenFrame && frame.byteLength === 33) {
                token = new Uint8Array(data, 1);
                clearTimeout(handshakeTimer);
                opened = true;
                scope.postMessage({ type: "open", handshakeTime: started });
                return;
            }
            if (retrying && type === resumedFrame && frame.byteLength === 5 && acknowledge(frame.getUint32(1))) {
                finishRetry();
                for (const packet of sendQueue) socket.send(packet);
                scope.postMessage({ type: "cf-retry", active: false });
                return;
            }
            if (opened && !retrying) {
                if (type === ackFrame && frame.byteLength === 5 && acknowledge(frame.getUint32(1))) return;
                if (type === dataFrame && frame.byteLength >= 3 && received < 0x7fffffff) {
                    if (deliver(data.slice(1))) socket.send(counterFrame(ackFrame, ++received));
                    return;
                }
            }
        }
        if (retrying) failRetry();
        else socket.close(closeCode.CFRetryFailed, "Invalid CF retry frame");
    }

    function connect(offerRetry: boolean) {
        const started = performance.now();
        let ws: WebSocket;
        try { ws = offerRetry ? new WebSocket(url, protocol) : new WebSocket(url); }
        catch {
            if (retrying) failRetry();
            else {
                scope.postMessage({ type: "error" });
                scope.postMessage({ type: "close", code: closeCode.AbnormalClosure, reason: "", wasClean: false, details: { source: "websocket-constructor" } });
            }
            return;
        }

        socket = ws;
        ws.binaryType = "arraybuffer";
        let upgrade = 0;
        ws.onopen = () => {
            if (socket !== ws || closedByUs) return;
            upgrade = performance.now() - started;
            if (ws.protocol !== protocol) {
                if (retrying) failRetry();
                else {
                    opened = true;
                    scope.postMessage({ type: "open", handshakeTime: upgrade });
                }
                return;
            }

            if (retrying) {
                const frame = new Uint8Array(37);
                frame[0] = resumeFrame;
                frame.set(token, 1);
                new DataView(frame.buffer).setUint32(33, received);
                ws.send(frame);
            } else ws.send(Uint8Array.of(startFrame));
            handshakeTimer = self.setTimeout(() => ws.close(closeCode.CFRetryFailed, "CF retry handshake timed out"), 4000);
        };
        ws.onerror = () => {
            if (socket !== ws) return;
            hadError = true;
            if (!retrying && (!offerRetry || opened)) scope.postMessage({ type: "error" });
        };
        ws.onclose = ({ code, reason, wasClean }) => {
            if (socket !== ws) return;
            clearTimeout(handshakeTimer);

            if (!closedByUs) {
                const lostConnection = code === closeCode.NoStatusReceived || code === closeCode.AbnormalClosure;
                if (retrying) {
                    if (lostConnection || code === closeCode.ServiceRestart || code === closeCode.TryAgainLater) retry();
                    else failRetry();
                    return;
                }
                if (!opened && offerRetry && lostConnection) {
                    hadError = false;
                    connect(false);
                    return;
                }
                if (token && lostConnection) {
                    originalClose = closeEvent(code, reason, wasClean);
                    retrying = true;
                    attempt = 0;
                    scope.postMessage({ type: "cf-retry", active: true });
                    deadlineTimer = self.setTimeout(failRetry, 12000);
                    retry();
                    return;
                }
                if (!opened && offerRetry) scope.postMessage({ type: "error" });
            }
            scope.postMessage(closeEvent(code, reason, wasClean));
        };
        ws.onmessage = ({ data }: MessageEvent<ArrayBuffer | string>) => {
            if (socket !== ws || ws.readyState !== WebSocket.OPEN) return;
            if (ws.protocol === protocol) handleFrame(data, upgrade);
            else deliver(data);
        };
    }

    scope.onmessage = ({ data: command }) => {
        switch (command.type) {
            case "connect": {
                url = command.url;
                let offerRetry = false;
                try {
                    const endpoint = new URL(url);
                    offerRetry = command.cfRetry && (endpoint.protocol === "wss:" || ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname));
                } catch {}
                connect(offerRetry);
                break;
            }
            case "send":
                if (!token) {
                    if (socket.readyState === WebSocket.OPEN) socket.send(command.data);
                    break;
                }
                if (sendBytes + command.data.length + 1 > 1024 * 1024 || sendQueue.length >= 4096 || sent === 0x7fffffff) {
                    if (retrying) failRetry();
                    else socket.close(closeCode.QueueFull, "CF retry send queue full");
                    break;
                }
                const frame = new Uint8Array(command.data.length + 1);
                frame.set(command.data, 1);
                sendQueue.push(frame);
                sendBytes += frame.length;
                sent++;
                if (!retrying && socket.readyState === WebSocket.OPEN) socket.send(frame);
                break;
            case "close":
                closedByUs = true;
                finishRetry();
                if (socket.readyState < WebSocket.CLOSING) socket.close(token ? command.code ?? closeCode.NormalClosure : command.code);
                else scope.postMessage(closeEvent(command.code || closeCode.NormalClosure, "", true));
                break;
            case "received":
                pendingBytes -= command.bytes;
                pendingMessages--;
                break;
        }
    };
}

export class GameSocket {
    protected readonly worker: Worker;
    protected state: number = WebSocket.CONNECTING;
    protected closeTimer = 0;
    protected handshakeTime = 0;
    protected retrying = false;
    public get readyState() { return this.state; }
    public get connectTime() { return this.handshakeTime; }
    public isRetrying() { return this.retrying; }
    public binaryType: BinaryType = "arraybuffer";
    public onopen: (event: Event) => void = null;
    public onerror: (event: Event) => void = null;
    public onmessage: (event: MessageEvent) => void = null;
    public onclose: (event: CloseEvent) => void = null;

    public constructor(url: string, cfRetry = new URLSearchParams(location.search).get("cfRetry") !== "0") {
        // Keep Chromium's WebSocket receive pipe draining while the renderer handles game packets.
        const source = URL.createObjectURL(new Blob([`(${runGameSocket.toString()})(${JSON.stringify(EWebSocketCloseCode_T)});`], { type: "text/javascript" }));

        try { this.worker = new Worker(source, { name: "game-socket" }); }
        finally { URL.revokeObjectURL(source); }

        this.worker.onmessage = ({ data: event }: MessageEvent<SocketEvent_T>) => {
            switch (event.type) {
                case "open":
                    if (this.state !== WebSocket.CONNECTING) return;
                    this.state = WebSocket.OPEN;
                    this.handshakeTime = event.handshakeTime;
                    this.onopen?.(new Event("open"));
                    break;
                case "cf-retry":
                    this.retrying = event.active;
                    console.info(event.active ? "[CF retry] Reconnecting game socket" : "[CF retry] Game session resumed");
                    break;
                case "message": {
                    const data = event.data, bytes = typeof data === "string" ? 2 * data.length : data.byteLength;

                    try {
                        if (this.state === WebSocket.OPEN) this.onmessage?.(new MessageEvent("message", { data }));
                    } finally { this.post({ type: "received", bytes }); }
                    break;
                }
                case "error":
                    this.onerror?.(new Event("error"));
                    break;
                case "close":
                    this.finishClose(event.code, event.reason, event.wasClean, event.details);
                    break;
            }
        };
        this.worker.onerror = event => {
            this.onerror?.(new Event("error"));
            this.finishClose(EWebSocketCloseCode_T.AbnormalClosure, "", false, { source: "worker-error", message: event.message.slice(0, 512), line: event.lineno, column: event.colno });
        };
        this.post({ type: "connect", url, cfRetry });
    }

    protected post(command: SocketCommand_T, transfer?: Transferable[]) {
        this.worker.postMessage(command, transfer || []);
    }

    protected finishClose(code: number, reason: string, wasClean: boolean, details: SocketCloseDetails_T) {
        if (this.state === WebSocket.CLOSED) return;

        this.state = WebSocket.CLOSED;
        this.retrying = false;
        window.clearTimeout(this.closeTimer);
        this.worker.terminate();
        this.onclose?.(new GameSocketCloseEvent({ code, reason, wasClean }, details));
    }

    public send(data: Uint8Array) { this.post({ type: "send", data }, [data.buffer as ArrayBuffer]); }

    public close(code?: number) {
        if (this.state >= WebSocket.CLOSING) return;

        this.state = WebSocket.CLOSING;
        this.post({ type: "close", code });
        this.closeTimer = window.setTimeout(() => this.finishClose(EWebSocketCloseCode_T.AbnormalClosure, "", false, { source: "close-timeout" }), 10000);
    }
}
