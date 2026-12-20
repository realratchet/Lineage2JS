import { NativeFunctionIndex_T } from "../../ue-script/native-function-index";
import { AnimationAction, AnimationClip, AnimationMixer, KeyframeTrack, LoopOnce, LoopRepeat, Matrix4, Material, Mesh, Skeleton, Texture, Vector3, Quaternion, Bone, Object3D } from "three";
import { COMPONENT_EVENT_NOT_HANDLED, ComponentEventResult_T, ObjectComponent } from "../../game/components";
import { SCRIPT_NATIVE_EVENT, ScriptComponent } from "../../game/script-component";
import { ANIMATION_NOTIFY_EVENT } from "../../audio/components/sound-component";
import { isScriptSlot, ScriptNativeCall_T, ScriptValue_T } from "../../ue-script/vm";
import { PAWN_COLLISION_SIZE_CHANGED_EVENT, type PawnMovementState_T } from "../../physics/components/pawn-movement-component";
import type BaseActor from "../../base-actor";
import type RenderManager from "../../rendering/render-manager";
import type LocalSpaceSkeleton from "../local-space-skeleton";
import type LitSkinnedMesh from "../lit-skinned-mesh";
import type PawnFishingComponent from "./pawn-fishing-component";
import type PawnEquipmentComponent from "./pawn-equipment-component";
import type NpcLifecycleComponent from "./npc-lifecycle-component";
import type { IAnimationNotifyDecodeInfo } from "@l2js/engine/contracts/anim-notify";
import SkeletalAnimationMixer, { evaluateDeferredPose } from "../skeletal-animation-mixer";
import type { Vector3Arr } from "@l2js/engine";

export const MESHES_CHANGED_EVENT = "meshesChanged";
export const MESH_SCALE_CHANGED_EVENT = "meshScaleChanged";
const MOVEMENT_TWEEN_TIME = 0.1;
const IDLE_TWEEN_TIME = MOVEMENT_TWEEN_TIME * 2;
const SWIM_TWEEN_TIME = 0.5;
const SWIM_END_TWEEN_TIME = 0.4;
const cacheOnceAnimations = new WeakMap<AnimationClip, AnimationClip>();
const tmpBlendPosition = new Vector3(), tmpBlendPreviousPosition = new Vector3(), tmpBlendQuaternion = new Quaternion(), tmpBlendParent = new Quaternion(), tmpBlendAncestor = new Quaternion();
const cacheTweenTwins = new WeakMap<AnimationClip, AnimationClip[]>();
const cacheLinkedAnimations = new WeakMap<AnimationClip, Map<string, AnimationClip>>();

function copyClip(clip: AnimationClip, tracks: KeyframeTrack[]): AnimationClip {
    const copy = new AnimationClip(clip.name, clip.duration, tracks, clip.blendMode);

    for (const key of Object.keys(clip))
        if (!(key in copy)) (copy as any)[key] = (clip as any)[key];

    return copy;
}

function getLinkedAnimation(clip: AnimationClip, missing: LocalSpaceSkeleton["unlinkedTracks"]): AnimationClip {
    let links = cacheLinkedAnimations.get(clip);
    if (!links) cacheLinkedAnimations.set(clip, links = new Map());

    let linked = links.get(missing.key);
    if (!linked) {
        const tracks = clip.tracks.filter(track => !missing.names.has(track.name));
        linked = tracks.length === clip.tracks.length ? clip : copyClip(clip, tracks);
        links.set(missing.key, linked);
    }

    return linked;
}

function getTweenTwin(clip: AnimationClip, mixer: AnimationMixer, mesh: Mesh): AnimationClip { // A restart cannot reset an action that is still fading.
    let twins = cacheTweenTwins.get(clip);

    if (!twins) {
        twins = [clip];
        cacheTweenTwins.set(clip, twins);
    }

    for (const twin of twins) {
        const action = mixer.existingAction(twin, mesh);

        if (twin !== clip && (!action || !action.enabled || !action.isScheduled())) return twin;
    }

    const twin = copyClip(clip, clip.tracks);

    twins.push(twin);
    cacheTweenTwins.set(twin, twins);

    return twin;
}

function getOnceAnimation(clip: AnimationClip): AnimationClip {
    let once = cacheOnceAnimations.get(clip);

    if (once) return once;

    once = clip.clone();

    // decoded looping clips close on frame 0; LoopOnce holds the preceding real frame instead
    for (const track of once.tracks) {
        const size = track.getValueSize();

        if (track.values.length >= size * 2)
            track.values.copyWithin(track.values.length - size, track.values.length - size * 2, track.values.length - size);
    }

    (once as any).animationNotifies = (clip as any).animationNotifies;
    (once as any).skinNotify = (clip as any).skinNotify;
    (once as any).attackEffectFrame = (clip as any).attackEffectFrame;
    (once as any).framerate = (clip as any).framerate;
    (once as any).attackEndEffectFrame = (clip as any).attackEndEffectFrame;
    (once as any).isFaceRotation = (clip as any).isFaceRotation;
    cacheOnceAnimations.set(clip, once);

    return once;
}

function fadeOutAction(action: AnimationAction, duration: number): boolean { // AnimationAction.fadeOut always fades from full weight
    const interpolant = (action as any)._weightInterpolant;
    const weight = !action.enabled || !action.isScheduled() ? 0 : interpolant ? action.weight * interpolant.evaluate(action.getMixer().time)[0] : action.weight;

    if (weight <= 0 || duration <= 0) {
        action.stop();
        return false;
    }

    (action as any)._scheduleFading(duration, weight, 0);

    return true;
}

function copyActionPlayback(source: any, target: any, durationScale: number): void {
    target.setLoop(source.loop, source.repetitions);
    target.clampWhenFinished = source.clampWhenFinished;
    target.time = source.time * durationScale;
    target.timeScale = source.timeScale * durationScale;
    target.weight = source.weight;
    target.paused = source.paused;
    target.enabled = source.enabled;
    target._loopCount = source._loopCount;
    target._startTime = source._startTime;
    target._effectiveTimeScale = source._effectiveTimeScale * durationScale;
    target._effectiveWeight = source._effectiveWeight;
    Object.assign(target._interpolantSettings, source._interpolantSettings);

    if (source._weightInterpolant) {
        const fade = target._weightInterpolant = target.getMixer()._lendControlInterpolant();

        fade.parameterPositions.set(source._weightInterpolant.parameterPositions);
        fade.sampleValues.set(source._weightInterpolant.sampleValues);
    }
    target.play();
}

