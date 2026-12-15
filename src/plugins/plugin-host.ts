import type NetworkManager from "../network/network-manager";
import { Paperdoll_T } from "../network/game-packets";
import { CrystalGrade_T } from "../assets/decode-worker/decode-protocol";
import SystemMessage_T from "../nwindow/system-message";
import { builtInPlugins, getBuiltInPlugin, parsePlugin, type InstalledPlugin_T, type ScriptPlugin_T, savePlugins } from "./plugin-file";
import PluginWorker from "./plugin-worker";

const SKILL_TIMEOUT = 5000;

type PluginAction_T = { skill?: unknown, item?: unknown, stop?: unknown, cancelCast?: unknown };
type PluginSystemMessage_T = { id: number, text: string, params: string[] };
type RunningPlugin_T = { plugin: ScriptPlugin_T, worker: PluginWorker, ready: boolean, sequence: number, activation: number, timeout: number, timer: number };

export type PluginRow_T = { id: string, name: string, kind: "script" | "skin", builtIn: boolean, fullAccess: boolean, enabled: boolean };

export class PluginHost {
    protected arrPlugins: InstalledPlugin_T[] = [];
    protected readonly running = new Map<string, RunningPlugin_T>();
    protected readonly reuse = new Map<number, number>();
    protected readonly mapState = new Map<string, unknown>();
    protected readonly mapToggledItems = new Map<number, RunningPlugin_T>();
    protected armed: RunningPlugin_T = null;
    protected activationOwner: symbol = null;
    protected pendingSkill = 0;
    protected skillTimeout = 0;
    public onChange: () => void = null;
    public onShortcutsChange: () => void = null;
    public onError: (text: string) => void = null;
    public skinChanged = false;

    public constructor(protected readonly network: NetworkManager) {}

    public initialize(plugins: InstalledPlugin_T[]) {
        const installed = plugins.filter(({ plugin }) => !getBuiltInPlugin(plugin.id));
        const defaults: InstalledPlugin_T[] = [];

        for (const plugin of builtInPlugins) {
            const previous = plugins.find(entry => entry.plugin.id === plugin.id);
            const enabled = previous?.enabled ?? !this.hasConflict(plugin, [...installed, ...defaults]);
            defaults.push({ plugin, enabled });
        }

        this.arrPlugins = [...defaults, ...installed];
        for (const { plugin, enabled } of this.arrPlugins)
            if (enabled && plugin.kind === "script") this.start(plugin);
    }

    public getRows(): PluginRow_T[] {
        return this.arrPlugins.map(({ plugin, enabled }) => ({
            id: plugin.id, name: plugin.name, kind: plugin.kind, enabled, builtIn: !!getBuiltInPlugin(plugin.id), fullAccess: plugin.kind === "skin" && !!plugin.source
        }));
    }

    public install(plugin: InstalledPlugin_T["plugin"]) {
        if (getBuiltInPlugin(plugin.id)) throw new Error("This plugin is already included.");

        const previous = this.arrPlugins.find(entry => entry.plugin.id === plugin.id);

        if (previous?.enabled) throw new Error("Disable the installed plugin before replacing it.");

        this.save([...this.arrPlugins.filter(entry => entry !== previous), { plugin, enabled: false }]);
        this.onChange?.();
    }

    public setEnabled(id: string, enabled: boolean) {
        const entry = this.arrPlugins.find(entry => entry.plugin.id === id);

        if (!entry || entry.enabled === enabled) return;
        const { plugin } = entry;

        if (enabled && this.hasConflict(plugin, this.arrPlugins))
            throw new Error("Another enabled plugin already uses that quick-bar skill or item.");

        this.save(this.arrPlugins.map(previous => previous === entry ? { ...entry, enabled } : previous));
        if (plugin.kind === "skin") this.skinChanged = true;
        else if (enabled) this.start(plugin);
        else this.close(id);
        this.onChange?.();
    }

    public remove(id: string) {
        const entry = this.arrPlugins.find(entry => entry.plugin.id === id);

        if (!entry || getBuiltInPlugin(id)) return;

        this.save(this.arrPlugins.filter(previous => previous !== entry));
        if (entry.enabled && entry.plugin.kind === "skin") this.skinChanged = true;
        this.close(id);
        this.onChange?.();
    }

    public isArmed(id: number) { return this.armed?.plugin.shortcut === id; }

    public toggleShortcut(id: number) {
        if (!this.canAct()) return;

        for (const running of this.running.values()) {
            if (!running.ready || running.plugin.shortcut !== id) continue;

            if (this.armed === running) this.stop();
            else {
                this.stop();
                this.armed = running;
                this.activationOwner = Symbol();
                running.activation++;
                this.publish("shortcut", running);
                this.onShortcutsChange?.();
            }

            return;
        }
    }

