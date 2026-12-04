import { IEngineComponent } from "../game/components";
import type GameManager from "../game/game-manager";
import { Object3D, Vector3 } from "three";
import { randInt } from "three/src/math/MathUtils";
import type AmbientSoundComponent from "./components/ambient-sound-component";
import fetchAsset from "../assets/asset-source";
import MusicSource from "./music-source";
import type { ALAudioConfig_T, BackgroundAudio_T } from "../assets/unreal/conf-files/un-conf-system";

const replaceBytes = new Uint8Array("OggS".split("").map(x => x.charCodeAt(0)));
const AL_SOURCE_RADIUS_FALLBACK = 10; // ALAudioSubsystem::PlaySound uses 10 when Radius is zero.
const AL_MAX_RADIUS_MULTIPLIER = 50; // Core.dll GAudioMaxRadiusMultiplier.
const AMBIENT_CELL_SIZE = 4096;
const arrNoAmbientSounds: AmbientSoundComponent[] = [];
const tmpPosition = new Vector3();

function getAmbientCellKey(x: number, y: number): number { return (x + 32768) * 65536 + (y + 32768); }
function getActorGain(volume: number, distance: number, range: number): number {
    return Math.min(Math.max(volume * (1 - distance / range), 0), 1);
}

type AmbientInfo_T = {
    dataUri: string | Uint8Array | Blob,
    soundName: string,
    position: [number, number, number],
    volume: number,
    pitch: number,
    refDistance: number,
    maxDistance: number,
    looping: boolean
};

type ChannelNodes_T = { gain: GainNode, panner: PannerNode, owner: Object3D, offset: Vector3, volume: number, actorRange: number, gainValue: number, position: Vector3 };
type AmbientStereo_T = { splitter: ChannelSplitterNode, left: GainNode, right: GainNode, merger: ChannelMergerNode, offset: Vector3, axis: Vector3, refDistance: number, maxDistance: number, rollOff: number, leftGain: number, rightGain: number };

function updateChannelGain(nodes: ChannelNodes_T, value: number): void {
    const gain = Math.fround(value);
    if (nodes.gainValue === gain) return;

    nodes.gain.gain.value = value;
    nodes.gainValue = gain;
}

function updateChannelPosition(nodes: ChannelNodes_T, x: number, y: number, z: number): void {
    const position = nodes.position, panner = nodes.panner;
    const px = Math.fround(-x), py = Math.fround(y), pz = Math.fround(z);

    if (position.x !== px) { panner.positionX.value = -x; position.x = px; }
    if (position.y !== py) { panner.positionY.value = y; position.y = py; }
    if (position.z !== pz) { panner.positionZ.value = z; position.z = pz; }
}

type AmbientChannel_T = {
    source?: AudioBufferSourceNode,
    nodes?: ChannelNodes_T,
    stereo?: AmbientStereo_T,
    priority: number,
    isAudible: boolean,
    info: AmbientInfo_T
};

type AmbientCandidate_T = { component: AmbientSoundComponent, priority: number };
type VoiceRequest_T = { path: string, isStream: boolean, id: number };
type MusicBuffer_T = { path: string, pending: Promise<Blob | null> };
type SoundData_T = string | Uint8Array | Blob;

export class AudioManager implements IEngineComponent<GameManager> {
    protected readonly musicFiles: Record<number, string[]> = {};
    protected audioContext: AudioContext;
    protected masterGain: GainNode;
    protected backgroundMusicGainNode: GainNode;
    protected backgroundSoundGainNode: GainNode;
    protected combatGainNode: GainNode;
    protected backgroundAudio: BackgroundAudio_T = "notices";
    protected readonly combatSoundObjects = new WeakSet<Object3D>();
    protected readonly activeOneShotSounds = new WeakMap<Object3D, Map<string, number>>();
    protected soundscapeGainNode: GainNode;
    protected musicGainNode: GainNode;
    protected ambientGainNode: GainNode;
    protected effectsGainNode: GainNode;
    protected wavVoiceGainNode: GainNode;
    protected oggVoiceGainNode: GainNode;
    protected unlocked = false;
    protected pendingUnlock: Promise<void> = null;
    protected currentSource?: MusicSource;
    protected currentGain?: GainNode;
    protected musicSources = new Map<MusicSource, GainNode>();
    protected readonly preparedMusicSources = new Set<MusicSource>();
    protected currentIndex?: number | string;
    protected playingIndex?: number | string;
    protected voiceSource: AudioBufferSourceNode = null;
    protected voicePlayId = 0;
    protected requestedVoice: VoiceRequest_T = null;
    protected voiceGain: GainNode = null;
    protected wavVoiceSources = new Set<AudioBufferSourceNode>();
    protected oggVoiceSources = new Set<AudioBufferSourceNode>();
    protected voiceIsStream = false;
    protected currentIsLooped = false;
    protected nextBuffer?: MusicSource;
    protected cacheMusicBuffer: MusicBuffer_T = null;
    protected nextMusicTrackTime?: number;
    protected nextMusicPlayId?: number;
    protected fadeEndTime?: number;
    protected lastTime = 0;
    protected prevTime = 0;
    protected underwaterSoundUri: string = null;
    protected underwaterSource: AudioBufferSourceNode = null;
    protected underwaterGain: GainNode = null;
    protected underwaterPlayId = 0;
    protected isUnderwater = false;
    protected alAudio: ALAudioConfig_T = null;
    protected readonly listenerPosition = new Vector3();

    protected currentPlayId = 0;

    protected gameManager: GameManager;
    public setParent(parent: GameManager): this { this.gameManager = parent; return this; }
    public getParent(): GameManager { return this.gameManager; }