export class AnimationComponent extends ObjectComponent<BaseActor> {
    public readonly componentName = "animation";
    protected readonly renderManager: RenderManager;
    protected mixer: SkeletalAnimationMixer;
    protected meshes: Mesh[] = [];
    protected arrUnboundAttachments: UnboundAttachment_T[] = null;
    protected unboundAttachmentRoot: Object3D = null;
    protected meshResources = new Set<Material | Texture>();
    protected currAnimations = new WeakMap<Mesh, AnimationAction>();
    protected prevAnimations = new WeakMap<Mesh, AnimationAction[]>();
    protected actorAnimations: Record<string, AnimationClip> = {};
    protected readonly cacheAnimationNames = new Map<string, string>();
    protected animationNotifyAction: AnimationAction = null;
    protected readonly animChannels = new Map<number, AnimChannel_T>();
    protected readonly animBlends = new Map<number, AnimBlend_T>();
    protected readonly animPose = new Map<Bone, { position: Vector3, quaternion: Quaternion }>();
    protected readonly cacheAnimPose = new WeakMap<Bone, { position: Vector3, quaternion: Quaternion }>();
    protected readonly arrAnimChannels: number[] = [];
    protected readonly cacheAnimInterpolants = new WeakMap<AnimationClip, Map<string, any>>();
    protected animationNotifyTime = 0;
    protected animationTweenEndTime = 0;
    protected simulationSuspendedAt: number = null;
    protected isFrozen = false;
    protected heldPoseTime = 0;
    protected readonly boneScalers = new Map<string | number, BoneScaler_T>();
    protected readonly tweenTimeScales = new Map<AnimationAction, number>();
    protected isAnimationsInit = false;
    protected readonly basicActorAnimations: BasicActorAnimations_T = {
        idle: null,
        turning: null,
        walking: null,
        running: null,
        dying: null,
        falling: null,
        swimming: null,
        swimmingIdle: null
    };

    public constructor(renderManager: RenderManager) {
        super();

        this.renderManager = renderManager;
        this.mixer = renderManager.mixer;
    }

    public releaseTween(time: number): void {
        if (time < this.animationTweenEndTime) return;

        for (const [tweened, timeScale] of this.tweenTimeScales) {
            tweened.setEffectiveTimeScale(timeScale);
            // USkeletalMeshInstance::UpdateAnimation 0x94a549..0x94a586 carries the rest of the tick past the tween.
            if (this.mixer.time < this.animationTweenEndTime) tweened.startAt(this.animationTweenEndTime);
        }

        this.tweenTimeScales.clear();
        this.mixer.setTweening(this, false);
    }

    public setFrozen(isFrozen: boolean): void { // APawn::CheckSameAnim 0x8c0d89..0x8c0f14 freezes channel 0 while a hold state is set
        if (isFrozen === this.isFrozen) return;

        this.isFrozen = isFrozen;
        if (isFrozen) this.freezeActions();
        this.updateTweenRegistration();
    }

    protected freezeActions(): void {
        for (const mesh of this.meshes) {
            const action = this.currAnimations.get(mesh);

            if (action && !action.paused) this.holdFirstFrame(action, this.tweenTimeScales.get(action) ?? action.getEffectiveTimeScale());
        }
    }

    public onUpdate(_currentTime: number, _deltaTime: number): void {
        if (this.animChannels.size) this.updateAnimChannels(_deltaTime);
        const action = this.animationNotifyAction;

        if (!action) return;

        const oldTime = this.animationNotifyTime;
        const time = action.time;

        this.animationNotifyTime = time;

        if (time === oldTime) return;

        const duration = action.getClip().duration;
        const notifications = (action.getClip() as any).animationNotifies as IAnimationNotifyDecodeInfo[];

        if (!notifications || notifications.length === 0 || duration <= 0 || this.animBlends.get(0)?.notify === false) return;

        const oldFrame = oldTime / duration;
        const frame = time / duration;
        const forward = action.getEffectiveTimeScale() >= 0;

        for (let i = 0, len = notifications.length; i < len; i++) {
            const notify = notifications[i];
            const notifyTime = notify.time;
            const crossed = forward
                ? frame >= oldFrame ? oldFrame < notifyTime && notifyTime <= frame : oldFrame < notifyTime || notifyTime <= frame
                : frame <= oldFrame ? frame <= notifyTime && notifyTime < oldFrame : notifyTime < oldFrame || frame <= notifyTime;

            if (crossed) this.dispatchEvent(ANIMATION_NOTIFY_EVENT, notify);
        }
    }

    public setSimulationEnabled(enabled: boolean): void {
        if (enabled === (this.simulationSuspendedAt === null)) return;

        for (const mesh of this.meshes) this.mixer.setRootEnabled(mesh, enabled);
        if (enabled) {
            if (this.tweenTimeScales.size > 0) this.animationTweenEndTime += this.mixer.time - this.simulationSuspendedAt;
            this.simulationSuspendedAt = null;
        } else this.simulationSuspendedAt = this.mixer.time;
        this.updateTweenRegistration();
        if (enabled && this.animBlends.size) this.updateAnimOverlay();
    }

    public holdPose(deltaTime: number, interval: number): void {
        const action = this.animationNotifyAction;

        if (!action || action.time <= deltaTime) return;

        this.heldPoseTime += deltaTime;
        if (this.heldPoseTime >= interval) {
            this.heldPoseTime -= interval;
            return;
        }
        for (const mesh of this.meshes) this.mixer.holdPose(mesh);
    }