    public isItemToggled(id: number) { return this.mapToggledItems.has(id); }

    public toggleItem(id: number) {
        const running = [...this.running.values()].find(running => running.ready && running.plugin.items?.includes(id));

        if (!running) return false;
        if (this.canAct()) this.setItemToggled(id, running, !this.mapToggledItems.has(id));
        return true;
    }

    public stop(cancelCast = true, reason = "") {
        const running = this.armed;

        if (!running) return;

        const owner = this.activationOwner;

        this.armed = null;
        this.activationOwner = null;
        this.clearPendingSkill();
        window.clearTimeout(running.timer);
        running.timer = 0;
        this.network.combat.releasePluginSkills(owner, cancelCast);
        this.publish("shortcut", running);
        this.onShortcutsChange?.();
        if (reason) this.onError?.(`${running.plugin.name}: ${reason}`);
    }

    public leaveWorld() {
        this.stop(false);
        this.reuse.clear();
        this.mapState.clear();
        this.mapToggledItems.clear();
    }

    public onManualSkill(id: number) {
        if (this.armed?.plugin.skills?.includes(id)) this.stop(false);
    }

    public onInventory() {
        for (const [id, running] of this.mapToggledItems)
            if (!this.findItem(id)) this.setItemToggled(id, running, false);

        this.publishEvent("inventory");
    }

    public onSkillReuse(id: number, reuse: number) {
        if (reuse > 0) this.reuse.set(id, performance.now() + reuse);
        else this.reuse.delete(id);
    }

    public onSkillConfirmed(id: number) { if (this.pendingSkill === id) this.clearPendingSkill(); }

    public onActionFailed() { if (this.pendingSkill) this.failPendingSkill(); }

    public onSkillRefused(id: number) { if (this.pendingSkill === id) this.failPendingSkill(); }

    public setState(key: string, value: unknown) { this.mapState.set(key, value); }

    public publishEvent(event: string, payload?: unknown, cancelCast = true) {
        if (this.armed?.plugin.stopOn?.includes(event)) this.stop(cancelCast);

        for (const running of this.running.values())
            if (running.ready && (running.plugin.events?.includes(event) || event === "inventory" && this.armed === running))
                this.publish(event, running, payload);
    }

    public onSystemMessage(message: PluginSystemMessage_T) {
        for (const running of this.running.values())
            if (running.ready && running.plugin.systemMessages?.includes(message.id)) this.publish("systemMessage", running, message);
    }

    protected canAct() {
        const player = this.network.actors.objects.get(this.network.getUserId());

        return this.network.isInWorld() && !this.network.isPlayingReplay() && !!player && !player.isDead;
    }

    protected hasConflict(plugin: InstalledPlugin_T["plugin"], plugins: readonly InstalledPlugin_T[]) {
        return plugin.kind === "script" && plugins.some(({ plugin: other, enabled }) => enabled && other.kind === "script" && (!!plugin.shortcut && other.shortcut === plugin.shortcut || !!plugin.items?.some(id => other.items?.includes(id))));
    }

    protected findItem(id: number) {
        for (const item of this.network.items.inventory.values())
            if (item.itemId === id) return item;

        return null;
    }

    protected setItemToggled(id: number, running: RunningPlugin_T, enabled: boolean) {
        const strings = this.network.ui.getStrings(), message = enabled ? SystemMessage_T.UseOfS1WillBeAuto : SystemMessage_T.AutoUseOfS1Cancelled;

        if (enabled) this.mapToggledItems.set(id, running);
        else this.mapToggledItems.delete(id);

        this.network.community.showSystemMessage(message, strings.systemMessages[message].replace("$s1", strings.itemNames[id]));
        this.publish("itemToggle", running, { id, enabled });
        this.onShortcutsChange?.();
    }

    protected save(plugins: InstalledPlugin_T[]) {
        savePlugins(plugins);
        this.arrPlugins = plugins;
    }

    protected start(plugin: ScriptPlugin_T) {
        let worker: PluginWorker;
        try {
            worker = new PluginWorker(plugin.source, message => this.receive(running, message));
        } catch (error) {
            this.onError?.(`${plugin.name}: ${error instanceof Error ? error.message : String(error)}`);
            return;
        }

        const running: RunningPlugin_T = { plugin, worker, ready: false, sequence: 0, activation: 0, timeout: 0, timer: 0 };
        this.running.set(plugin.id, running);
        running.timeout = window.setTimeout(() => this.fail(running, "Plugin startup timed out"), SKILL_TIMEOUT);
    }

    protected close(id: string) {
        const running = this.running.get(id);

        if (!running) return;
        if (this.armed === running) this.stop();

        window.clearTimeout(running.timeout);
        running.worker.close();
        this.running.delete(id);

        for (const [item, owner] of this.mapToggledItems)
            if (owner === running) this.mapToggledItems.delete(item);
        this.onShortcutsChange?.();
    }

