const FRAME_SOURCE = `<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:">
<script>
window.addEventListener("message", function start(event) {
    if (event.source !== parent || !event.ports.length) return;
    window.removeEventListener("message", start);
    const port = event.ports[0];
    const source = URL.createObjectURL(new Blob([event.data.source], { type: "text/javascript" }));
    const script = URL.createObjectURL(new Blob([event.data.bootstrap], { type: "text/javascript" }));
    let worker;
    try {
        // Chromium rejects a module worker entry from an opaque blob URL.
        worker = new Worker(script);
        worker.onerror = event => {
            event.preventDefault();
            port.postMessage({ error: event.message || "Plugin worker failed." });
        };
        worker.onmessage = event => port.postMessage(event.data);
        port.onmessage = event => worker.postMessage(event.data);
        worker.postMessage({ source });
    } catch (error) {
        port.postMessage({ error: String(error) });
    } finally {
        URL.revokeObjectURL(script);
    }
});
</script>`;

const WORKER_SOURCE = `
self.onmessage = async function start(event) {
    try {
        const { source } = event.data;
        const module = await import(source);
        if (typeof module.default !== "function") throw new Error("Export a default main function.");
        const plugin = module.default();
        if (!plugin || typeof plugin !== "object") throw new Error("main() must return the plugin definition.");
        if (plugin.kind !== "skin" && typeof plugin.handle !== "function") throw new Error("main() must return a handle function.");
        self.onmessage = ({ data: { event, state, payload, sequence, activation } }) => {
            const action = {};
            let wakeAfter;
            const api = Object.freeze({
                useSkill(id) { action.skill = id; },
                useItem(id) { action.item = id; },
                attackWithServitor(targetId) { action.servitorTarget = targetId; },
                stop(reason, cancelCast = true) { Object.assign(action, { stop: reason, cancelCast }); },
                wakeAfter(ms) { wakeAfter = ms; },
                present(value) { action.presentation = value; }
            });
            try {
                plugin.handle(event, state, api, payload);
                self.postMessage({ event, sequence, activation, action, wakeAfter });
            } catch (error) {
                self.postMessage({ error: String(error) });
            }
        };
        self.postMessage({ ready: true, manifest: JSON.parse(JSON.stringify(plugin)) });
    } catch (error) {
        self.postMessage({ error: String(error) });
    }
};
`;

export class PluginWorker {
    protected readonly frame = document.createElement("iframe");
    protected readonly channel = new MessageChannel();

    public constructor(source: string, receive: (message: any) => void) {
        this.frame.hidden = true;
        this.frame.setAttribute("sandbox", "allow-scripts");
        this.frame.srcdoc = FRAME_SOURCE;
        this.channel.port1.onmessage = event => receive(event.data);
        this.frame.addEventListener("load", () => this.frame.contentWindow.postMessage({ source, bootstrap: WORKER_SOURCE }, "*", [this.channel.port2]), { once: true });
        document.body.appendChild(this.frame);
    }

    public send(message: unknown) { this.channel.port1.postMessage(message); }

    public close() {
        this.channel.port1.close();
        this.channel.port2.close();
        this.frame.remove();
    }
}

export function probePlugin(source: string) {
    return new Promise<any>((resolve, reject) => {
        const worker = new PluginWorker(source, message => finish(typeof message?.error === "string" ? new Error(message.error) : null, message?.manifest));
        const timeout = window.setTimeout(() => finish(new Error("Plugin startup timed out.")), 5000);

        function finish(error: Error, manifest?: unknown) {
            window.clearTimeout(timeout);
            worker.close();
            if (error) reject(error);
            else resolve(manifest);
        }
    });
}

export default PluginWorker;