    public onEvent(type: string, data: unknown): ComponentEventResult_T<ScriptValue_T | void> {
        if (type === PAWN_COLLISION_SIZE_CHANGED_EVENT || type === MESH_SCALE_CHANGED_EVENT) {
            this.placeMeshes();
            if (type === MESH_SCALE_CHANGED_EVENT) this.renderManager.invalidatePawnLighting(this.getParent());
            return COMPONENT_EVENT_NOT_HANDLED;
        }

        if (type !== SCRIPT_NATIVE_EVENT) return COMPONENT_EVENT_NOT_HANDLED;

        const call = data as ScriptNativeCall_T;
        const context = call.context as any;
        const name = call.name.toLowerCase();

        if (name === "enablechannelnotify") {
            const blend = this.getAnimBlend(Number(call.args[0]));

            if (blend) blend.notify = !!call.args[1];
            return;
        }

        if (name === "animblendparams") {
            const channel = Number(call.args[0]), blend = channel > 0 && this.getAnimBlend(channel);

            if (blend) {
                blend.alpha = Number(call.args[1] ?? 0);
                blend.inTime = Math.min(1, Number(call.args[2] ?? 0));
                blend.bone = (call.args[4] as string) ?? "None";
                blend.globalPose = !!call.args[5];
                blend.interval = 0;
                this.updateAnimOverlay();
            }
            return;
        }

        if (name === "animblendtoalpha") {
            const blend = this.animBlends.get(Number(call.args[0]));

            if (blend) {
                blend.targetAlpha = Number(call.args[1]);
                blend.interval = Number(call.args[2]);
                if (!(blend.interval > 0)) blend.alpha = blend.targetAlpha;
                this.updateAnimOverlay();
            }
            return;
        }

        if (name === "animisingroup") {
            if (context !== this.getParent()) throw new Error(`'${context.scriptClassId}' cannot use '${this.getParent().type}' animation.`);
            const channel = Number(call.args[0]);

            const sequence = channel === 0 ? this.animationNotifyAction?.getClip().name : this.animChannels.get(channel)?.clip.name;

            if (!sequence || sequence.toLowerCase() === "none") return false;
            const clip = this.getAnimationClip(sequence);

            if (!clip) return false;
            const groups = (clip as any).groupNames as string[], group = (call.args[1] as string).toLowerCase();

            if (!groups) throw new Error(`Animation '${clip.name}' has no decoded group names.`);
            return groups.some(name => name.toLowerCase() === group);
        }

        if (name === "linkmesh") { // AActor::execLinkMesh C4 0x106699d0
            if (context !== this.getParent()) throw new Error(`'${context.scriptClassId}' cannot use '${this.getParent().type}' animation.`);
            if ((call.args[0] ?? null) !== (context.getUnrealScriptProperty("Mesh") ?? null)) throw new Error(`'${context.scriptClassId}' cannot change its mesh to '${call.args[0]}'.`);

            const script = this.getComponent<ScriptComponent>("script"), headScale = context.getUnrealScriptProperty("HeadScale") as number;

            if (script.getVM().isA(context, "Pawn") && headScale !== 1) script.call("SetHeadScale", [headScale]);
            return;
        }

        if (name === "playanimum") { // APawn::execPlayAnimUM 0x92f280..0x92f38c.
            if (context !== this.getParent()) throw new Error(`'${context.scriptClassId}' cannot use '${this.getParent().type}' animation.`);
            const sequence = call.args[0] as string;
            const updateMovement = call.args[1] === undefined ? 0 : Number(call.args[1]) | 0;
            const rate = call.args[2] === undefined ? 1 : Number(call.args[2]);
            const tweenTime = call.args[3] === undefined ? 0 : Number(call.args[3]);
            const channel = call.args[4] === undefined ? 0 : Number(call.args[4]);

            if (sequence.toLowerCase() === "none") return;

            context.setUnrealScriptProperty("UpdateMovementAnimType", updateMovement & 255);
            context.setUnrealScriptProperty("bUpdateMovementAnim", updateMovement !== 0);
            if (channel === 0) this.play(sequence, tweenTime, rate, false, true);
            else if (!this.playAnimChannel(channel, sequence, rate, tweenTime, false)) {
                context.setUnrealScriptProperty("UpdateMovementAnimType", 0);
                context.setUnrealScriptProperty("bUpdateMovementAnim", false);
            }
            return;
        }

        if (call.index === NativeFunctionIndex_T.PlayAnim || call.index === NativeFunctionIndex_T.LoopAnim || name === "playanim" || name === "loopanim") {
            const sequence = call.args[0] as string;
            const rate = call.args.length > 1 ? Number(call.args[1]) : 1;
            const tweenTime = call.args.length > 2 ? Number(call.args[2]) : 0;
            const channel = call.args.length > 3 ? Number(call.args[3]) : 0;
            const loop = call.index === NativeFunctionIndex_T.LoopAnim || name === "loopanim";

            if (sequence === "None") return;
            if (context !== this.getParent()) throw new Error(`'${context.scriptClassId}' cannot use '${this.getParent().type}' animation.`);

            if (channel === 0) this.play(sequence, tweenTime, rate, loop, true);
            else this.playAnimChannel(channel, sequence, rate, tweenTime, loop);
            return;
        }

        if (call.index === NativeFunctionIndex_T.IsAnimating || name === "isanimating") {
            const channel = call.args.length > 0 ? Number(call.args[0]) : 0;

            return this.isAnimating(channel);
        }

        if (call.index !== 0 || name !== "getanimparams") return COMPONENT_EVENT_NOT_HANDLED;

        const channel = Number(call.args[0]);
        const outName = call.args[1], outFrame = call.args[2], outRate = call.args[3];

        if (!isScriptSlot(outName) || !isScriptSlot(outFrame) || !isScriptSlot(outRate)) throw new Error("UnrealScript GetAnimParams requires out parameters.");

        if (channel !== 0) {
            const blend = this.animChannels.get(channel);

            outName.set(blend ? blend.clip.name : "None");
            outFrame.set(blend ? blend.frame : 0);
            outRate.set(blend ? blend.rate : 0);
            return;
        }

        const action = this.animationNotifyAction;
        const duration = action ? action.getClip().duration : 0;

        outName.set(action ? action.getClip().name : "None");
        outFrame.set(action && duration > 0 ? action.time / duration : 0);
        outRate.set(action ? this.tweenTimeScales.get(action) ?? action.getEffectiveTimeScale() : 0);
    }

    public getMeshes(): readonly Mesh[] { return this.meshes; }
    public getAction(): AnimationAction { return this.animationNotifyAction; }
    public getAnimationNames(): string[] { return Object.keys(this.actorAnimations); }
    public getAnimationClip(name: string): AnimationClip { return this.actorAnimations[this.findAnimationName(name)]; }
    protected findAnimationName(name: string): string {
        const lowerName = name.toLowerCase();
        if (!this.cacheAnimationNames.has(lowerName))
            this.cacheAnimationNames.set(lowerName, Object.keys(this.actorAnimations).find(key => key.toLowerCase() === lowerName));
        return this.cacheAnimationNames.get(lowerName);
    }
    public isAnimating(channel: number = 0): boolean {
        if (channel !== 0) {
            const blend = this.animChannels.get(channel);

            return !!blend && (blend.frame < 0 ? blend.tweenRate !== 0 : blend.rate !== 0);
        }

        const action = this.animationNotifyAction;

        return !!action && (action.isRunning() || action.isScheduled() && action.enabled && this.mixer.time < this.animationTweenEndTime);
    }

    protected playAnimChannel(channel: number, sequence: string, rate: number, tweenTime: number, loop: boolean): boolean {
        if (channel < 1 || channel > 256 || !this.isAnimationsInit || !loop && rate < 0) return false; // USkeletalMeshInstance::ValidateAnimChannel 0x9430b0
        const clip = this.getAnimationClip(sequence);

        if (!clip || !(clip.duration > 0)) return false;
        this.getAnimBlend(channel);

        const frameCount = Math.max(1, Math.round(clip.duration * (clip as any).framerate));
        const previous = this.animChannels.get(channel);
        let animRate = Math.fround(rate / clip.duration);

        if (loop && previous && previous.clip === clip && previous.loop && this.isAnimating(channel)) {
            previous.rate = previous.oldRate = animRate;
            return true;
        }

        if (!loop && !previous && rate > 0) tweenTime = 0;
        const lastFrame = rate === 0 && !loop ? 0 : 1 - 1 / frameCount;
        let tweenRate = 0;
        if (lastFrame === 0 && rate !== 0) {
            tweenRate = tweenTime > 0 ? 1 / tweenTime : 10;
            animRate = 0;
        } else if (tweenTime > 0) tweenRate = 1 / (tweenTime * frameCount);
        else if (tweenTime === -1 && rate !== 0) {
            const oldRate = previous ? previous.oldRate : 0;

            if (oldRate > 0) tweenRate = oldRate;
            else if (oldRate < 0) {
                const velocity = this.getParent().getUnrealScriptProperty("Velocity") as Vector3Arr;
                tweenRate = Math.max(0.5 * animRate, Math.hypot(velocity[0], velocity[1], velocity[2]) * -oldRate);
            } else tweenRate = 1 / (0.025 * frameCount);
        }
        const frame = tweenRate > 0 ? -1 / frameCount : rate === 0 ? 0 : loop ? 0.0001 : 0.001;

        // ValidateAnimChannel zeroes BlendAlpha; newly allocated secondary channels have no pose weight.
        if (!previous) {
            this.arrAnimChannels.push(channel);
            this.arrAnimChannels.sort((a, b) => a - b);
        }
        this.animChannels.set(channel, {
            clip, loop, lastFrame, rate: animRate, oldRate: animRate, frame, tweenRate,
            tweenStart: frame, previousClip: previous ? previous.clip : null, previousFrame: previous ? Math.max(0, previous.frame) : 0
        });
        this.updateAnimOverlay();
        const script = this.findComponent<ScriptComponent<BaseActor>>("script");
        if (script?.hasFunction("AnimBegin")) script.call("AnimBegin", [clip.name]);

        return true;
    }

