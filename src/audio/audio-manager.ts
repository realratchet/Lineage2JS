import { IEngineComponent } from "../game/components";
import type GameManager from "../game/game-manager";
import { Object3D, Vector3 } from "three";
import { randInt } from "three/src/math/MathUtils";
import type AmbientSoundComponent from "./components/ambient-sound-component";
import fetchAsset from "../assets/asset-source";
import MusicSource from "./music-source";
import SoundOcclusion, { SoundRegion } from "./sound-occlusion";
import type RenderManager from "../rendering/render-manager";
import type { SectorObject } from "../objects/zone-object";
import { arrReflectionDelays, echoDelay, firstEchoTap, type Reflection_T } from "./reverb-environment";
import type { ALAudioConfig_T, BackgroundAudio_T } from "@l2js/engine/contracts/config";

const replaceBytes = new Uint8Array("OggS".split("").map(x => x.charCodeAt(0)));
const AL_SOURCE_RADIUS_FALLBACK = 10; // ALAudioSubsystem::PlaySound uses 10 when Radius is zero.
const AL_MAX_RADIUS_MULTIPLIER = 50; // Core.dll GAudioMaxRadiusMultiplier.
const AMBIENT_CELL_SIZE = 4096;
const arrNoAmbientSounds: AmbientCandidate_T[] = [];
const tmpPosition = new Vector3();

function getAmbientCellKey(x: number, y: number): number { return (x + 32768) * 65536 + (y + 32768); }
function getActorGain(volume: number, distance: number, range: number): number {
    return Math.min(Math.max(volume * (1 - distance / range), 0), 1);
}