    public constructor() {
        this.audioContext = new AudioContext();

        this.masterGain = this.audioContext.createGain();
        this.masterGain.connect(this.audioContext.destination);
        this.masterGain.gain.value = 1;

        this.backgroundMusicGainNode = this.audioContext.createGain();
        this.backgroundMusicGainNode.connect(this.masterGain);
        this.backgroundSoundGainNode = this.audioContext.createGain();
        this.backgroundSoundGainNode.connect(this.masterGain);
        this.combatGainNode = this.audioContext.createGain();
        this.combatGainNode.connect(this.masterGain);
        this.combatGainNode.gain.value = 0.3;

        this.soundscapeGainNode = this.audioContext.createGain();
        this.soundscapeGainNode.connect(this.backgroundMusicGainNode);
        this.soundscapeGainNode.gain.value = 1;

        this.musicGainNode = this.audioContext.createGain();
        this.musicGainNode.connect(this.soundscapeGainNode);
        this.musicGainNode.gain.value = 0.1;

        this.ambientGainNode = this.audioContext.createGain();
        this.ambientGainNode.connect(this.backgroundSoundGainNode);
        this.ambientGainNode.gain.value = 0.3;

        this.effectsGainNode = this.audioContext.createGain();
        this.effectsGainNode.connect(this.backgroundSoundGainNode);
        this.effectsGainNode.gain.value = 0.3;

        this.wavVoiceGainNode = this.audioContext.createGain();
        this.wavVoiceGainNode.connect(this.backgroundSoundGainNode);
        this.wavVoiceGainNode.gain.value = 0.3;

        this.oggVoiceGainNode = this.audioContext.createGain();
        this.oggVoiceGainNode.connect(this.backgroundSoundGainNode);
        this.oggVoiceGainNode.gain.value = 0.3;

        const updateBackground = () => this.updateBackgroundAudio();

        document.addEventListener("visibilitychange", updateBackground);
        window.addEventListener("focus", updateBackground);
        window.addEventListener("blur", updateBackground);
        this.updateBackgroundAudio();
        this.setupUnlock();
    }

    public getBackgroundAudio(): BackgroundAudio_T { return this.backgroundAudio; }
    public setBackgroundAudio(value: BackgroundAudio_T): void {
        if (!["all", "combat", "notices", "none"].includes(value)) throw new Error(`Invalid background audio '${value}'.`);

        this.backgroundAudio = value;
        this.updateBackgroundAudio();
    }

    protected updateBackgroundAudio(): void {
        const active = !document.hidden && document.hasFocus();

        this.masterGain.gain.value = active || this.backgroundAudio !== "none" ? 1 : 0;
        this.backgroundMusicGainNode.gain.value = active || this.backgroundAudio === "all" ? 1 : 0;
        this.backgroundSoundGainNode.gain.value = active || this.backgroundAudio === "all" || this.backgroundAudio === "notices" ? 1 : 0;
    }

    public markCombatSounds(object: Object3D): void { object.traverse(child => this.combatSoundObjects.add(child)); }
    public hasCombatSounds(object: Object3D): boolean { return this.combatSoundObjects.has(object); }

    public setSubsystemConfig(config: ALAudioConfig_T) { this.alAudio = config; }

    public getMusicVolume(): number { return this.musicGainNode.gain.value; }
    public setMusicVolume(v: number) { this.musicGainNode.gain.value = v; }

    public getSoundVolume(): number { return this.effectsGainNode.gain.value; }
    public setSoundVolume(v: number) { this.setAmbientVolume(v); }

    public getAmbientVolume(): number { return this.ambientGainNode.gain.value; }
    public setAmbientVolume(v: number) {
        this.ambientGainNode.gain.value = v;
        this.effectsGainNode.gain.value = v;
        this.combatGainNode.gain.value = v;
    }

    public getWavVoiceVolume(): number { return this.wavVoiceGainNode.gain.value; }
    public setWavVoiceVolume(v: number) { this.wavVoiceGainNode.gain.value = v; }
    public getOggVoiceVolume(): number { return this.oggVoiceGainNode.gain.value; }
    public setOggVoiceVolume(v: number) { this.oggVoiceGainNode.gain.value = v; }

    public setMusicInfo(musicAssets: Record<number, string[]>) {
        Object.assign(this.musicFiles, musicAssets);
    }

    public setUnderwaterLoopSound(dataUri: string): void {
        if (this.underwaterSoundUri === dataUri) return;

        this.stopUnderwaterLoop();
        this.underwaterSoundUri = dataUri;

        if (this.isUnderwater) this.startUnderwaterLoop(++this.underwaterPlayId);
    }

    public setUnderwater(isUnderwater: boolean): void {
        if (this.isUnderwater === isUnderwater) return;

        this.isUnderwater = isUnderwater;

        const now = this.audioContext.currentTime;
        const gain = this.soundscapeGainNode.gain;

        gain.cancelScheduledValues(now);
        gain.setValueAtTime(gain.value, now);
        gain.linearRampToValueAtTime(isUnderwater ? 0 : 1, now + 0.15);

        if (isUnderwater) {
            if (this.underwaterSoundUri) this.startUnderwaterLoop(++this.underwaterPlayId);
        } else {
            this.stopUnderwaterLoop();
        }
    }

    protected async startUnderwaterLoop(playId: number): Promise<void> {
        const dataUri = this.underwaterSoundUri;

        const pendingBuffer = this.loadAmbientBuffer(dataUri);
        await this.ensureUnlocked();

        const buffer = await pendingBuffer;

        if (!buffer || !this.isUnderwater || dataUri !== this.underwaterSoundUri || playId !== this.underwaterPlayId) return;

        this.stopUnderwaterSource();

        const source = this.audioContext.createBufferSource();
        const gain = this.audioContext.createGain();

        source.buffer = buffer;
        source.loop = true;
        source.connect(gain);
        gain.connect(this.effectsGainNode);
        source.start(0);

        this.underwaterSource = source;
        this.underwaterGain = gain;
    }

    protected stopUnderwaterLoop(): void {
        this.underwaterPlayId++;
        this.stopUnderwaterSource();
    }

    protected stopUnderwaterSource(): void {
        if (this.underwaterSource) {
            try { this.underwaterSource.stop(); } catch { }
            this.underwaterSource.disconnect();
            this.underwaterSource.buffer = null;
            this.underwaterSource = null;
        }

        if (this.underwaterGain) {
            this.underwaterGain.disconnect();
            this.underwaterGain = null;
        }
    }