    protected getAnimBlend(channel: number): AnimBlend_T {
        if (channel < 0 || channel > 256) return null;
        let blend = this.animBlends.get(channel);

        if (!blend) this.animBlends.set(channel, blend = { alpha: 0, targetAlpha: 0, interval: 0, inTime: 0, bone: "None", globalPose: false, notify: true });

        return blend;
    }

    public setBoneDirection(name: string, roll: number, yaw: number = 0): void {
        for (const mesh of this.meshes as LitSkinnedMesh[])
            if (mesh.skeleton && !(mesh as any).isBoneAttachment && !(mesh as any).sharesSkeleton) mesh.skeleton.setBoneDirection(name, roll, yaw);
    }

    protected updateAnimOverlay(): void {
        let enabled = false;

        for (const [channel, blend] of this.animBlends)
            if (channel > 0 && this.animChannels.has(channel) && (blend.alpha > 0 || blend.interval > 0)) { enabled = true; break; }

        this.mixer.setOverlay(this, enabled);
    }

    public restoreAnimPose(): void {
        if (this.simulationSuspendedAt !== null) return;

        for (const [bone, pose] of this.animPose) {
            bone.position.copy(pose.position);
            bone.quaternion.copy(pose.quaternion);
        }
        this.animPose.clear();
    }

    public applyAnimPose(): void {
        if (this.simulationSuspendedAt !== null) return;

        for (const mesh of this.meshes as LitSkinnedMesh[]) {
            if (!mesh.skeleton || (mesh as any).isBoneAttachment || (mesh as any).sharesSkeleton) continue;
            evaluateDeferredPose(mesh, true);
            mesh.skeleton.clearClipPose();
            for (const channel of this.arrAnimChannels) {
                const animation = this.animChannels.get(channel), blend = this.animBlends.get(channel);
                let alpha = blend.alpha;
                if (blend.inTime > 0 && animation.frame < blend.inTime) alpha *= Math.max(0, animation.frame / blend.inTime);
                const tweenProgress = animation.frame < 0 ? 1 - animation.frame / animation.tweenStart : 1;
                if (!animation.previousClip) alpha *= tweenProgress;
                if (!(alpha > 0)) continue;
                alpha = Math.min(1, alpha);

                const clip = mesh.skeleton.rootBoneSource
                    ? (mesh as any).meshAnimations[animation.clip.name]
                    : animation.clip;
                if (!clip) continue;
                let interpolants = this.cacheAnimInterpolants.get(clip);

                if (!interpolants) {
                    interpolants = new Map(clip.tracks.map((track: KeyframeTrack) => [track.name, (track as any).createInterpolant()]));
                    this.cacheAnimInterpolants.set(clip, interpolants);
                }

                const bones = mesh.skeleton.bones, pivot = bones[Math.max(0, mesh.skeleton.matchRefBone(blend.bone))];
                const time = Math.max(0, animation.frame) * clip.duration;
                let previousInterpolants: Map<string, any> = null;

                if (tweenProgress < 1 && animation.previousClip) {
                    const previousClip = mesh.skeleton.rootBoneSource
                        ? (mesh as any).meshAnimations[animation.previousClip.name]
                        : animation.previousClip;
                    if (previousClip) {
                        previousInterpolants = this.cacheAnimInterpolants.get(previousClip);
                        if (!previousInterpolants) {
                            previousInterpolants = new Map(previousClip.tracks.map((track: KeyframeTrack) => [track.name, (track as any).createInterpolant()]));
                            this.cacheAnimInterpolants.set(previousClip, previousInterpolants);
                        }
                    }
                }
                const previousTime = animation.previousClip ? animation.previousFrame * animation.previousClip.duration : 0;

                for (const bone of bones) {
                    let parent = bone;
                    while (parent && parent !== pivot && parent.isBone) parent = parent.parent as Bone;
                    if (parent !== pivot) continue;

                    const pos = interpolants.get(bone.name + ".position"), rot = interpolants.get(bone.name + ".quaternion");
                    if (!pos && !rot) continue;
                    if (!this.animPose.has(bone)) {
                        let pose = this.cacheAnimPose.get(bone);
                        if (!pose) this.cacheAnimPose.set(bone, pose = { position: new Vector3(), quaternion: new Quaternion() });
                        pose.position.copy(bone.position);
                        pose.quaternion.copy(bone.quaternion);
                        this.animPose.set(bone, pose);
                    }
                    if (pos && !(blend.globalPose && bone === pivot && bone !== bones[0])) {
                        tmpBlendPosition.fromArray(pos.evaluate(time));
                        const previous = previousInterpolants?.get(bone.name + ".position");
                        if (previous) tmpBlendPosition.lerp(tmpBlendPreviousPosition.fromArray(previous.evaluate(previousTime)), 1 - tweenProgress);
                        bone.position.lerp(tmpBlendPosition, alpha);
                    }
                    if (rot) {
                        tmpBlendQuaternion.fromArray(rot.evaluate(time));
                        const previous = previousInterpolants?.get(bone.name + ".quaternion");
                        if (previous) tmpBlendQuaternion.slerp(tmpBlendAncestor.fromArray(previous.evaluate(previousTime)), 1 - tweenProgress);
                        if (blend.globalPose && bone === pivot) {
                            tmpBlendParent.identity();
                            for (let ancestor = bone.parent as Bone; ancestor && ancestor.isBone; ancestor = ancestor.parent as Bone) {
                                const rotation = interpolants.get(ancestor.name + ".quaternion");
                                if (rotation) tmpBlendQuaternion.premultiply(tmpBlendAncestor.fromArray(rotation.evaluate(time)));
                                tmpBlendParent.premultiply(ancestor.quaternion);
                            }
                            tmpBlendQuaternion.premultiply(tmpBlendParent.invert());
                        }
                        bone.quaternion.slerp(tmpBlendQuaternion, alpha);
                    }
                }
            }
        }
    }

