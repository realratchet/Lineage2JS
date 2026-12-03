type SocketCommand_T =
    | { type: "connect", url: string }
    | { type: "send", data: Uint8Array }
    | { type: "close", code?: number }
    | { type: "received", bytes: number };

type SocketEvent_T =
    | { type: "open", handshakeTime: number }
    | { type: "error" }
    | { type: "message", data: ArrayBuffer | string }
    | { type: "close", code: number, reason: string, wasClean: boolean };

function runGameSocket() {
    let socket: WebSocket, pendingBytes = 0, pendingMessages = 0;
    const scope = self as unknown as {
        onmessage: (event: MessageEvent<SocketCommand_T>) => void;
        postMessage: (event: SocketEvent_T, transfer?: Transferable[]) => void;
    };

    scope.onmessage = ({ data: command }) => {
        switch (command.type) {
            case "connect": {
                const started = performance.now();

                try { socket = new WebSocket(command.url); }
                catch {
                    scope.postMessage({ type: "error" });
                    scope.postMessage({ type: "close", code: 1006, reason: "", wasClean: false });
                    return;
                }

                socket.binaryType = "arraybuffer";
                socket.onopen = () => scope.postMessage({ type: "open", handshakeTime: performance.now() - started });
                socket.onerror = () => scope.postMessage({ type: "error" });
                socket.onclose = ({ code, reason, wasClean }) => scope.postMessage({ type: "close", code, reason, wasClean });
                socket.onmessage = ({ data }: MessageEvent<ArrayBuffer | string>) => {
                    if (socket.readyState !== WebSocket.OPEN) return;

                    const bytes = typeof data === "string" ? 2 * data.length : data.byteLength;

                    pendingBytes += bytes;
                    pendingMessages++;
                    if (pendingBytes > 8 * 1024 * 1024 || pendingMessages > 8192) {
                        socket.close(4000, "Game client receive queue full");
                        return;
                    }

                    scope.postMessage({ type: "message", data }, typeof data === "string" ? [] : [data]);
                };
                break;
            }
            case "send":
                if (socket.readyState === WebSocket.OPEN) socket.send(command.data);
                break;
            case "close":
                socket.close(command.code);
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
    public get readyState() { return this.state; }
    public get connectTime() { return this.handshakeTime; }
    public binaryType: BinaryType = "arraybuffer";
    public onopen: (event: Event) => void = null;
    public onerror: (event: Event) => void = null;
    public onmessage: (event: MessageEvent) => void = null;
    public onclose: (event: CloseEvent) => void = null;

    public constructor(url: string) {
        // Keep Chromium's WebSocket receive pipe draining while the renderer handles game packets.
        const source = URL.createObjectURL(new Blob([`(${runGameSocket.toString()})();`], { type: "text/javascript" }));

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
                    this.finishClose(event.code, event.reason, event.wasClean);
                    break;
            }
        };
        this.worker.onerror = () => {
            this.onerror?.(new Event("error"));
            this.finishClose(1006, "", false);
        };
        this.post({ type: "connect", url });
    }

    protected post(command: SocketCommand_T, transfer?: Transferable[]) {
        this.worker.postMessage(command, transfer || []);
    }

    protected finishClose(code: number, reason: string, wasClean: boolean) {
        if (this.state === WebSocket.CLOSED) return;

        this.state = WebSocket.CLOSED;
        window.clearTimeout(this.closeTimer);
        this.worker.terminate();
        this.onclose?.(new CloseEvent("close", { code, reason, wasClean }));
    }

    public send(data: Uint8Array) { this.post({ type: "send", data }, [data.buffer as ArrayBuffer]); }

    public close(code?: number) {
        if (this.state >= WebSocket.CLOSING) return;

        this.state = WebSocket.CLOSING;
        this.post({ type: "close", code });
        this.closeTimer = window.setTimeout(() => this.finishClose(1006, "", false), 10000);
    }
}