    public async playMusic(index: number | string, isLooped: boolean = false, isForced: boolean = false, currentTime?: number) {
        if (this.getMusicVolume() === 0) return;

        const time = currentTime ?? this.lastTime;

        if (this.playingIndex === index && (this.currentSource || this.nextMusicTrackTime !== undefined)) {
            this.currentIndex = index;
            this.currentIsLooped = isLooped;
            if (this.currentSource) {
                this.currentSource.element.loop = typeof index === "string" && isLooped;
                if (this.currentSource.element.loop) {
                    this.disposePreparedMusic();
                    this.nextBuffer = undefined;
                }
            }
            return;
        }

        if (!isForced && this.playingIndex !== undefined && (this.currentSource || this.nextMusicTrackTime !== undefined)) {
            // console.log(`[Music] Queuing track ${index} (not forced)`);
            this.currentIndex = index;
            this.currentIsLooped = isLooped;
            if (this.currentSource) this.currentSource.element.loop = false;
            this.preloadNext(index);
            return;
        }

        const playId = ++this.currentPlayId;
        // console.log(`[Music] playMusic index=${index} forced=${isForced} playId=${playId}`);

        await this.ensureUnlocked();
        if (this.currentPlayId !== playId) return;

        const wasPlaying = !!this.currentSource || (this.fadeEndTime !== undefined && time < this.fadeEndTime);

        await this.stopMusicInternal(time);

        this.currentIndex = index;
        this.playingIndex = index;
        this.currentIsLooped = isLooped;

        if (wasPlaying && isForced) {
            // console.log(`[Music] Fading out old track, scheduling ${index} in 500ms...`);
            this.nextMusicTrackTime = time + 500;
            this.nextMusicPlayId = playId;
            this.preloadNext(index);
            return;
        }

        const buffer = await this.fetchRandomBuffer(index);
        if (this.currentPlayId !== playId || !buffer) return;

        await this.playBuffer(buffer);
        if (this.currentPlayId === playId && this.currentIndex === index && typeof index === "number") this.preloadNext(index);
    }

    public async stopMusic(incrementPlayId = true, currentTime?: number) {
        if (incrementPlayId) {
            this.currentPlayId++;
        }
        this.cacheMusicBuffer = null;
        await this.stopMusicInternal(currentTime ?? this.lastTime);
    }

    protected async stopMusicInternal(currentTime: number) {
        this.disposePreparedMusic();
        this.nextMusicTrackTime = undefined;
        this.nextMusicPlayId = undefined;
        this.currentIndex = undefined;
        this.playingIndex = undefined;
        this.currentIsLooped = false;
        this.nextBuffer = undefined;

        if (this.currentSource) {
            const source = this.currentSource;
            const gain = this.currentGain;

            this.currentSource = undefined;
            this.currentGain = undefined;

            if (gain) {
                const now = this.audioContext.currentTime;
                this.fadeEndTime = currentTime + 500;

                gain.gain.setValueAtTime(gain.gain.value, now);
                gain.gain.linearRampToValueAtTime(0, now + 0.5);

                try {
                    source.stop(now + 0.5);
                } catch (e) {
                    console.warn("[Music] Failed to schedule source stop", e);
                    try { source.stop(); } catch { }
                }

            } else {
                try { source.stop(); } catch { }
                try { source.disconnect(); } catch { }
            }
        }
    }

    public cancelMusic() {
        this.disposePreparedMusic();
        this.cacheMusicBuffer = null;
        this.currentPlayId++;
        this.currentIndex = undefined;
        this.playingIndex = undefined;
        this.currentIsLooped = false;
        this.nextBuffer = undefined;
        this.nextMusicTrackTime = undefined;
        this.nextMusicPlayId = undefined;
        this.fadeEndTime = undefined;

        for (const [source, gain] of this.musicSources) {
            source.stop();
            source.disconnect();
            gain.disconnect();
        }
        this.musicSources.clear();
        this.currentSource = undefined;
        this.currentGain = undefined;
    }

    public letTrackFinish() {
        if (this.currentSource) this.currentSource.element.loop = false;
        this.disposePreparedMusic();
        this.cacheMusicBuffer = null;
        this.currentPlayId++;
        this.currentIndex = undefined;
        this.currentIsLooped = false;
        this.nextBuffer = undefined;
    }

    protected async playBuffer(source: MusicSource) {
        if (source.isDisposed || source.hasStarted) throw new Error(`Invalid prepared music source.`);
        if (this.nextBuffer === source) this.nextBuffer = undefined;
        source.element.loop = typeof this.currentIndex === "string" && this.currentIsLooped;

        const gain = this.audioContext.createGain();
        gain.connect(this.musicGainNode);
        source.connect(gain);

        this.musicSources.set(source, gain);
        const onended = source.onended;
        source.onended = () => {
            source.disconnect();
            gain.disconnect();
            this.musicSources.delete(source);
            if (onended) onended();
            if (this.currentSource === source) this.handleTrackEnd(this.lastTime);
        };

        this.currentSource = source;
        this.currentGain = gain;
        this.fadeEndTime = undefined;
        await source.start();
    }

    protected async handleTrackEnd(endTime: number) {
        this.currentSource = undefined;
        this.currentGain = undefined;

        if (typeof this.currentIndex === "string" && !this.currentIsLooped) this.currentIndex = undefined; // ALineagePlayerController::Tick 0x867ed2 clears the server music request.

        if (this.currentIndex === undefined) {
            this.cacheMusicBuffer = null;
            this.playingIndex = undefined;
            return;
        }

        const waitTime = this.currentIsLooped ? 0 : 10000;
        // if (waitTime > 0) console.log(`[Music] Track finished. Waiting ${waitTime / 1000}s before next track...`);

        this.nextMusicTrackTime = endTime + waitTime;
        this.nextMusicPlayId = this.currentPlayId;
    }

    public async update(currentTime: number) {
        this.prevTime = this.lastTime;
        this.lastTime = currentTime;

        for (const nodes of this.arrActorChannels) { // ALAudio.dll UALAudioSubsystem::Update 0x1000d1ea..0x1000d217
            nodes.owner.getWorldPosition(tmpPosition).add(nodes.offset);
            updateChannelPosition(nodes, tmpPosition.x, tmpPosition.y, tmpPosition.z);
            if (nodes.actorRange > 0) {
                const distance = tmpPosition.distanceTo(this.listenerPosition);
                updateChannelGain(nodes, getActorGain(nodes.volume, distance, nodes.actorRange));
            }
        }

        if (this.requestedVoice && !this.gameManager.isWorldLoading()) {
            const request = this.requestedVoice;

            this.requestedVoice = null;
            void this.playRequestedVoice(request.path, request.isStream, request.id);
        }

        if (this.nextMusicTrackTime !== undefined && currentTime >= this.nextMusicTrackTime) {
            const playId = this.nextMusicPlayId;
            this.nextMusicTrackTime = undefined;
            this.nextMusicPlayId = undefined;

            if (playId !== undefined && this.currentPlayId !== playId) return;

            let buffer = this.nextBuffer;
            const targetIndex = this.currentIndex;

            if (!buffer && targetIndex !== undefined) {
                buffer = await this.fetchRandomBuffer(targetIndex);
            }

            if (buffer && targetIndex !== undefined && (playId === undefined || this.currentPlayId === playId)) {
                await this.playBuffer(buffer);
                if ((playId === undefined || this.currentPlayId === playId) && this.currentIndex === targetIndex && typeof targetIndex === "number") this.preloadNext(targetIndex);
            }
        }
    }