    protected updateAnimChannels(deltaTime: number): void {
        if (!(deltaTime > 0) || this.simulationSuspendedAt !== null) return;

        for (const [channel, blend] of this.animChannels) {
            const params = this.animBlends.get(channel);
            if (params.interval > 0) {
                params.alpha += (params.targetAlpha - params.alpha) * Math.min(1, deltaTime / params.interval);
                params.interval = Math.max(0, params.interval - deltaTime);
            }
            if (!this.isAnimating(channel)) continue;

            let seconds = deltaTime;

            if (blend.frame < 0) {
                const remaining = -blend.frame / blend.tweenRate;

                if (seconds < remaining) {
                    blend.frame = Math.fround(blend.frame + blend.tweenRate * seconds);
                    continue;
                }

                seconds -= remaining;
                blend.frame = 0;
            }

            const script = this.findComponent<ScriptComponent<BaseActor>>("script");
            if (blend.rate === 0) {
                if (script && params.notify) script.call("AnimEnd", [channel]);
                continue;
            }

            let rate = blend.rate;
            if (rate < 0) {
                const velocity = this.getParent().getUnrealScriptProperty("Velocity") as Vector3Arr;
                rate = Math.max(0.3, Math.hypot(velocity[0], velocity[1], velocity[2]) * -rate);
            }
            const oldFrame = blend.frame, frame = oldFrame + rate * seconds;

            if (blend.loop) blend.frame = Math.fround(frame % 1);
            else {
                blend.frame = Math.fround(Math.min(frame, blend.lastFrame));
                if (frame >= blend.lastFrame) blend.rate = 0;
            }
            if (params.notify) {
                const notifications = (blend.clip as any).animationNotifies as IAnimationNotifyDecodeInfo[];
                if (notifications)
                    for (const notify of notifications)
                        if (oldFrame < notify.time && frame >= notify.time) this.dispatchEvent(ANIMATION_NOTIFY_EVENT, notify);
                if (oldFrame < blend.lastFrame && frame >= blend.lastFrame && script) script.call("AnimEnd", [channel]);
            }
        }
        if (this.animBlends.size) this.updateAnimOverlay();
    }

    public setBoneScale(name: string | number, scale: number): void {
        const key = typeof name === "number" ? name : name.toLowerCase();
        let scaler = this.boneScalers.get(key);

        if (scale === 1) {
            if (scaler) for (const [bone, original] of scaler.bones) bone.scale.copy(original);
            this.boneScalers.delete(key);
            return;
        }

        if (!scaler) this.boneScalers.set(key, scaler = { scale, bones: new Map() });
        scaler.scale = scale;

        for (const mesh of this.meshes) {
            const skeleton = (mesh as LitSkinnedMesh).skeleton;
            if (!skeleton) continue;
            const index = typeof name === "number" ? name : skeleton.matchRefBone(name);
            if (index < 0 || index >= skeleton.bones.length) continue;
            skeleton.requireBone(index);
            const bone = skeleton.bones[index];
            if (!scaler.bones.has(bone)) scaler.bones.set(bone, bone.scale.clone());
            bone.scale.copy(scaler.bones.get(bone)).multiplyScalar(scale);
        }
    }

    public setMeshes(meshes: Mesh[], preserveAnimation: boolean = false, replacesResource: boolean = false): void {
        const parent = this.getParent();
        const skeletons: LocalSpaceSkeleton[] = [];
        const retainUnbound = replacesResource ? (object: Object3D, name: string, absolute: boolean) => {
            if (!this.arrUnboundAttachments) this.arrUnboundAttachments = [];
            if (!this.unboundAttachmentRoot) {
                this.unboundAttachmentRoot = new Object3D();
                this.unboundAttachmentRoot.visible = false; // FDynamicActor::Render C4 0x1061ece0 skips unresolved attachments.
                parent.add(this.unboundAttachmentRoot);
            }

            this.arrUnboundAttachments.push({ object: new WeakRef(object), name, absolute, position: object.position.clone(), rotation: object.quaternion.clone(), scale: object.scale.clone() });
            return this.unboundAttachmentRoot;
        } : null;

        for (const mesh of meshes) {
            const skeleton = (mesh as any).skeleton as LocalSpaceSkeleton;

            if (skeleton && !skeletons.includes(skeleton)) skeletons.push(skeleton);
        }
        for (const mesh of this.meshes) {
            const skeleton = (mesh as any).skeleton as LocalSpaceSkeleton;

            if (skeleton && !skeletons.includes(skeleton)) skeleton.transferAttachments(skeletons, retainUnbound);
        }

        const wasSuspended = this.simulationSuspendedAt !== null;

        this.setSimulationEnabled(true);
        this.restoreAnimPose();
        if (preserveAnimation) this.replaceMeshActions(meshes);
        else this.stop();

        for (const scaler of this.boneScalers.values()) {
            for (const [bone, scale] of scaler.bones) bone.scale.copy(scale);
            scaler.bones.clear();
        }

        const resources = new Set<Material | Texture>();

        for (const mesh of meshes) this.renderManager.retainGeometry(mesh.geometry);
        this.renderManager.retainMeshResources(meshes, resources);
        for (const mesh of this.meshes) {
            parent.remove(mesh);
            this.mixer.uncacheRoot(mesh);
            this.renderManager.releaseGeometry(mesh.geometry);
        }
        this.disposeSkeletons();
        this.renderManager.releaseMeshResources(this.meshResources);

        this.meshes = meshes;
        this.meshResources = resources;

        for (const mesh of meshes) {
            (mesh as any).hasStartedAnimation = true;
            mesh.frustumCulled = false;
            parent.add(mesh);
        }
        if (this.arrUnboundAttachments) this.arrUnboundAttachments = this.arrUnboundAttachments.filter(entry => {
            const child = entry.object.deref();

            if (!child || child.parent !== this.unboundAttachmentRoot) return false;
            if (!skeletons.some(skeleton => skeleton.attachObject(child, entry.name, entry.absolute))) return true;

            child.position.copy(entry.position);
            child.quaternion.copy(entry.rotation);
            child.scale.copy(entry.scale);
            return false;
        });

        for (const [name, scaler] of this.boneScalers) this.setBoneScale(name, scaler.scale);

        if (preserveAnimation && wasSuspended) this.setSimulationEnabled(false);
        this.placeMeshes();
        this.dispatchEvent(MESHES_CHANGED_EVENT, meshes);
        this.renderManager.invalidatePawnLighting(parent);
    }

    public detachUnboundAttachment(object: Object3D): boolean {
        const index = this.arrUnboundAttachments?.findIndex(entry => entry.object.deref() === object) ?? -1;

        if (index < 0) return false;

        this.arrUnboundAttachments.splice(index, 1);
        object.removeFromParent();
        return true;
    }

    protected replaceMeshActions(meshes: Mesh[]): void {
        const notify = this.animationNotifyAction;
        const source = notify ? notify.getRoot() as Mesh : this.meshes.find(mesh => this.currAnimations.has(mesh));
        let nextNotify: AnimationAction = null;

        if (source) {
            const current = this.currAnimations.get(source);
            const previous = this.prevAnimations.get(source) || [];

            for (const mesh of meshes) {
                if ((mesh as any).isBoneAttachment || (mesh as any).sharesSkeleton) continue;

                const action = this.copyMeshAction(current, mesh);

                if (action) {
                    this.currAnimations.set(mesh, action);
                    if (!nextNotify && current === notify) nextNotify = action;
                }

                const fading: AnimationAction[] = [];
                for (const old of previous) {
                    if (!old.enabled) continue;
                    const action = this.copyMeshAction(old, mesh);
                    if (action) fading.push(action);
                }
                this.prevAnimations.set(mesh, fading);
            }
        }

        for (const mesh of this.meshes) {
            const previous = this.prevAnimations.get(mesh);
            const current = this.currAnimations.get(mesh);

            if (previous) for (const action of previous) action.stop();
            if (current) current.stop();
        }
        for (const action of this.tweenTimeScales.keys())
            if (this.meshes.includes(action.getRoot() as Mesh)) this.tweenTimeScales.delete(action);

        this.animationNotifyAction = nextNotify;
        this.updateTweenRegistration();
    }