    protected fail(running: RunningPlugin_T, error: string) {
        this.close(running.plugin.id);
        this.onError?.(`${running.plugin.name}: ${error.slice(0, 200)}`);
    }

    protected isReady(id: number) {
        const skill = this.network.items.skills.get(id);

        return !!skill && !skill.isPassive && (this.reuse.get(id) ?? 0) <= performance.now() && this.network.combat.canUsePluginSkill(id);
    }

    protected publish(event: string, running: RunningPlugin_T, payload?: unknown) {
        const { plugin } = running;
        const armed = this.armed === running, pendingSkill = armed ? this.pendingSkill : 0;
        const skills = plugin.skills ?? [], items = plugin.items ?? [], now = performance.now();
        const strings = this.network.ui.getStrings();
        const rightHand = this.network.items.getEquippedItem(Paperdoll_T.PAPERDOLL_RHAND) ?? this.network.items.getEquippedItem(Paperdoll_T.PAPERDOLL_LRHAND);
        const leftHand = this.network.items.getEquippedItem(Paperdoll_T.PAPERDOLL_LHAND);
        const state = {
            ...Object.fromEntries(this.mapState),
            armed,
            pendingSkill,
            knownSkills: skills.filter(id => this.network.items.skills.has(id)),
            readySkills: armed && !pendingSkill ? skills.filter(id => this.isReady(id)) : [],
            skillReuse: Object.fromEntries(skills.map(id => [id, Math.max(0, (this.reuse.get(id) ?? 0) - now)])),
            equipment: { rightHand, leftHand },
            toggledItems: items.filter(id => this.mapToggledItems.get(id) === running),
            items: Object.fromEntries(items.map(id => [id, { count: this.findItem(id)?.count ?? 0, grade: CrystalGrade_T[strings.itemInfos[id]?.crystalType] }]))
        };

        running.worker.send({ event, state, payload, sequence: ++running.sequence, activation: running.activation });
    }

    protected receive(running: RunningPlugin_T, message: any) {
        if (this.running.get(running.plugin.id) !== running || !message) return;

        if (typeof message.error === "string") {
            this.fail(running, message.error);
            return;
        }
        if (message.ready === true && !running.ready) {
            window.clearTimeout(running.timeout);
            if (JSON.stringify(parsePlugin({ kind: "script", ...message.manifest, source: running.plugin.source })) !== JSON.stringify(running.plugin)) {
                this.fail(running, "main() returned a different definition than at import; import the plugin again");
                return;
            }
            running.ready = true;
            this.publish("ready", running);
            return;
        }
        if (!running.ready) return;

        const armed = this.armed === running && message.activation === running.activation;

        if (armed && typeof message.wakeAfter === "number" && Number.isFinite(message.wakeAfter)) {
            window.clearTimeout(running.timer);
            running.timer = window.setTimeout(() => {
                running.timer = 0;
                if (this.armed === running) this.publish("timer", running);
            }, Math.max(16, Math.min(60000, message.wakeAfter)));
        }

        if (message.sequence !== running.sequence) {
            if (armed && message.event === "systemMessage" && typeof message.action?.stop === "string")
                this.runAction(running, message.action, true);
            return;
        }

        if (message.action) this.runAction(running, message.action, armed);
    }

    protected runAction(running: RunningPlugin_T, action: PluginAction_T, armed: boolean) {
        if (typeof action.item === "number") {
            const item = this.findItem(action.item);

            if (item && this.mapToggledItems.get(action.item) === running && this.canAct()) this.network.session.game.useItem(item.objectId, false);
        }

        if (!armed) return;

        if (typeof action.stop === "number" && Number.isSafeInteger(action.stop) && action.stop >= 0) {
            this.stop(action.cancelCast !== false);
            this.network.community.showSystemMessage(action.stop);
            return;
        }
        if (typeof action.stop === "string") {
            this.stop(action.cancelCast !== false, action.stop.slice(0, 120).trim());
            return;
        }

        const id = action.skill;

        if (typeof id !== "number" || !running.plugin.skills?.includes(id) || this.pendingSkill || !this.canAct() || !this.isReady(id)) return;

        this.pendingSkill = id;
        this.skillTimeout = window.setTimeout(() => this.failPendingSkill(), SKILL_TIMEOUT);
        this.network.combat.requestPluginSkill(id, this.activationOwner);
    }

    protected failPendingSkill() {
        const id = this.pendingSkill;

        this.clearPendingSkill();
        this.network.combat.failPluginSkill(this.activationOwner);
        if (this.armed) this.publish("skillFailed", this.armed, { id });
    }

    protected clearPendingSkill() {
        window.clearTimeout(this.skillTimeout);
        this.pendingSkill = this.skillTimeout = 0;
    }
}

export default PluginHost;