    protected async preloadNext(index: number | string) {
        const playId = this.currentPlayId;
        const buffer = await this.fetchRandomBuffer(index);

        if (this.currentPlayId === playId && this.currentIndex === index) {
            this.disposeMusicSource(this.nextBuffer);
            this.nextBuffer = buffer;
        } else this.disposeMusicSource(buffer);
    }

    protected disposeMusicSource(source: MusicSource): void {
        if (!source) return;
        this.preparedMusicSources.delete(source);
        source.dispose();
    }

    protected disposePreparedMusic(): void {
        for (const source of this.preparedMusicSources)
            if (!source.hasStarted) this.disposeMusicSource(source);
    }

    protected async loadStream(path: string): Promise<AudioBuffer | null> {
        const data = await this.loadStreamData(path);
        return data ? this.audioContext.decodeAudioData(data) : null;
    }

    protected async loadStreamData(path: string): Promise<ArrayBuffer | null> {
        const res = await fetchAsset(path);

        if (res.status === 404) {
            console.warn(`Audio '${path}': ${res.statusText}.`);
            return null;
        }
        if (!res.ok) throw new Error(`Audio '${path}': ${res.statusText}.`);

        const rawBuffer = await res.arrayBuffer();
        const binary = new Uint8Array(rawBuffer);

        binary.set(replaceBytes, 0); // patch the "encrypted" l2 oggs

        return binary.buffer;
    }

    public async playVoice(path: string): Promise<void> { this.requestedVoice = { path, isStream: true, id: ++this.voicePlayId }; }
    public async playInterfaceVoice(path: string): Promise<void> { this.requestedVoice = { path, isStream: false, id: ++this.voicePlayId }; }

    public stopAllVoice(isStream: boolean) {
        if (this.requestedVoice?.isStream === isStream) {
            ++this.voicePlayId;
            this.requestedVoice = null;
        } else if (!this.requestedVoice && this.voiceIsStream === isStream) ++this.voicePlayId;

        for (const source of isStream ? this.oggVoiceSources : this.wavVoiceSources) {
            source.stop();
            if (this.voiceSource === source) {
                this.voiceSource = null;
                this.voiceGain = null;
            }
        }
    }

    protected async playRequestedVoice(path: string, isStream: boolean, request: number): Promise<void> {
        // ALineagePlayerController::Tick 0x10597BEA drops mode2 while OGG plays.
        if (!isStream && this.oggVoiceSources.size) return;
        const sources = isStream ? this.oggVoiceSources : this.wavVoiceSources;

        this.voiceIsStream = isStream;

        if (this.voiceSource) {
            const now = this.audioContext.currentTime;

            this.voiceGain.gain.setValueAtTime(this.voiceGain.gain.value, now);
            this.voiceGain.gain.linearRampToValueAtTime(0, now + 1);
            this.voiceSource.stop(now + 1);
            this.voiceSource = null;
            this.voiceGain = null;
        }
        const output = isStream ? this.oggVoiceGainNode : this.wavVoiceGainNode;

        if (output.gain.value === 0) return;

        const pending = isStream ? this.loadStream(path) : this.loadVoiceSound(path);

        await this.ensureUnlocked();
        const buffer = await pending;

        if (request !== this.voicePlayId || !buffer) return;

        const source = this.audioContext.createBufferSource();
        const gain = this.audioContext.createGain();

        source.buffer = buffer;
        source.connect(gain);
        gain.connect(output);
        source.onended = () => {
            source.disconnect();
            gain.disconnect();
            sources.delete(source);
            if (this.voiceSource === source) {
                this.voiceSource = null;
                this.voiceGain = null;
            }
        };
        this.voiceSource = source;
        this.voiceGain = gain;
        sources.add(source);
        source.start();
    }

    protected async loadVoiceSound(path: string): Promise<AudioBuffer> {
        const uri = await this.gameManager.getComponent("asset").loadSound(path);

        return this.loadAmbientBuffer(uri, "voice");
    }

    protected async readMusicBuffer(path: string): Promise<Blob | null> {
        const data = await this.loadStreamData(path);
        return data ? new Blob([data], { type: "audio/ogg" }) : null;
    }

    protected async loadMusicBuffer(path: string): Promise<Blob | null> {
        if (this.cacheMusicBuffer?.path === path) return this.cacheMusicBuffer.pending;

        const pending = this.readMusicBuffer(path);
        const entry = { path, pending };
        this.cacheMusicBuffer = entry;

        try {
            const buffer = await entry.pending;
            if (!buffer && this.cacheMusicBuffer === entry) this.cacheMusicBuffer = null;
            return buffer;
        } catch (error) {
            if (this.cacheMusicBuffer === entry) this.cacheMusicBuffer = null;
            throw error;
        }
    }

    protected async loadMusicSource(path: string): Promise<MusicSource | null> {
        const playId = this.currentPlayId, buffer = await this.loadMusicBuffer(path);
        if (!buffer || playId !== this.currentPlayId) return null;

        const source = new MusicSource(this.audioContext, path, buffer);
        this.preparedMusicSources.add(source);
        source.onended = () => {
            this.preparedMusicSources.delete(source);
            if (this.nextBuffer === source) this.nextBuffer = undefined;
            if (source.error && playId === this.currentPlayId && this.cacheMusicBuffer?.path === path) this.cacheMusicBuffer = null;
        };
        try {
            const ready = await source.ready;
            if (!ready || playId !== this.currentPlayId) {
                this.disposeMusicSource(source);
                return null;
            }
            return source;
        } catch (error) {
            this.disposeMusicSource(source);
            throw error;
        }
    }

    protected async fetchRandomBuffer(index: number | string): Promise<MusicSource | null> {
        if (typeof index === "string") return this.loadMusicSource(index);
        if (!(index in this.musicFiles)) return null;

        const files = this.musicFiles[index];
        const rand = randInt(0, files.length - 1);
        const path = files[rand];

        try {
            return await this.loadMusicSource(path);
        } catch (e) {
            console.error(`Audio fetch/decode error: ${path}`, e);
            return null;
        }
    }