    protected copyMeshAction(source: AnimationAction, mesh: Mesh): AnimationAction {
        if (!source.isScheduled()) return null;

        const sourceClip = source.getClip(), skeleton = (mesh as LitSkinnedMesh).skeleton;
        let clip = sourceClip;

        if (skeleton?.rootBoneSource) {
            const animations = (mesh as any).meshAnimations as Record<string, AnimationClip>;
            const name = Object.keys(animations).find(name => name.toLowerCase() === sourceClip.name.toLowerCase());

            if (!name) return null;

            clip = source.loop === LoopOnce ? getOnceAnimation(animations[name]) : animations[name];
        } else if (skeleton?.unlinkedTracks) {
            const original = cacheTweenTwins.get(sourceClip)?.[0] ?? sourceClip;
            const linked = getLinkedAnimation(original, skeleton.unlinkedTracks);

            if (linked !== original) clip = linked;
        }
        if ((skeleton?.rootBoneSource || clip !== sourceClip) && this.mixer.existingAction(clip, mesh)?.isScheduled()) clip = getTweenTwin(clip, this.mixer, mesh);

        const action = this.mixer.clipAction(clip, mesh);
        const durationScale = sourceClip.duration > 0 ? clip.duration / sourceClip.duration : 1;
        const tweenRate = this.tweenTimeScales.get(source);

        copyActionPlayback(source, action, durationScale);
        if (tweenRate !== undefined) this.tweenTimeScales.set(action, tweenRate * durationScale);

        return action;
    }

    protected disposeSkeletons(): void {
        const skeletons = new Set<Skeleton>();

        for (const mesh of this.meshes) if ((mesh as any).skeleton) skeletons.add((mesh as any).skeleton);
        for (const skeleton of skeletons) skeleton.dispose();
    }

    protected placeMeshes(): void {
        const parent = this.getParent();
        const collisionHeight = parent.getCollisionHeight();
        const drawScale = parent.scriptClassId ? parent.getUnrealScriptProperty("DrawScale") as number : 1;
        const drawScale3D = parent.scriptClassId ? parent.getUnrealScriptProperty("DrawScale3D") as Vector3Arr : [1, 1, 1];

        // USubSkeletalMeshInstance::MeshToWorld 0x946885..0x9468d9 combines actor and mesh scale before rotation.
        for (const mesh of this.meshes as LitSkinnedMesh[]) {
            mesh.scale.fromArray(drawScale3D).multiply(mesh.meshScale).multiplyScalar(drawScale);
            mesh.position.z = collisionHeight;
        }
    }

    public getBoneWorldPosition(name: string | number, target: Vector3, offset?: Vector3): Vector3 {
        for (const mesh of this.meshes) {
            const skeleton = (mesh as any).skeleton as LocalSpaceSkeleton;

            if (!skeleton) continue;

            const index = typeof name === "number" ? name : skeleton.matchRefBone(name);

            if (skeleton.bones[index]) return skeleton.getBoneWorldPosition(index, target, offset);
        }

        throw new Error(`${this.getParent().type} has no '${name}' bone.`);
    }

    public getBoneWorldMatrix(name: string | number, target: Matrix4, fallback?: number): Matrix4 {
        for (const mesh of this.meshes) {
            const skeleton = (mesh as any).skeleton as LocalSpaceSkeleton;

            if (!skeleton) continue;

            let index = typeof name === "number" ? name : skeleton.matchRefBone(name);

            if (index < 0 && fallback !== undefined) index = fallback;
            if (skeleton.bones[index]) return skeleton.getBoneWorldMatrix(index, target);
        }

        throw new Error(`${this.getParent().type} has no '${name}' bone.`);
    }

    public setMeshAnimations(mesh: LitSkinnedMesh): void {
        this.meshes = [mesh];
        this.actorAnimations = (mesh as any).meshAnimations;
        this.cacheAnimationNames.clear();
        this.isAnimationsInit = true;
        (mesh as any).hasStartedAnimation = true;
    }

    public setAnimations(animations: Record<string, AnimationClip>): void {
        this.stop();
        this.getComponent<any>("pawnMovement").resetAnimationState();
        this.actorAnimations = animations;
        this.cacheAnimationNames.clear();
    }

    public setBasicAnimation(key: PawnMovementState_T, animationName: string): void {
        const resolvedName = this.findAnimationName(animationName);

        if (!resolvedName) throw new Error(`'${animationName}' is not available.`);
        if (!(key in this.basicActorAnimations)) throw new Error(`'${key}' is not a valid basic actor animation`);

        (this.basicActorAnimations as any)[key] = resolvedName;
    }

    public playMovement(state: PawnMovementState_T, tweenTime: number = this.getMovementTweenTime(state)): void {
        const fishing = state === "idle" ? this.findComponent<PawnFishingComponent>("pawnFishing") : null;
        const fishingAnimation = fishing && fishing.getIdleAnimationName();
        const animation = fishingAnimation || this.getMovementAnimation(state);

        if (state === "turning" && animation.toLowerCase() === "none") return;

        this.play(animation, tweenTime, this.getMovementRate(state, fishingAnimation));
    }

    protected getMovementTweenTime(state: PawnMovementState_T): number { // APawn::UpdateMovementAnimation C4 0x105ebd60
        if (state === "idle" || state === "swimmingIdle") return IDLE_TWEEN_TIME;
        if (state === "swimming") return SWIM_TWEEN_TIME;

        const swim = this.actorAnimations[this.basicActorAnimations.swimming];
        return (state === "walking" || state === "running") && swim && swim !== this.actorAnimations[this.basicActorAnimations[state]] && this.animationNotifyAction?.getClip() === swim ? SWIM_END_TWEEN_TIME : MOVEMENT_TWEEN_TIME;
    }

    protected getMovementAnimation(state: PawnMovementState_T): string {
        if (state !== "turning") return this.basicActorAnimations[state];

        const parent = this.getParent();
        const isRiding = parent.getUnrealScriptProperty("bRide");

        return (parent.getUnrealScriptProperty(isRiding ? "RiderWaitAnimName" : "TurnAnimName") as string[])[parent.getUnrealScriptProperty(isRiding ? "CurRideType" : "CurWeaponType") as number];
    }

