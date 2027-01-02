import NWindowStyle from "./nwindow-style";
const arrRotation = Array.from({ length: 360 }, (_, index) => `L2_SkillTime.Rotation_Type.cooltime${index}`);
const arrEnd = Array.from({ length: 9 }, (_, index) => `L2_SkillTime.CooltimeEnd.CooltimeEnd00${index + 1}`);
const FINISH_DURATION = 500;

export class NCCoolTimeIcon {
    public static readonly FINISH_COLOR = NWindowStyle.COOLDOWN_FINISH_TINT;

    public texture: string = null;
    public color = NWindowStyle.NO_TINT;
    public isFinishing = false;
    public isExpired = false;
    protected readonly startedAt: number;
    protected readonly endsAt: number;
    protected readonly duration: number;
    protected readonly firstFrame: number;
    protected finishStartedAt: number = null;

    public constructor(duration: number, remaining: number, currentTime = performance.now()) {
        this.startedAt = currentTime;
        this.duration = duration * 1000;
        this.endsAt = this.startedAt + remaining * 1000;
        this.firstFrame = Math.trunc(360 * (1 - remaining / duration));
        this.update(currentTime);
    }

    public static getTextures() { return [...arrRotation, ...arrEnd]; }
    public static getFinishTextures() { return arrEnd; }

    public update(now: number) {
        if (this.isExpired) return;

        if (this.finishStartedAt !== null) {
            const elapsed = now - this.finishStartedAt;
            if (elapsed <= 0) return;

            this.isFinishing = true;
            this.color = NCCoolTimeIcon.FINISH_COLOR;
            this.isExpired = elapsed > FINISH_DURATION;
            this.texture = this.isExpired ? null : arrEnd[Math.min(arrEnd.length - 1, Math.trunc(elapsed * arrEnd.length / FINISH_DURATION))];
            return;
        }

        const remaining = this.endsAt - now;

        if (remaining < 0) { // NCCoolTimeIcon 0x1001f685..0x1001f6c0 starts the flash and returns no rotation tile.
            this.texture = null;
            if (remaining < -FINISH_DURATION) this.isExpired = true;
            else this.finishStartedAt = now;
            return;
        }

        this.texture = arrRotation[Math.min(arrRotation.length - 1, this.firstFrame + Math.max(0, Math.trunc(arrRotation.length * (now - this.startedAt) / this.duration)))];
    }
}

export default NCCoolTimeIcon;