    protected setupUnlock() {
        const unlock = async () => {
            if (this.unlocked) return;
            try {
                await this.audioContext.resume();
            } finally {
                this.unlocked = true;
                window.removeEventListener("pointerdown", unlock);
                window.removeEventListener("keydown", unlock);
            }
        };
        window.addEventListener("pointerdown", unlock);
        window.addEventListener("keydown", unlock);
    }

    protected async ensureUnlocked() {
        if (this.unlocked) return;

        const activation = navigator.userActivation;
        if (this.pendingUnlock && activation && !activation.hasBeenActive && this.audioContext.state === "suspended") {
            await this.pendingUnlock;
            return;
        }

        const resume = this.audioContext.resume();
        if (!this.pendingUnlock) this.pendingUnlock = resume;
        try {
            await resume;
            this.unlocked = true;
        } finally {
            if (this.pendingUnlock === resume) this.pendingUnlock = null;
        }
    }

    protected readonly activeAmbientSounds = new Map<string, AmbientChannel_T>();
    protected readonly mutedAmbientSounds = new Set<string>();
    protected readonly arrChannelNodes: ChannelNodes_T[] = [];
    protected readonly arrActorChannels: ChannelNodes_T[] = [];
    protected readonly ambientSounds = new Set<AmbientSoundComponent>();
    protected readonly cacheAmbientCells = new Map<number, AmbientSoundComponent[]>();
    protected isAmbientGridDirty = true;
    protected readonly ambientCandidates: AmbientCandidate_T[] = [];
    protected readonly ambientPosition = new Vector3();
    protected readonly ambientPanAxis = new Vector3(0, 1, 0);
    protected readonly ambientBufferCache = new Map<string, AudioBuffer>();
    protected readonly ambientSlotAnchors = new Map<string, number>();
    protected readonly pendingAmbientBuffers = new Map<string, Promise<AudioBuffer | null>>();
    protected readonly cacheSoundBuffers = new WeakMap<Uint8Array | Blob, Promise<AudioBuffer | null>>();
    protected readonly cacheDecodedSoundBuffers = new WeakMap<Uint8Array | Blob, AudioBuffer>();

    public registerAmbientSound(component: AmbientSoundComponent): void {
        component.info.maxDistance = component.info.refDistance * 50; // Core.dll 0x101cdf80; normalize older decoded sectors too.
        this.ambientSounds.add(component);
        this.isAmbientGridDirty = true;
    }

    public unregisterAmbientSound(component: AmbientSoundComponent): void {
        this.ambientSounds.delete(component);
        this.mutedAmbientSounds.delete(component.info.uuid);
        this.isAmbientGridDirty = true;
        this.stopAmbientSound(component.info.uuid);
        this.ambientSlotAnchors.delete(component.info.uuid);
    }

    protected rebuildAmbientGrid(): void { // every emitter whose audible radius reaches a cell is listed there, in registration order
        this.cacheAmbientCells.clear();

        for (const component of this.ambientSounds) {
            const { position, maxDistance } = component.info;
            const minX = Math.floor((position[0] - maxDistance) / AMBIENT_CELL_SIZE), maxX = Math.floor((position[0] + maxDistance) / AMBIENT_CELL_SIZE);
            const minY = Math.floor((position[1] - maxDistance) / AMBIENT_CELL_SIZE), maxY = Math.floor((position[1] + maxDistance) / AMBIENT_CELL_SIZE);

            for (let x = minX; x <= maxX; x++) {
                for (let y = minY; y <= maxY; y++) {
                    const key = getAmbientCellKey(x, y);
                    let cell = this.cacheAmbientCells.get(key);

                    if (!cell) this.cacheAmbientCells.set(key, cell = []);

                    cell.push(component);
                }
            }
        }

        this.isAmbientGridDirty = false;
    }

    public updateAmbientSounds(currentTime: number, px: number, py: number, pz: number, vx: number, vy: number, vz: number, isSoundDay: boolean, isSoundNight: boolean, isSubmerged: boolean): void {
        this.ambientPosition.set(px, py, pz);

        if (this.gameManager.isWorldLoading()) {
            for (const id of this.activeAmbientSounds.keys()) this.stopAmbientSound(id);
            return;
        }

        const candidates = this.ambientCandidates;
        let maxPriority = -Infinity;

        candidates.length = 0;
        for (const entry of this.activeAmbientSounds.values()) entry.isAudible = false;

        if (this.isAmbientGridDirty) this.rebuildAmbientGrid();

        for (const component of this.cacheAmbientCells.get(getAmbientCellKey(Math.floor(px / AMBIENT_CELL_SIZE), Math.floor(py / AMBIENT_CELL_SIZE))) || arrNoAmbientSounds) {
            const info = component.info;

            if ((info.soundType === "water") !== isSubmerged) continue; // alaudio 0x1000ca0b: Always/Day/Night need dry, Water needs submerged
            if (info.soundType === "day" && !isSoundDay) continue;
            if (info.soundType === "night" && !isSoundNight) continue;

            const dx = info.position[0] - px;
            const dy = info.position[1] - py;
            const dz = info.position[2] - pz;
            const distSq = dx * dx + dy * dy + dz * dz;
            const maxDistSq = info.maxDistance * info.maxDistance;

            if (distSq > maxDistSq) continue;

            const viewDx = info.position[0] - vx, viewDy = info.position[1] - vy, viewDz = info.position[2] - vz;
            // ALAudio.dll SoundPriority 0x100098ec..0x10009935 uses GetViewTarget().Location.
            const priority = info.volume * this.alAudio.ambientVolume * Math.min(Math.max(1 - (viewDx * viewDx + viewDy * viewDy + viewDz * viewDz) / maxDistSq, 0.01), 1);

            const active = this.activeAmbientSounds.get(info.uuid);
            if (active) {
                active.priority = priority;
                active.isAudible = true;
                if (active.nodes) {
                    updateChannelGain(active.nodes, this.getAmbientGain(info.uuid, active.info));
                    this.updateNativeAmbientPan(active);
                }
                continue;
            }
            if (!info.looping && !this.rollAmbientTrigger(info.uuid, component.soundData, info.randomChance, currentTime)) continue;

            candidates.push({ component, priority });
            maxPriority = Math.max(maxPriority, priority);
        }

        // A playing ambient is never dropped for merely ranking below the newcomers
        for (const [id, entry] of this.activeAmbientSounds)
            if (!entry.isAudible) this.stopAmbientSound(id);

        if (this.activeAmbientSounds.size >= Math.min(this.alAudio.channels, 16)) { // ALAudio.dll 0x1000b878: ambient channel partition.
            let minPriority = Infinity;
            for (const entry of this.activeAmbientSounds.values()) minPriority = Math.min(minPriority, entry.priority);
            if (maxPriority <= minPriority) return;
        }

        candidates.sort((a, b) => b.priority - a.priority);

        for (const candidate of candidates) {
            const component = candidate.component;
            const info = component.info;
            const placed = this.playAmbientSound(info.uuid, info.soundName, component.soundData, info.position, info.volume * this.alAudio.ambientVolume, info.pitch, info.refDistance, info.maxDistance, info.looping, candidate.priority);

            if (!placed) break;
        }
    }