    public getMovementRate(state: PawnMovementState_T, fishingAnimation: string): number {
        const parent = this.getParent();
        const isScaled = fishingAnimation || (state === "idle" || state === "turning" || state === "swimmingIdle" || state === "walking" || state === "running" || state === "swimming" || state === "falling") && parent.scriptClassId;
        let rate = isScaled ? parent.getUnrealScriptProperty("NonAttackSpeedRate") as number : 1;

        if ((state === "walking" || state === "running") && parent.scriptClassId) {
            const rates = parent.getUnrealScriptProperty(state === "walking" ? "WalkAnimRate" : "RunAnimRate") as number[];
            const weaponRate = rates[parent.getUnrealScriptProperty("CurWeaponType") as number];

            if (weaponRate !== 0) rate *= weaponRate;
            if (parent.getUnrealScriptProperty("bNpc") && parent.npcMovementAnimationRate !== 0) rate *= parent.npcMovementAnimationRate;

            const groundSpeed = parent.getUnrealScriptProperty("GroundSpeed") as number;

            if (parent.getUnrealScriptProperty("Environment") === 1 && groundSpeed > 0) rate *= (parent.getUnrealScriptProperty("WaterSpeed") as number) / groundSpeed;
        }

        return rate;
    }

    public isPlayingMovement(state: PawnMovementState_T): boolean {
        const action = this.animationNotifyAction;

        const fishing = state === "idle" ? this.findComponent<PawnFishingComponent>("pawnFishing") : null;
        const fishingAnimation = fishing && fishing.getIdleAnimationName();
        const animation = this.getMovementAnimation(state);

        if (state === "turning" && animation.toLowerCase() === "none") return true;

        const clip = fishingAnimation ? this.getAnimationClip(fishingAnimation) : state === "turning" ? this.getAnimationClip(animation) : this.actorAnimations[animation];

        return !!action && action.enabled && action.isScheduled() && (action.getClip() === clip || cacheTweenTwins.get(clip)?.includes(action.getClip())) && (this.tweenTimeScales.get(action) ?? action.getEffectiveTimeScale()) === this.getMovementRate(state, fishingAnimation);
    }

    public setDeathAnimationFromScript(): void {
        const parent = this.getParent();
        const script = this.findComponent<ScriptComponent<BaseActor>>("script");

        if (!script) throw new Error(`${parent.type} has no UnrealScript runtime.`);

        const oldWeaponType = parent.getUnrealScriptProperty("CurWeaponType");
        let invalidAnimationName: string = null;

        try {
            for (let weaponType = 0; weaponType < 8; weaponType++) {
                parent.setUnrealScriptProperty("CurWeaponType", weaponType);

                const animationName = script.call("GetDeathAnimName");

                if (typeof animationName !== "string") throw new Error(`${parent.type} has invalid death animation '${animationName}'.`);
                if (animationName.toLowerCase() === "none") continue;

                const resolvedName = Object.keys(this.actorAnimations).find(name => name.toLowerCase() === animationName.toLowerCase());

                if (!resolvedName) {
                    invalidAnimationName = animationName;
                    continue;
                }

                this.setBasicAnimation("dying", resolvedName);
                return;
            }
        } finally {
            parent.setUnrealScriptProperty("CurWeaponType", oldWeaponType);
        }

        if (invalidAnimationName) throw new Error(`'${invalidAnimationName}' is not available.`);
    }

    public init(): void {
        this.isAnimationsInit = true;
        if (this.findComponent<NpcLifecycleComponent>("npcLifecycle")?.isDead()) this.playDeath();
        else this.play(this.basicActorAnimations.idle, IDLE_TWEEN_TIME);
    }

    public playEnter(animationName: string): void {
        if (animationName && animationName.toLowerCase() !== "none") this.play(animationName, MOVEMENT_TWEEN_TIME, 1, false, true);
    }

    public playDeath(animationName: string = this.basicActorAnimations.dying, tweenTime: number = MOVEMENT_TWEEN_TIME, loop: boolean = false): void { this.play(animationName, tweenTime, 1, loop, true, true); }

    public onAnimationFinished(action: AnimationAction, isDying: boolean): boolean {
        if (action !== this.animationNotifyAction) return false;

        this.onUpdate(0, 0);
        if (action !== this.animationNotifyAction) return true;
        if (isDying) return true;

        this.animationNotifyTime = 0;

        const script = this.findComponent<ScriptComponent<BaseActor>>("script");

        if (script && this.animBlends.get(0)?.notify !== false) {
            script.call("AnimEnd", [0]);

            if (this.animationNotifyAction !== action) return true;
        }

        this.animationNotifyAction = null;

        return true;
    }

    public isPlayingOneShot(animationName: string): boolean {
        const action = this.animationNotifyAction;

        return this.isAnimating() && action.loop === LoopOnce && action.getClip().name.toLowerCase() === animationName.toLowerCase();
    }

    public play(animationName: string, tweenTime: number = MOVEMENT_TWEEN_TIME, rate: number = 1, loop: boolean = true, restart: boolean = false, isDeathAnimation: boolean = false): void {
        if (!this.isAnimationsInit) return;
        if (!isDeathAnimation && this.findComponent<NpcLifecycleComponent>("npcLifecycle")?.isDead()) return;
        if (this.isFrozen && !isDeathAnimation && this.animationNotifyAction) return;

        const resolvedName = this.findAnimationName(animationName);

        if (!resolvedName) return; // USkeletalMeshInstance::PlayAnim 0x10673a68 returns false for missing sequences.

        const sourceClip = this.actorAnimations[resolvedName];
        const suspended = this.simulationSuspendedAt !== null;
        if (suspended) this.setSimulationEnabled(true);
        const mixer = this.mixer;
        const tweenEndTime = mixer.time + Math.max(0, tweenTime);
        let notifyAction: AnimationAction = null;
        let didBegin = false;

        for (const mesh of this.meshes) {
            if ((mesh as any).isBoneAttachment) continue; // rides the bone it hangs off, its own skeleton is untouched by this clip
            if ((mesh as any).sharesSkeleton) continue; // skinned off the bodypart that owns the bone tree, one action drives both

            const prevActs = this.prevAnimations.get(mesh) || [];
            const currAct = this.currAnimations.get(mesh) || null;
            const meshAnimations = (mesh as any).meshAnimations as Record<string, AnimationClip>;
            const skeleton = (mesh as LitSkinnedMesh).skeleton;
            const meshClip = skeleton?.rootBoneSource
                ? meshAnimations[Object.keys(meshAnimations).find(name => name.toLowerCase() === resolvedName.toLowerCase())]
                : sourceClip;

            if (!meshClip) {
                for (const action of prevActs) action.stop();
                if (currAct) currAct.stop();
                continue;
            }

            let clip = loop ? meshClip : getOnceAnimation(meshClip);
            if (skeleton?.unlinkedTracks && !skeleton.rootBoneSource) clip = getLinkedAnimation(clip, skeleton.unlinkedTracks);
            const twins = cacheTweenTwins.get(clip);
            let nextAct = currAct && twins && twins.includes(currAct.getClip()) ? currAct : mixer.clipAction(clip, mesh);

            if (currAct === nextAct && tweenTime > 0 && (restart || nextAct.paused) && nextAct.isScheduled() && nextAct.enabled)
                nextAct = mixer.clipAction(getTweenTwin(nextAct.getClip(), mixer, mesh), mesh);
            else if (currAct !== nextAct && tweenTime > 0 && prevActs.includes(nextAct) && nextAct.isScheduled() && nextAct.enabled)
                nextAct = mixer.clipAction(getTweenTwin(nextAct.getClip(), mixer, mesh), mesh);

            if (!notifyAction) notifyAction = nextAct;

            const timeScale = meshClip === sourceClip ? rate : rate * clip.duration / sourceClip.duration;

            if (this.tweenTimeScales.has(nextAct)) this.tweenTimeScales.set(nextAct, timeScale);
            else nextAct.setEffectiveTimeScale(timeScale);
            nextAct.setLoop(loop ? LoopRepeat : LoopOnce, loop ? Infinity : 1);
            nextAct.clampWhenFinished = !loop;

            if (currAct === nextAct) {
                if (restart || !nextAct.isScheduled() || !nextAct.enabled || nextAct.paused) {
                    nextAct.reset();
                    if (tweenTime > 0) this.holdFirstFrame(nextAct, timeScale);
                    nextAct.play();
                    didBegin = true;
                }
                continue;
            }

            this.currAnimations.set(mesh, nextAct);

            nextAct.reset();
            nextAct.play();

            const fadingActs = prevActs.filter(action => action !== nextAct && fadeOutAction(action, tweenTime));

            if (currAct && fadeOutAction(currAct, tweenTime)) fadingActs.push(currAct);
            if (fadingActs.length > 0) nextAct.fadeIn(tweenTime);

            this.prevAnimations.set(mesh, fadingActs);

            // Engine.dll PlayAnim 0x943c41 / UpdateAnimation 0x94a549: tween before frame zero.
            if (tweenTime > 0) this.holdFirstFrame(nextAct, timeScale);
            didBegin = true;
        }

        if (this.animationNotifyAction !== notifyAction || didBegin) {
            this.animationNotifyAction = notifyAction;
            this.animationNotifyTime = notifyAction ? notifyAction.time : 0;
        }

        if (didBegin) this.animationTweenEndTime = tweenEndTime;

        const equipment = this.findComponent<PawnEquipmentComponent>("pawnEquipment");
        if (equipment) equipment.playExtraAnimation(animationName, tweenTime, rate, loop, restart);

        const script = this.findComponent<ScriptComponent<BaseActor>>("script");

        if (didBegin && script?.hasFunction("AnimBegin")) script.call("AnimBegin", [resolvedName]);
        if (this.isFrozen && !isDeathAnimation) this.freezeActions();
        if (suspended) this.setSimulationEnabled(false);
    }

