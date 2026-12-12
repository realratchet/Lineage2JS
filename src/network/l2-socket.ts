import { GameSocket } from "@chronicle/network/game-socket";

type PacketHandler_T = (body: Uint8Array) => void;
type CloseHandler_T = (code: number, reason: string, event: CloseEvent) => void;
type Socket_T = WebSocket | GameSocket;

export class L2Socket { // Legacy packet lengths include the header; WS messages may split packets.
    protected socket: Socket_T = null;
    protected pending = new Uint8Array(0);
    protected isClosedByUs = false;

    public onPacket: PacketHandler_T = null;
    public onClose: CloseHandler_T = null;

    public constructor(protected readonly openSocket: (url: string) => Socket_T = url => new WebSocket(url)) {}

    public connect(url: string): Promise<this> {
        return new Promise((resolve, reject) => {
            this.close();

            const socket = this.openSocket(url);

            this.attach(socket);
            socket.onopen = () => resolve(this);
            socket.onerror = () => reject(new Error(`Could not connect to '${url}'.`));
        });
    }

    public adopt(socket: Socket_T): this {
        if (socket.readyState !== WebSocket.OPEN) throw new Error(`Cannot adopt a WebSocket that is not open.`);

        this.close();
        this.attach(socket);
        socket.onopen = socket.onerror = null;

        return this;
    }

    protected attach(socket: Socket_T) {
        this.pending = new Uint8Array(0);
        this.isClosedByUs = false;

        socket.binaryType = "arraybuffer";
        socket.onmessage = event => { if (this.socket === socket) this.receive(event.data); };
        socket.onclose = event => {
            if (this.socket !== socket) return;

            this.socket = null;
            this.pending = new Uint8Array(0);

            if (!this.isClosedByUs && this.onClose) this.onClose(event.code, event.reason, event);
        };

        this.socket = socket;
    }

    public isOpen() { return !!this.socket && this.socket.readyState === WebSocket.OPEN; }
    public isRetrying() { return this.socket instanceof GameSocket && this.socket.isRetrying(); }

    public static checkPacketSize(size: number) {
        if (size + 2 > 0xffff) throw new Error(`L2 packet body length ${size} exceeds 65533 bytes.`);
    }

    protected receive(data: ArrayBuffer | string) {
        if (typeof data === "string") throw new Error(`L2 socket received a text frame.`);

        const socket = this.socket;
        const chunk = new Uint8Array(data);
        const buffer = new Uint8Array(this.pending.length + chunk.length);

        buffer.set(this.pending);
        buffer.set(chunk, this.pending.length);

        let offset = 0;

        try {
            while (buffer.length - offset >= 2) {
                const size = buffer[offset] | (buffer[offset + 1] << 8);

                if (size < 2) throw new Error(`L2 socket received invalid packet length ${size}.`);
                if (buffer.length - offset < size) break;

                const body = buffer.slice(offset + 2, offset + size);

                offset += size;

                if (body.length > 0) this.onPacket(body);
                if (this.socket !== socket) return;
            }
        } finally {
            if (this.socket === socket) this.pending = buffer.slice(offset);
        }
    }

    public send(body: Uint8Array) {
        if (!this.isOpen()) throw new Error(`L2 socket is not open.`);
        L2Socket.checkPacketSize(body.length);

        const frame = new Uint8Array(body.length + 2);

        frame[0] = frame.length & 0xff;
        frame[1] = (frame.length >>> 8) & 0xff;
        frame.set(body, 2);

        this.socket.send(frame);
    }

    public close() {
        this.isClosedByUs = true;
        this.pending = new Uint8Array(0);

        if (this.socket) this.socket.close(1000);

        this.socket = null;
    }
}

export default L2Socket;