    // alaudio.dll 0x1000cb5f: a non-looping ambient is rerolled once per Sound->Duration slot counted from AmbientSoundStartTime, and enters the candidate list when appRand()%100 < AmbientRandom
    public rollAmbientTrigger(id: string, dataUri: string | Uint8Array | Blob, randomChance: number, currentTime: number): boolean {
        const buffer = typeof dataUri === "string" ? this.ambientBufferCache.get(dataUri) : this.cacheDecodedSoundBuffers.get(dataUri);

        if (!buffer) {
            this.loadAmbientBuffer(dataUri);
            return false;
        }

        const anchor = this.ambientSlotAnchors.get(id);
        if (anchor === undefined) {
            this.ambientSlotAnchors.set(id, currentTime);
            return randInt(0, 99) < randomChance;
        }

        const slotMs = buffer.duration * 1000;
        if (Math.floor((currentTime - anchor) / slotMs) <= Math.floor((this.prevTime - anchor) / slotMs)) return false;

        return randInt(0, 99) < randomChance;
    }

    public setAmbientPriority(id: string, priority: number) {
        const entry = this.activeAmbientSounds.get(id);

        if (entry) entry.priority = priority;
    }

    // alaudio.dll 0x1000cd77 breaks out of the sorted candidate loop the first time this returns 0
    public playAmbientSound(
        id: string,
        soundName: string,
        dataUri: string | Uint8Array | Blob,
        position: [number, number, number],
        volume: number,
        pitch: number,
        refDistance: number,
        maxDistance: number,
        looping: boolean,
        priority: number
    ): boolean {
        if (this.activeAmbientSounds.has(id)) return true;

        if (this.activeAmbientSounds.size >= Math.min(this.alAudio.channels, 16) && !this.stealAmbientChannel(priority)) return false;

        const entry: AmbientChannel_T = {
            priority,
            isAudible: false,
            info: { dataUri, soundName, position, volume, pitch, refDistance, maxDistance, looping }
        };

        this.activeAmbientSounds.set(id, entry);

        const buffer = typeof dataUri === "string" ? this.ambientBufferCache.get(dataUri) : this.cacheDecodedSoundBuffers.get(dataUri);
        if (buffer) this.startAmbientSource(id, buffer, entry);
        else this.startAmbientSoundAsync(id, entry);

        return true;
    }

    // PlaySound takes the lowest-priority voice still below the incoming priority
    protected stealAmbientChannel(priority: number): boolean {
        let victimId: string | undefined;
        let bestPriority = priority;

        for (const [id, entry] of this.activeAmbientSounds) {
            if (entry.priority >= bestPriority) continue;

            victimId = id;
            bestPriority = entry.priority;
        }

        if (victimId === undefined) return false;

        this.stopAmbientSound(victimId);

        return true;
    }

    protected async startAmbientSoundAsync(id: string, entry: AmbientChannel_T) {
        const pendingBuffer = this.loadAmbientBuffer(entry.info.dataUri);
        await this.ensureUnlocked();

        const buffer = await pendingBuffer;
        if (!buffer) {
            this.activeAmbientSounds.delete(id);
            return;
        }

        if (this.activeAmbientSounds.get(id) !== entry) return;

        this.startAmbientSource(id, buffer, entry);
    }

    protected async decodeAmbientBuffer(dataUri: string, soundType: string): Promise<AudioBuffer | null> {
        try {
            const res = await fetch(dataUri);
            const raw = await res.arrayBuffer();
            const buffer = await this.audioContext.decodeAudioData(raw);

            this.ambientBufferCache.set(dataUri, buffer);

            return buffer;
        } catch (e) {
            console.warn(`Failed to decode ${soundType} sound ${dataUri}`, e);
            return null;
        } finally {
            this.pendingAmbientBuffers.delete(dataUri);
        }
    }

    protected async loadAmbientBuffer(dataUri: string | Uint8Array | Blob, soundType: string = "ambient"): Promise<AudioBuffer | null> {
        if (typeof dataUri !== "string") return this.loadSoundBuffer(dataUri);

        const cached = this.ambientBufferCache.get(dataUri);
        if (cached) return cached;

        if (this.pendingAmbientBuffers.has(dataUri)) return this.pendingAmbientBuffers.get(dataUri)!;

        const pending = this.decodeAmbientBuffer(dataUri, soundType);

        this.pendingAmbientBuffers.set(dataUri, pending);

        return pending;
    }

    protected async decodeSoundBuffer(data: Uint8Array | Blob): Promise<AudioBuffer | null> {
        try {
            const buffer = await this.audioContext.decodeAudioData(data instanceof Blob ? await data.arrayBuffer() : data.slice().buffer);

            this.cacheDecodedSoundBuffers.set(data, buffer);

            return buffer;
        } catch (e) {
            this.cacheSoundBuffers.delete(data);
            console.warn(`Failed to decode one-shot sound`, e);
            return null;
        }
    }

    protected loadSoundBuffer(data: Uint8Array | Blob): Promise<AudioBuffer | null> {
        let pending = this.cacheSoundBuffers.get(data);

        if (pending) return pending;

        pending = this.decodeSoundBuffer(data);

        this.cacheSoundBuffers.set(data, pending);

        return pending;
    }

    protected acquireChannelNodes(output: AudioNode, volume: number, isAttenuated: boolean, x: number, y: number, z: number, refDistance: number, maxDistance: number): ChannelNodes_T {
        let nodes = this.arrChannelNodes.pop(); // a gain and panner per sound left thousands of nodes for every major GC to delete

        if (!nodes) {
            nodes = { gain: this.audioContext.createGain(), panner: this.audioContext.createPanner(), owner: null, offset: new Vector3(), volume: 0, actorRange: 0, gainValue: NaN, position: new Vector3(NaN, NaN, NaN) };
            nodes.panner.panningModel = "equalpower"; // hrtf convolution is too costly at 32 concurrent panners
            nodes.panner.distanceModel = "inverse";
        }

        const { gain, panner } = nodes;

        updateChannelGain(nodes, volume);
        if (!isAttenuated) {
            gain.connect(output);
            return nodes;
        }

        panner.refDistance = refDistance;
        panner.maxDistance = maxDistance;
        panner.rolloffFactor = this.alAudio.rollOff;
        updateChannelPosition(nodes, x, y, z);
        gain.connect(panner);
        panner.connect(output);

        return nodes;
    }