    protected holdFirstFrame(action: AnimationAction, timeScale: number): void {
        action.setEffectiveTimeScale(0);
        this.tweenTimeScales.set(action, timeScale);
        if (this.tweenTimeScales.size === 1) this.updateTweenRegistration();
    }

    protected updateTweenRegistration(): void {
        this.mixer.setTweening(this, this.tweenTimeScales.size > 0 && !this.isFrozen && this.simulationSuspendedAt === null);
    }

    public stop(): void {
        this.mixer.setTweening(this, false);
        this.tweenTimeScales.clear();

        for (const mesh of this.meshes) {
            if (this.prevAnimations.has(mesh)) for (const action of this.prevAnimations.get(mesh)) action.stop();
            if (this.currAnimations.has(mesh)) this.currAnimations.get(mesh).stop();
        }

        const suspendedAt = this.simulationSuspendedAt;
        this.simulationSuspendedAt = null;
        this.mixer.setOverlay(this, false);
        this.simulationSuspendedAt = suspendedAt;
        this.animPose.clear();
        this.animChannels.clear();
        this.animBlends.clear();
        this.arrAnimChannels.length = 0;
        this.animationNotifyAction = null;
        this.animationNotifyTime = 0;
        this.animationTweenEndTime = 0;
    }

    public release(): void {
        this.setSimulationEnabled(true);
        this.stop();
        for (const name of this.boneScalers.keys()) this.setBoneScale(name, 1);

        for (const mesh of this.meshes) {
            this.mixer.uncacheRoot(mesh);
            this.renderManager.releaseGeometry(mesh.geometry);
        }
        this.disposeSkeletons();
        this.renderManager.releaseMeshResources(this.meshResources);

        this.meshes = [];
        this.arrUnboundAttachments = null;
        if (this.unboundAttachmentRoot) this.unboundAttachmentRoot.removeFromParent();
        this.unboundAttachmentRoot = null;
    }
}

type AnimBlend_T = { alpha: number, targetAlpha: number, interval: number, inTime: number, bone: string, globalPose: boolean, notify: boolean };
type AnimChannel_T = { clip: AnimationClip, loop: boolean, lastFrame: number, rate: number, oldRate: number, frame: number, tweenRate: number, tweenStart: number, previousClip: AnimationClip, previousFrame: number };
type BoneScaler_T = { scale: number, bones: Map<Bone, Vector3> };
type UnboundAttachment_T = { object: WeakRef<Object3D>, name: string, absolute: boolean, position: Vector3, rotation: Quaternion, scale: Vector3 };
type BasicActorAnimations_T = Record<PawnMovementState_T, string>;

export class ExtraMeshAnimationComponent extends AnimationComponent {
    protected stoppedOwner: AnimationAction = null;

    public constructor(renderManager: RenderManager, mesh: LitSkinnedMesh) {
        super(renderManager);

        this.mixer = new SkeletalAnimationMixer(mesh);
        this.mixer.addEventListener("finished", event => this.onAnimationFinished(event.action, false));
        this.setMeshAnimations(mesh);
    }

    protected resolveOwnerAnimation(name: string): string {
        if (this.getAnimationClip(name)) return name;

        const suffix = name.lastIndexOf("_");
        if (suffix < 0) return null;

        return name.slice(0, suffix);
    }

    public playOwnerAnimation(name: string, tween: number, rate: number, loop: boolean, restart: boolean): void {
        const resolved = this.resolveOwnerAnimation(name);
        if (resolved === null) return;
        if (!this.getAnimationClip(resolved)) { this.stop(); return; }

        this.stoppedOwner = null;
        this.play(resolved, tween, rate, loop, restart);
    }

    public copyOwnerAnimation(owner: AnimationAction, deltaTime: number): void {
        if (owner === this.stoppedOwner) return;
        this.stoppedOwner = null;
        if (!owner) return;

        const name = owner.getClip().name;
        const resolved = this.resolveOwnerAnimation(name);
        if (resolved === null) return;

        let action = this.getAction();
        if (!action || action.getClip().name.toLowerCase() !== name.toLowerCase()) {
            if (!this.getAnimationClip(resolved)) { this.stop(); return; }
            this.play(resolved, 0, owner.getEffectiveTimeScale(), owner.loop === LoopRepeat, true);
            action = this.getAction();
        }

        if (!action) return;
        this.mixer.update(deltaTime);
        this.onUpdate(0, deltaTime);
        action.time = owner.getClip().duration > 0 ? owner.time / owner.getClip().duration * action.getClip().duration : 0;
        this.mixer.update(0);
    }

    public stopOwnerAnimation(owner: AnimationAction): void {
        this.stop();
        this.stoppedOwner = owner;
    }

    public stop(): void {
        const mesh = this.meshes[0] as LitSkinnedMesh;

        evaluateDeferredPose(mesh, true);
        super.stop();
        mesh.skeleton.clearClipPose();
    }

    public onDetach(): void {
        this.stop();
        this.mixer.uncacheRoot(this.meshes[0]);
    }
}

export default AnimationComponent;