function createReverb(input: GainNode, output: GainNode, delay: number, decay: number): AudioParam {
    const context = input.context, rate = context.sampleRate;
    const buffer = context.createBuffer(2, Math.ceil((delay + decay) * rate), rate);
    const start = Math.round(delay * rate), falloff = Math.pow(0.001, 1 / (decay * rate));

    for (let channel = 0; channel < 2; channel++) {
        const samples = buffer.getChannelData(channel);
        let energy = 0, envelope = 1, filtered = 0;

        for (let i = start; i < samples.length; i++) {
            filtered += (Math.random() * 2 - 1 - filtered) * (0.25 + 0.5 * envelope);
            samples[i] = filtered * envelope;
            energy += samples[i] * samples[i];
            envelope *= falloff;
        }

        const scale = 1 / Math.sqrt(energy);
        for (let i = start; i < samples.length; i++) samples[i] *= scale;
    }

    const send = context.createGain(), reverb = context.createConvolver();
    send.gain.value = 0;
    reverb.normalize = false;
    reverb.buffer = buffer;
    input.connect(send);
    send.connect(reverb);
    reverb.connect(output);
    return send.gain;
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

type StereoNodes_T = { splitter: ChannelSplitterNode, left: GainNode, right: GainNode, merger: ChannelMergerNode };
type ReflectionNodes_T = { send: GainNode, pan: StereoPannerNode };
type ChannelNodes_T = { region: SoundRegion, filter?: BiquadFilterNode, cutoff: number, blocked: boolean, gain: GainNode, stereo: StereoNodes_T, position: Vector3, refDistance: number, maxDistance: number, owner: Object3D, offset: Vector3, volume: number, actorRange: number };

type AmbientChannel_T = {
    source?: AudioBufferSourceNode,
    nodes?: ChannelNodes_T,
    priority: number,
    isAudible: boolean,
    info: AmbientInfo_T
};

type AmbientCandidate_T = { component: AmbientSoundComponent, priority: number };
type VoiceRequest_T = { path: string, isStream: boolean, id: number, time: number };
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
    protected enhancedAudio = false;
    protected readonly occlusion = new SoundOcclusion();
    protected readonly arrOcclusionChannels: ChannelNodes_T[] = [];
    protected nextOcclusionChannel = 0;
    protected worldInput: GainNode;
    protected backgroundWorldGainNode: GainNode;
    protected compressor: DynamicsCompressorNode;
    protected compressorGain: GainNode;
    protected underwaterFilter: BiquadFilterNode;
    protected readonly arrReflectionNodes: ReflectionNodes_T[] = [];
    protected reflections: Reflection_T[] = [];
    protected reverbInput: GainNode;
    protected reverbOutput: GainNode;
    protected shortReverb: AudioParam;
    protected longReverb: AudioParam;
    protected echo: AudioParam;
    protected wavVoiceGainNode: GainNode;
    protected oggVoiceGainNode: GainNode;
    protected unlocked = false;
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
    protected interruptedZoneMusic: { index: number | undefined, isLooped: boolean } = null;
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
        this.worldInput = this.audioContext.createGain();
        this.backgroundWorldGainNode = this.audioContext.createGain();
        this.backgroundWorldGainNode.connect(this.worldInput);
        this.combatGainNode = this.audioContext.createGain();
        this.combatGainNode.connect(this.worldInput);
        this.combatGainNode.gain.value = 0.3;

        this.soundscapeGainNode = this.audioContext.createGain();
        this.soundscapeGainNode.connect(this.backgroundMusicGainNode);
        this.soundscapeGainNode.gain.value = 1;

        this.musicGainNode = this.audioContext.createGain();
        this.musicGainNode.connect(this.soundscapeGainNode);
        this.musicGainNode.gain.value = 0.1;

        this.ambientGainNode = this.audioContext.createGain();
        this.ambientGainNode.connect(this.backgroundWorldGainNode);
        this.ambientGainNode.gain.value = 0.3;

        this.effectsGainNode = this.audioContext.createGain();
        this.effectsGainNode.connect(this.backgroundSoundGainNode);
        this.effectsGainNode.gain.value = 0.3;

        this.compressor = this.audioContext.createDynamicsCompressor();
        this.compressor.threshold.value = -10;
        this.compressor.knee.value = 8;
        this.compressor.ratio.value = 3;
        this.compressor.attack.value = 0.004;
        this.compressor.release.value = 0.005; // Chromium starts the compressor with gain reduction even on silence.
        this.compressor.release.setValueAtTime(0.18, this.audioContext.currentTime + 0.05);
        this.compressorGain = this.audioContext.createGain();
        this.compressorGain.gain.value = 1 / 1.337; // Compensate for Web Audio makeup gain at this threshold and ratio.
        this.compressor.connect(this.compressorGain);
        this.updateWorldMix();

        this.reverbInput = this.audioContext.createGain();
        this.reverbInput.channelCount = 1;
        this.reverbInput.channelCountMode = "explicit";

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
        this.backgroundWorldGainNode.gain.value = this.backgroundSoundGainNode.gain.value;
    }

    public markCombatSounds(object: Object3D): void { object.traverse(child => this.combatSoundObjects.add(child)); }
    public hasCombatSounds(object: Object3D): boolean { return this.combatSoundObjects.has(object); }

    public setSubsystemConfig(config: ALAudioConfig_T) { this.alAudio = config; }

    public getEnhancedAudio(): boolean { return this.enhancedAudio; }
    public setEnhancedAudio(enabled: boolean): void {
        if (this.enhancedAudio === enabled) return;
        this.enhancedAudio = enabled;

        this.updateWorldMix();
        if (this.reverbOutput) {
            if (enabled) this.reverbOutput.connect(this.ambientGainNode);
            else this.reverbOutput.disconnect();
        }

        for (const nodes of this.positionalSounds) this.updateChannel(nodes, this.listenerPosition);
        for (const entry of this.activeAmbientSounds.values()) if (entry.nodes) this.updateChannel(entry.nodes, this.ambientPosition);
    }

    protected updateWorldMix(): void {
        this.worldInput.disconnect();
        this.compressorGain.disconnect();
        if (this.underwaterFilter) this.underwaterFilter.disconnect();

        if (!this.enhancedAudio) {
            this.worldInput.connect(this.masterGain);
            return;
        }

        if (this.isUnderwater) {
            if (!this.underwaterFilter) {
                this.underwaterFilter = this.audioContext.createBiquadFilter();
                this.underwaterFilter.frequency.value = 850;
                this.underwaterFilter.Q.value = -3;
            }
            this.worldInput.connect(this.underwaterFilter);
            this.underwaterFilter.connect(this.compressor);
        } else this.worldInput.connect(this.compressor);
        this.compressorGain.connect(this.masterGain);
    }

    protected updateChannel(nodes: ChannelNodes_T, listener: Vector3): void {
        if (this.enhancedAudio) nodes.stereo.merger.connect(this.reverbInput);
        else nodes.stereo.merger.disconnect(this.reverbInput);
        nodes.blocked = this.enhancedAudio && !!this.occlusion.test(nodes.position, nodes.region);
        this.updateSoundPan(nodes, listener);
    }

    public updateOcclusion(currentTime: number, position: Vector3, sector: SectorObject, render: RenderManager): void {
        if (!this.occlusion.update(currentTime, position, sector, render)) return;

        const channels = this.arrOcclusionChannels;
        for (const nodes of this.positionalSounds) channels.push(nodes);
        for (const entry of this.activeAmbientSounds.values()) if (entry.nodes) channels.push(entry.nodes);

        const start = Math.max(0, this.nextOcclusionChannel);
        this.nextOcclusionChannel = -1;
        for (let i = 0; i < channels.length; i++) {
            const index = (start + i) % channels.length, nodes = channels[index];
            const blocked = this.occlusion.test(nodes.position, nodes.region);
            if (blocked === undefined) {
                if (this.nextOcclusionChannel < 0) this.nextOcclusionChannel = index;
                continue;
            }
            if (blocked === nodes.blocked) continue;
            nodes.blocked = blocked;
            this.updateSoundPan(nodes, position);
        }
        channels.length = 0;
    }

    public setReverb(short: number, long: number, echo: number = 0, reflections: Reflection_T[] = []): void {
        if (!this.shortReverb) {
            if (!short && !long && !echo && !reflections.length) return;

            this.reverbOutput = this.audioContext.createGain();
            this.reverbOutput.connect(this.ambientGainNode);
            this.shortReverb = createReverb(this.reverbInput, this.reverbOutput, 0.009, 0.55);
            this.longReverb = createReverb(this.reverbInput, this.reverbOutput, 0.032, 2.4);
        }

        if (echo && !this.echo) {
            const send = this.audioContext.createGain(), filter = this.audioContext.createBiquadFilter(), delay = this.audioContext.createDelay();
            this.echo = send.gain;
            this.echo.value = 0;
            filter.type = "lowpass";
            filter.frequency.value = 3200;
            delay.delayTime.value = echoDelay;
            this.reverbInput.connect(send);
            send.connect(filter);
            filter.connect(delay);
            delay.connect(this.reverbOutput);
        }

        const now = this.audioContext.currentTime;
        this.shortReverb.setTargetAtTime(short, now, 0.12);
        this.longReverb.setTargetAtTime(long, now, 0.12);
        if (this.echo) this.echo.setTargetAtTime(echo, now, 0.12);

        this.reflections = reflections;
        for (let i = 0; i < reflections.length; i++) {
            if (!reflections[i] || this.arrReflectionNodes[i]) continue;

            const send = this.audioContext.createGain(), delay = this.audioContext.createDelay(arrReflectionDelays[i]), pan = this.audioContext.createStereoPanner();
            send.gain.value = 0;
            delay.delayTime.value = arrReflectionDelays[i];
            this.reverbInput.connect(send);
            if (i >= firstEchoTap) {
                const filter = this.audioContext.createBiquadFilter();
                filter.type = "lowpass";
                filter.frequency.value = 1000 / arrReflectionDelays[i];
                send.connect(filter);
                filter.connect(delay);
            } else send.connect(delay);
            delay.connect(pan);
            pan.connect(this.reverbOutput);
            this.arrReflectionNodes[i] = { send, pan };
        }
        for (let i = 0; i < this.arrReflectionNodes.length; i++) {
            const nodes = this.arrReflectionNodes[i];
            if (nodes) nodes.send.gain.setTargetAtTime(reflections[i] ? reflections[i].gain : 0, now, 0.06);
        }
        this.updateReflectionPan();
    }

    protected updateReflectionPan(): void {
        const axis = this.ambientPanAxis;
        for (let i = 0; i < this.reflections.length; i++) {
            const reflection = this.reflections[i];
            if (reflection) this.arrReflectionNodes[i].pan.pan.setTargetAtTime(0.85 * (reflection.x * axis.x + reflection.y * axis.y), this.audioContext.currentTime, 0.025);
        }
    }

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

    public getUnderwater(): boolean { return this.isUnderwater; }
    public setUnderwater(isUnderwater: boolean): void {
        if (this.isUnderwater === isUnderwater) return;

        this.isUnderwater = isUnderwater;
        if (this.enhancedAudio) this.updateWorldMix();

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
        source.playbackRate.value = 2; // ALAudio C4 0x1000c6a9: pitch 64, PlaySound 0x1000ab2a limits it to 2
        source.connect(gain);
        gain.gain.value = Math.SQRT1_2;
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

    public async playMusic(index: number | string, isLooped: boolean = false, isForced: boolean = false, currentTime?: number, delay: number = 0) {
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
        this.interruptedZoneMusic = null;
        // console.log(`[Music] playMusic index=${index} forced=${isForced} playId=${playId}`);

        await this.ensureUnlocked();
        if (this.currentPlayId !== playId) return;

        const wasPlaying = !!this.currentSource || (this.fadeEndTime !== undefined && time < this.fadeEndTime);

        await this.stopMusicInternal(time);

        this.currentIndex = index;
        this.playingIndex = index;
        this.currentIsLooped = isLooped;

        if (delay > 0 || wasPlaying && isForced) {
            // console.log(`[Music] Fading out old track, scheduling ${index} in 500ms...`);
            this.nextMusicTrackTime = time + Math.max(wasPlaying ? 500 : 0, delay * 1000);
            this.nextMusicPlayId = playId;
            this.preloadNext(index);
            return;
        }

        const buffer = await this.fetchRandomBuffer(index);
        if (this.currentPlayId !== playId || !buffer) return;

        await this.playBuffer(buffer);
        if (this.currentPlayId === playId && this.currentIndex === index && typeof index === "number") this.preloadNext(index);
    }

    public isServerMusicPlaying(): boolean { return !!this.interruptedZoneMusic; }

    public async playServerMusic(path: string, delay: number) { // ALineagePlayerController::Tick C4 0x10597d6b: no zone music until the requested track ends
        if (this.getMusicVolume() === 0) return;

        const zone = this.interruptedZoneMusic ?? { index: typeof this.currentIndex === "number" ? this.currentIndex : undefined, isLooped: this.currentIsLooped };
        const pending = this.playMusic(path, false, true, undefined, delay);

        this.interruptedZoneMusic = zone;
        await pending;
        if (this.interruptedZoneMusic === zone && this.playingIndex === path && !this.currentSource && this.nextMusicTrackTime === undefined) void this.handleTrackEnd(this.lastTime);
    }

    public async stopMusic(incrementPlayId = true, currentTime?: number) {
        if (incrementPlayId) {
            this.currentPlayId++;
        }
        this.cacheMusicBuffer = null;
        this.interruptedZoneMusic = null;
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

    public endTrack() { // UAudioSubsystem::StopAllMusic, then the controller's Tick starts the next track.
        const { currentIndex, playingIndex, currentIsLooped, interruptedZoneMusic } = this;

        void this.stopMusic();
        if (currentIndex === undefined) return;
        this.interruptedZoneMusic = interruptedZoneMusic;

        this.currentIndex = currentIndex;
        this.playingIndex = playingIndex;
        this.currentIsLooped = currentIsLooped;
        void this.handleTrackEnd(this.lastTime);
    }

    public cancelMusic() {
        this.disposePreparedMusic();
        this.cacheMusicBuffer = null;
        this.interruptedZoneMusic = null;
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
        gain.gain.value = Math.SQRT1_2;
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

        if (typeof this.currentIndex === "string" && !this.currentIsLooped) { // ALineagePlayerController::Tick 0x867ed2 clears the server music request.
            const zone = this.interruptedZoneMusic;

            this.interruptedZoneMusic = null;
            this.currentIndex = this.playingIndex = zone?.index;
            this.currentIsLooped = !!zone?.isLooped;
            this.cacheMusicBuffer = null;
        }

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
            if (!nodes.actorRange) continue;

            if (nodes.owner.parent) nodes.owner.getWorldPosition(nodes.position).add(nodes.offset); // NoteDestroy 0x10009230 forgets the actor, the sound stays
            this.updateSoundPan(nodes);
        }

        if (this.requestedVoice && currentTime >= this.requestedVoice.time && !this.gameManager.isWorldLoading()) {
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

            if (!buffer && typeof targetIndex === "string" && this.currentPlayId === playId) return this.handleTrackEnd(currentTime);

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

    public async playVoice(path: string, delay: number = 0): Promise<void> { this.requestedVoice = { path, isStream: true, id: ++this.voicePlayId, time: this.lastTime + delay * 1000 }; }
    public async playInterfaceVoice(path: string): Promise<void> { this.requestedVoice = { path, isStream: false, id: ++this.voicePlayId, time: 0 }; }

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
        gain.gain.value = Math.SQRT1_2;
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
        const unlock = async () => { // Chrome also suspends the context when the sound device fails, the next click or key starts it again.
            if (this.unlocked && this.audioContext.state === "running") return;
            try {
                await this.audioContext.resume();
            } finally {
                this.unlocked = true;
            }
        };
        window.addEventListener("pointerdown", unlock);
        window.addEventListener("keydown", unlock);
    }

    protected async ensureUnlocked() {
        if (!this.unlocked) {
            await this.audioContext.resume();
            this.unlocked = true;
        }
    }

    protected readonly activeAmbientSounds = new Map<string, AmbientChannel_T>();
    protected readonly mutedAmbientSounds = new Set<string>();
    protected readonly arrChannelNodes: ChannelNodes_T[] = [];
    protected readonly positionalSounds = new Set<ChannelNodes_T>();
    protected readonly arrActorChannels: ChannelNodes_T[] = [];
    protected readonly ambientSounds = new Set<AmbientSoundComponent>();
    protected readonly cacheAmbientCells = new Map<number, AmbientCandidate_T[]>();
    protected isAmbientGridDirty = true;
    protected readonly ambientCandidates: AmbientCandidate_T[] = [];
    protected readonly ambientPosition = new Vector3();
    protected readonly ambientPanAxis = new Vector3(0, 1, 0);
    protected ambientRollOff: number;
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
            const candidate = { component, priority: 0 };
            const { position, maxDistance } = component.info;
            const minX = Math.floor((position[0] - maxDistance) / AMBIENT_CELL_SIZE), maxX = Math.floor((position[0] + maxDistance) / AMBIENT_CELL_SIZE);
            const minY = Math.floor((position[1] - maxDistance) / AMBIENT_CELL_SIZE), maxY = Math.floor((position[1] + maxDistance) / AMBIENT_CELL_SIZE);

            for (let x = minX; x <= maxX; x++) {
                for (let y = minY; y <= maxY; y++) {
                    const key = getAmbientCellKey(x, y);
                    let cell = this.cacheAmbientCells.get(key);

                    if (!cell) this.cacheAmbientCells.set(key, cell = []);

                    cell.push(candidate);
                }
            }
        }

        this.isAmbientGridDirty = false;
    }

    public updateAmbientSounds(currentTime: number, px: number, py: number, pz: number, vx: number, vy: number, vz: number, isSoundDay: boolean, isSoundNight: boolean, isSubmerged: boolean): void {
        const moved = px !== this.ambientPosition.x || py !== this.ambientPosition.y || pz !== this.ambientPosition.z;
        this.ambientPosition.set(px, py, pz);

        if (this.gameManager.isWorldLoading()) {
            for (const id of this.activeAmbientSounds.keys()) this.stopAmbientSound(id);
            return;
        }

        const updatePan = moved || this.ambientRollOff !== this.alAudio.rollOff;
        this.ambientRollOff = this.alAudio.rollOff;
        const candidates = this.ambientCandidates;
        let maxPriority = -Infinity, count = 0;

        for (const entry of this.activeAmbientSounds.values()) entry.isAudible = false;

        if (this.isAmbientGridDirty) this.rebuildAmbientGrid();

        for (const candidate of this.cacheAmbientCells.get(getAmbientCellKey(Math.floor(px / AMBIENT_CELL_SIZE), Math.floor(py / AMBIENT_CELL_SIZE))) || arrNoAmbientSounds) {
            const component = candidate.component, info = component.info;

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
                if (!active.nodes) continue;

                const position = active.nodes.position, source = active.info.position;
                if (!updatePan && position.x === source[0] && position.y === source[1] && position.z === source[2]) continue;

                active.nodes.gain.gain.value = this.getAmbientGain(info.uuid, active.info);
                position.fromArray(source);
                this.updateSoundPan(active.nodes, this.ambientPosition);
                continue;
            }
            if (!info.looping && !this.rollAmbientTrigger(info.uuid, component.soundData, info.randomChance, currentTime)) continue;

            candidate.priority = priority;
            candidates[count++] = candidate;
            maxPriority = Math.max(maxPriority, priority);
        }

        candidates.length = count;

        // A playing ambient is never dropped for merely ranking below the newcomers
        for (const [id, entry] of this.activeAmbientSounds)
            if (!entry.isAudible) this.stopAmbientSound(id);

        if (this.activeAmbientSounds.size >= this.getAmbientChannels()) { // ALAudio.dll 0x1000b878: ambient channel partition.
            let minPriority = Infinity;
            for (const entry of this.activeAmbientSounds.values()) minPriority = Math.min(minPriority, entry.priority);
            if (maxPriority <= minPriority) return;
        }

        if (count > 1) candidates.sort((a, b) => b.priority - a.priority);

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

        if (this.activeAmbientSounds.size >= this.getAmbientChannels() && !this.stealAmbientChannel(priority)) return false;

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

    protected getAmbientChannels(): number { return Math.min(this.alAudio.channels, 16); }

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
        if (this.activeAmbientSounds.get(id) !== entry) return;
        if (!buffer || this.gameManager.isWorldLoading()) {
            this.activeAmbientSounds.delete(id);
            return;
        }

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

    protected acquireChannelNodes(output: AudioNode, volume: number, channels: number, refDistance: number, maxDistance: number): ChannelNodes_T {
        let nodes = this.arrChannelNodes.pop(); // a gain and panner per sound left thousands of nodes for every major GC to delete

        if (!nodes) {
            const splitter = this.audioContext.createChannelSplitter(2);
            const left = this.audioContext.createGain();
            const right = this.audioContext.createGain();
            const merger = this.audioContext.createChannelMerger(2);
            left.connect(merger, 0, 0);
            right.connect(merger, 0, 1);
            const stereo = { splitter, left, right, merger };
            nodes = { region: new SoundRegion(), cutoff: 0, blocked: false, gain: this.audioContext.createGain(), stereo, position: new Vector3(), refDistance, maxDistance, owner: null, offset: new Vector3(), volume, actorRange: 0 };
            nodes.gain.connect(splitter);
        }

        nodes.volume = volume;
        nodes.refDistance = refDistance;
        nodes.maxDistance = maxDistance;
        nodes.actorRange = 0;
        nodes.gain.gain.value = volume;

        const { splitter, left, right, merger } = nodes.stereo;
        splitter.connect(left, 0);
        splitter.connect(right, channels > 1 ? 1 : 0);
        merger.connect(output);
        return nodes;
    }

    protected releaseChannelNodes(nodes: ChannelNodes_T): void {
        if (nodes.cutoff) this.setCutoff(nodes, 0);
        nodes.blocked = false;
        nodes.region.key = "";
        nodes.stereo.splitter.disconnect();
        nodes.stereo.merger.disconnect();
        this.positionalSounds.delete(nodes);
        this.arrChannelNodes.push(nodes);
    }

    public setAmbientSoundMuted(id: string, muted: boolean): void {
        if (muted) this.mutedAmbientSounds.add(id);
        else this.mutedAmbientSounds.delete(id);

        const entry = this.activeAmbientSounds.get(id);
        if (entry && entry.nodes) entry.nodes.gain.gain.value = this.getAmbientGain(id, entry.info);
    }

    public setAllAmbientSoundsMuted(muted: boolean): void {
        for (const component of this.ambientSounds) this.setAmbientSoundMuted(component.info.uuid, muted);
    }

    protected getAmbientGain(id: string, info: AmbientInfo_T): number {
        if (this.mutedAmbientSounds.has(id)) return 0;

        const dx = info.position[0] - this.ambientPosition.x, dy = info.position[1] - this.ambientPosition.y, dz = info.position[2] - this.ambientPosition.z;

        return Math.min(Math.max(info.volume * (1 - Math.sqrt(dx * dx + dy * dy + dz * dz) / info.maxDistance), 0), 1); // ALAudio.dll 0x1000db89..0x1000dc45, before OpenAL attenuation.
    }

    protected setCutoff(nodes: ChannelNodes_T, cutoff: number): void {
        const { gain, stereo } = nodes;
        if (!cutoff) {
            nodes.filter.frequency.cancelScheduledValues(0);
            gain.disconnect();
            nodes.filter.disconnect();
            gain.connect(stereo.splitter);
        } else if (!nodes.cutoff) {
            if (!nodes.filter) {
                nodes.filter = this.audioContext.createBiquadFilter();
                nodes.filter.Q.value = -3;
            }
            nodes.filter.frequency.value = cutoff;
            gain.disconnect();
            gain.connect(nodes.filter);
            nodes.filter.connect(stereo.splitter);
        } else nodes.filter.frequency.setTargetAtTime(cutoff, this.audioContext.currentTime, 0.04);
        nodes.cutoff = cutoff;
    }

    protected updateSoundPan(nodes: ChannelNodes_T, listener = this.listenerPosition): void {
        const { stereo, position } = nodes;
        const dx = position.x - listener.x;
        const dy = position.y - listener.y;
        const dz = position.z - listener.z;
        const distance = Math.hypot(dx, dy, dz);
        const lateral = distance ? Math.max(-1, Math.min(1, (dx * this.ambientPanAxis.x + dy * this.ambientPanAxis.y + dz * this.ambientPanAxis.z) / distance)) : 0;
        const leftShare = 0.5 - 0.4 * Math.sign(lateral) * Math.sqrt(Math.abs(lateral));
        const referenceDistance = Math.max(nodes.refDistance, 1);
        const clampedDistance = Math.max(referenceDistance, Math.min(distance, nodes.maxDistance));
        const distanceGain = referenceDistance / (referenceDistance + this.alAudio.rollOff * (clampedDistance - referenceDistance));

        if (nodes.actorRange)
            nodes.gain.gain.value = getActorGain(nodes.volume, distance, nodes.actorRange);

        let cutoff = 0;
        if (this.enhancedAudio) {
            if (nodes.blocked) cutoff = 1450;
            else if (distance > 320) cutoff = Math.min(this.audioContext.sampleRate / 2, Math.max(2800, 6400000 / distance));
        }
        if (cutoff !== nodes.cutoff && (!cutoff || !nodes.cutoff || Math.abs(cutoff - nodes.cutoff) > nodes.cutoff * 0.03))
            this.setCutoff(nodes, cutoff);

        const direct = nodes.blocked ? distanceGain * 0.55 : distanceGain;
        stereo.left.gain.value = direct * Math.sqrt(leftShare);
        stereo.right.gain.value = direct * Math.sqrt(1 - leftShare);
    }

    protected startAmbientSource(id: string, buffer: AudioBuffer, entry: AmbientChannel_T) {
        const info = entry.info;
        const nodes = this.acquireChannelNodes(this.ambientGainNode, this.getAmbientGain(id, info), buffer.numberOfChannels, info.refDistance, info.maxDistance);
        entry.nodes = nodes;
        nodes.position.fromArray(info.position);
        if (this.enhancedAudio) this.updateChannel(nodes, this.ambientPosition);
        else this.updateSoundPan(nodes, this.ambientPosition);

        const source = this.audioContext.createBufferSource();
        source.buffer = buffer;
        source.loop = info.looping;
        source.playbackRate.value = info.pitch;
        source.connect(nodes.gain);

        if (!info.looping) source.onended = () => {
            if (this.activeAmbientSounds.get(id) !== entry || entry.source !== source) return;

            this.stopAmbientSound(id);
        };

        entry.source = source;

        source.start(0);
    }

    public async playInterfaceSound(path: string): Promise<void> {
        const uri = await this.gameManager.getComponent("asset").loadSound(path, false);

        if (uri === null) return; // UGameEngine::OnInterfacePlaySound 0x7470f7.

        await this.playOneShotSound(uri, [0, 0, 0], this.getSoundVolume(), 1, 0, 0, false); // Engine.dll 0x74713f, ALAudio.dll 0x1000b795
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
        if (this.audioContext.state !== "running") return; // a source never ends in a suspended context
        if (skipIfPlaying && owner && this.isPlaying(owner, soundName)) return;

        if (owner && owner.parent) {
            owner.getWorldPosition(tmpPosition);
            x = tmpPosition.x + dx;
            y = tmpPosition.y + dy;
            z = tmpPosition.z + dz;
        }

        const nodes = this.acquireChannelNodes(isCombat ? this.combatGainNode : attenuate ? this.ambientGainNode : this.effectsGainNode, volume, buffer.numberOfChannels, sourceRadius, sourceMaxDistance);
        if (attenuate) {
            nodes.position.set(x, y, z);
            nodes.actorRange = owner ? sourceRadius * AL_MAX_RADIUS_MULTIPLIER : 0;
            this.positionalSounds.add(nodes);
            if (this.enhancedAudio) this.updateChannel(nodes, this.listenerPosition);
            else this.updateSoundPan(nodes);
        } else {
            nodes.stereo.left.gain.value = Math.SQRT1_2;
            nodes.stereo.right.gain.value = Math.SQRT1_2;
        }

        const source = this.audioContext.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = pitch;

        source.connect(nodes.gain);

        source.onended = () => {
            source.onended = null; // Chromium can dispatch ended twice after stop().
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
            const axis = this.ambientPanAxis;
            const rotated = axis.x !== rightX / rightLength || axis.y !== fx / forwardLength || axis.z !== -ux / upLength;
            axis.set(rightX / rightLength, fx / forwardLength, -ux / upLength);
            if (rotated) {
                if (this.enhancedAudio) this.updateReflectionPan();
                for (const entry of this.activeAmbientSounds.values()) if (entry.nodes) this.updateSoundPan(entry.nodes, this.ambientPosition);
            }
            for (const nodes of this.positionalSounds) this.updateSoundPan(nodes);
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