    protected releaseChannelNodes(nodes: ChannelNodes_T): void {
        nodes.gain.disconnect();
        nodes.panner.disconnect();
        this.arrChannelNodes.push(nodes);
    }

    public setAmbientSoundMuted(id: string, muted: boolean): void {
        if (muted) this.mutedAmbientSounds.add(id);
        else this.mutedAmbientSounds.delete(id);

        const entry = this.activeAmbientSounds.get(id);
        if (entry && entry.nodes) updateChannelGain(entry.nodes, this.getAmbientGain(id, entry.info));
    }

    public setAllAmbientSoundsMuted(muted: boolean): void {
        for (const component of this.ambientSounds) this.setAmbientSoundMuted(component.info.uuid, muted);
    }

    protected getAmbientGain(id: string, info: AmbientInfo_T): number {
        if (this.mutedAmbientSounds.has(id)) return 0;

        const dx = info.position[0] - this.ambientPosition.x, dy = info.position[1] - this.ambientPosition.y, dz = info.position[2] - this.ambientPosition.z;

        return Math.min(Math.max(info.volume * (1 - Math.sqrt(dx * dx + dy * dy + dz * dz) / info.maxDistance), 0), 1); // ALAudio.dll 0x1000db89..0x1000dc45, before OpenAL attenuation.
    }

    protected updateNativeAmbientPan(entry: AmbientChannel_T): void {
        const stereo = entry.stereo;
        if (!stereo) return;

        const info = entry.info;
        const dx = info.position[0] - this.ambientPosition.x;
        const dy = info.position[1] - this.ambientPosition.y;
        const dz = info.position[2] - this.ambientPosition.z;
        const axis = this.ambientPanAxis, rollOff = this.alAudio.rollOff;
        const offset = stereo.offset;
        if (offset.x === dx && offset.y === dy && offset.z === dz && stereo.axis.equals(axis) &&
            stereo.refDistance === info.refDistance && stereo.maxDistance === info.maxDistance && stereo.rollOff === rollOff) return;

        const distance = Math.hypot(dx, dy, dz);
        const lateral = distance ? Math.max(-1, Math.min(1, (dx * axis.x + dy * axis.y + dz * axis.z) / distance)) : 0;
        const leftShare = 0.5 - 0.4 * Math.sign(lateral) * Math.sqrt(Math.abs(lateral));
        const referenceDistance = Math.max(info.refDistance, 1);
        const clampedDistance = Math.max(referenceDistance, Math.min(distance, info.maxDistance));
        const distanceGain = referenceDistance / (referenceDistance + rollOff * (clampedDistance - referenceDistance));
        const left = distanceGain * Math.sqrt(leftShare), right = distanceGain * Math.sqrt(1 - leftShare);
        const leftGain = Math.fround(left), rightGain = Math.fround(right);

        if (stereo.leftGain !== leftGain) { stereo.left.gain.value = left; stereo.leftGain = leftGain; }
        if (stereo.rightGain !== rightGain) { stereo.right.gain.value = right; stereo.rightGain = rightGain; }

        offset.set(dx, dy, dz);
        stereo.axis.copy(axis);
        stereo.refDistance = info.refDistance;
        stereo.maxDistance = info.maxDistance;
        stereo.rollOff = rollOff;
    }

    protected startAmbientSource(id: string, buffer: AudioBuffer, entry: AmbientChannel_T) {
        const info = entry.info;
        const splitter = this.audioContext.createChannelSplitter(2);
        const nodes = this.acquireChannelNodes(splitter, this.getAmbientGain(id, info), false, info.position[0], info.position[1], info.position[2], info.refDistance, info.maxDistance);
        const left = this.audioContext.createGain();
        const right = this.audioContext.createGain();
        const merger = this.audioContext.createChannelMerger(2);
        splitter.connect(left, 0);
        splitter.connect(right, buffer.numberOfChannels > 1 ? 1 : 0);
        left.connect(merger, 0, 0);
        right.connect(merger, 0, 1);
        merger.connect(this.ambientGainNode);
        entry.stereo = { splitter, left, right, merger, offset: new Vector3(NaN, NaN, NaN), axis: new Vector3(), refDistance: NaN, maxDistance: NaN, rollOff: NaN, leftGain: NaN, rightGain: NaN };
        this.updateNativeAmbientPan(entry);

        const source = this.audioContext.createBufferSource();
        source.buffer = buffer;
        source.loop = info.looping;
        source.playbackRate.value = info.pitch;
        source.connect(nodes.gain);

        if (!info.looping) source.onended = () => {
            if (this.activeAmbientSounds.get(id) !== entry || entry.source !== source) return;

            this.stopAmbientSound(id);
        };

        entry.nodes = nodes;
        entry.source = source;

        source.start(0);
    }

    public async playInterfaceSound(path: string): Promise<void> {
        const uri = await this.gameManager.getComponent("asset").loadSound(path, false);

        if (uri === null) return; // UGameEngine::OnInterfacePlaySound 0x7470f7.

        await this.playOneShotSound(uri, [0, 0, 0], 1, 1, 0, 0, false); // Engine.dll OnInterfacePlaySound 0x74711b: SOUND_No3D, pitch 1.
    }

    public isPlaying(owner: Object3D, soundName: string): boolean {
        const sounds = this.activeOneShotSounds.get(owner);

        return !!sounds && sounds.has(soundName.toLowerCase());
    }

    public async playOneShotSound(dataUri: SoundData_T, position: [number, number, number] | { x: number, y: number, z: number }, volume: number, pitch: number, refDistance: number, maxDistance: number, attenuate: boolean = true, onStarted?: (duration: number) => void, isCombat: boolean = false, owner: Object3D = null, soundName: string = null, skipIfPlaying: boolean = false) {
        if (owner && !soundName) throw new Error(`Actor sound requires its sound name.`);
        if (skipIfPlaying && owner && this.isPlaying(owner, soundName)) return;

        const soundId = soundName && soundName.toLowerCase();

        const sourcePosition = position as any;
        let x = sourcePosition.x === undefined ? sourcePosition[0] : sourcePosition.x;
        let y = sourcePosition.y === undefined ? sourcePosition[1] : sourcePosition.y;
        let z = sourcePosition.z === undefined ? sourcePosition[2] : sourcePosition.z;
        const sourceRadius = refDistance === 0 ? AL_SOURCE_RADIUS_FALLBACK : refDistance;
        const sourceMaxDistance = maxDistance === 0 ? sourceRadius * 100 : maxDistance;

        if (owner) owner.getWorldPosition(tmpPosition);
        const dx = x - tmpPosition.x, dy = y - tmpPosition.y, dz = z - tmpPosition.z;

        const pendingBuffer = typeof dataUri === "string" ? this.loadAmbientBuffer(dataUri, "one-shot") : this.loadSoundBuffer(dataUri);
        const pendingUnlock = this.ensureUnlocked();
        const buffer = await pendingBuffer;
        // SpawnNTransientEffect 0x104ca91e uses USound.Duration independently of playback.
        if (buffer && onStarted) onStarted(buffer.duration);
        await pendingUnlock;
        if (!buffer || this.gameManager.isWorldLoading()) return;
        if (skipIfPlaying && owner && this.isPlaying(owner, soundName)) return;

        if (owner) {
            owner.getWorldPosition(tmpPosition);
            x = tmpPosition.x + dx;
            y = tmpPosition.y + dy;
            z = tmpPosition.z + dz;
        }

        const actorRange = owner && attenuate ? sourceRadius * AL_MAX_RADIUS_MULTIPLIER : 0;
        const distance = actorRange ? Math.hypot(x - this.listenerPosition.x, y - this.listenerPosition.y, z - this.listenerPosition.z) : 0;
        const initialVolume = actorRange ? getActorGain(volume, distance, actorRange) : volume;
        const nodes = this.acquireChannelNodes(isCombat ? this.combatGainNode : this.effectsGainNode, initialVolume, attenuate, x, y, z, sourceRadius, sourceMaxDistance);
        nodes.volume = volume;
        nodes.actorRange = actorRange;

        const source = this.audioContext.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = pitch;

        source.connect(nodes.gain);

        source.onended = () => {
            source.disconnect();
            this.releaseChannelNodes(nodes);
            if (owner) {
                nodes.owner = null;
                this.arrActorChannels.splice(this.arrActorChannels.indexOf(nodes), 1);

                const sounds = this.activeOneShotSounds.get(owner)!, count = sounds.get(soundId)! - 1;

                if (count > 0) sounds.set(soundId, count);
                else sounds.delete(soundId);
                if (sounds.size === 0) this.activeOneShotSounds.delete(owner);
            }
        };

        source.start(0);
        if (owner) {
            nodes.owner = owner;
            nodes.offset.set(dx, dy, dz);
            this.arrActorChannels.push(nodes);

            if (!this.activeOneShotSounds.has(owner)) this.activeOneShotSounds.set(owner, new Map());
            const sounds = this.activeOneShotSounds.get(owner)!;

            sounds.set(soundId, (sounds.get(soundId) || 0) + 1);
        }
    }

    public stopAmbientSound(id: string) {
        const entry = this.activeAmbientSounds.get(id);
        if (!entry) return;

        if (entry.source) {
            entry.source.onended = null;
            try { entry.source.stop(); } catch { }
            entry.source.disconnect();
            entry.source.buffer = null;
            entry.source = undefined;
        }
        if (entry.nodes) {
            if (entry.stereo) {
                entry.stereo.splitter.disconnect();
                entry.stereo.left.disconnect();
                entry.stereo.right.disconnect();
                entry.stereo.merger.disconnect();
                entry.stereo = undefined;
            }
            this.releaseChannelNodes(entry.nodes);
            entry.nodes = undefined;
        }

        this.activeAmbientSounds.delete(id);
    }

    // Sector re-decodes mint new blob URLs, so release the decoded PCM and URL together.
    public async releaseSound(dataUri: string) {
        const pending = this.pendingAmbientBuffers.get(dataUri);
        if (pending) await pending;

        this.ambientBufferCache.delete(dataUri);
        URL.revokeObjectURL(dataUri);
    }

    public updateListenerPosition(px: number, py: number, pz: number, fx: number, fy: number, fz: number, ux: number, uy: number, uz: number) {
        const listener = this.audioContext.listener;
        this.listenerPosition.set(px, py, pz);
        const forwardLength = Math.hypot(fx, fy, fz);
        const upLength = Math.hypot(ux, uy, uz);
        const rightX = uy * fz - uz * fy;
        const rightY = uz * fx - ux * fz;
        const rightZ = ux * fy - uy * fx;
        const rightLength = Math.hypot(rightX, rightY, rightZ);
        if (forwardLength > 1e-6 && upLength > 1e-6 && rightLength > 1e-6) {
            // The Chronicle IV software mixer's transposed listener basis makes pitch affect ambient panning.
            this.ambientPanAxis.set(rightX / rightLength, fx / forwardLength, -ux / upLength);
            for (const entry of this.activeAmbientSounds.values()) this.updateNativeAmbientPan(entry);
        }

        // Reflect X at the Web Audio boundary to match the camera's mirrored projection.
        if (listener.positionX) {
            listener.positionX.value = -px;
            listener.positionY.value = py;
            listener.positionZ.value = pz;
            listener.forwardX.value = -fx;
            listener.forwardY.value = fy;
            listener.forwardZ.value = fz;
            listener.upX.value = -ux;
            listener.upY.value = uy;
            listener.upZ.value = uz;
        } else {
            listener.setPosition(-px, py, pz);
            listener.setOrientation(-fx, fy, fz, -ux, uy, uz);
        }
    }

    public getMusicState() {
        return {
            currentIndex: this.currentIndex,
            playingIndex: this.playingIndex,
            isLooped: this.currentIsLooped,
            isFading: this.fadeEndTime !== undefined && this.lastTime < this.fadeEndTime,
            nextTrackTime: this.nextMusicTrackTime,
            volume: this.getMusicVolume()
        };
    }

    public getAmbientSounds() {
        const results: any[] = [];
        for (const [id, entry] of this.activeAmbientSounds) {
            results.push({
                id,
                info: entry.info,
                isPlaying: !!entry.source,
                isMuted: this.mutedAmbientSounds.has(id),
                gain: this.getAmbientGain(id, entry.info),
                rollOff: this.alAudio.rollOff,
                priority: entry.priority
            });
        }
        return results;
    }

}

export default AudioManager;
