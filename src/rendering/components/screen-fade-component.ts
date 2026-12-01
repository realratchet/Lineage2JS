import type { IAnimationScreenFadeNotifyDecodeInfo } from "@l2js/engine/contracts/anim-notify";

const MIN_SCREEN_FADE_ALPHA = Math.fround(0.0001);

export class ScreenFadeComponent {
    protected readonly screenFadeElement = document.createElement("div");
    protected screenFadeStartedAt = -1;
    protected screenFadeOutDuration = 0;
    protected screenBlackOutDuration = 0;
    protected screenFadeInDuration = 0;
    protected screenFadeColorAlpha = 1;
    protected screenFadeDone: () => void = null;
    protected screenFadeElapsed = 0;
    protected screenFadeLastTime = 0;

    public constructor(viewport: HTMLElement, protected readonly getCurrentTime: () => number) {

        Object.assign(this.screenFadeElement.style, {
            position: "fixed",
            inset: "0px",
            pointerEvents: "none",
            opacity: "0",
            zIndex: "9999"
        });
        viewport.appendChild(this.screenFadeElement);
    }

    public isActive() { return this.screenFadeStartedAt >= 0; }

    public screenFadeOut(duration: number, color: readonly number[], done: () => void): boolean {
        if (this.screenFadeStartedAt >= 0) return false;

        this.screenFadeBlink({ fadeOutDuration: duration, blackOutDuration: Infinity, fadeInDuration: 0, fadeOutColor: [color[0], color[1], color[2], 255] } as IAnimationScreenFadeNotifyDecodeInfo);
        this.screenFadeElement.style.zIndex = "9";
        this.screenFadeDone = done;
        this.screenFadeElapsed = 0;
        this.screenFadeLastTime = this.screenFadeStartedAt;
        return true;
    }

    public resetScreenFade(): void {
        this.screenFadeStartedAt = -1;
        this.screenFadeDone = null;
        this.screenFadeElement.style.opacity = "0";
    }

    public screenFadeBlink(info: IAnimationScreenFadeNotifyDecodeInfo): boolean {
        // UGameEngine::ScreenFadeBlink (L2.exe 0x825650) rejects a blink while either fade state is active.
        if (this.screenFadeStartedAt >= 0) return false;

        const color = info.fadeOutColor;

        this.screenFadeOutDuration = Math.max(0, info.fadeOutDuration);
        this.screenBlackOutDuration = Math.max(0, info.blackOutDuration);
        this.screenFadeInDuration = Math.max(0, info.fadeInDuration);
        this.screenFadeColorAlpha = color[3] / 255;
        this.screenFadeElement.style.zIndex = "9999";
        this.screenFadeElement.style.backgroundColor = `rgb(${color[0]}, ${color[1]}, ${color[2]})`;
        this.screenFadeStartedAt = this.getCurrentTime();
        return true;
    }

    public update(currentTime: number): void {
        if (this.screenFadeStartedAt < 0) return;

        let time = currentTime - this.screenFadeStartedAt;
        let opacity: number;
        let done: () => void = null;

        if (this.screenFadeDone) {
            const elapsed = this.screenFadeElapsed + Math.fround((currentTime - this.screenFadeLastTime) / 1000) * 1000;

            this.screenFadeElapsed = Math.fround(elapsed);
            this.screenFadeLastTime = currentTime;
            time = this.screenFadeOutDuration > 0 ? Math.max(MIN_SCREEN_FADE_ALPHA, Math.min(1, Math.fround(elapsed / this.screenFadeOutDuration))) * this.screenFadeOutDuration : 0;
        }

        if (time < this.screenFadeOutDuration) {
            opacity = this.screenFadeOutDuration > 0 ? time / this.screenFadeOutDuration : 1;
        } else {
            time -= this.screenFadeOutDuration;

            if (time < this.screenBlackOutDuration) {
                opacity = 1;
                if (this.screenBlackOutDuration === Infinity) {
                    this.screenFadeStartedAt = -1;
                    done = this.screenFadeDone;
                    this.screenFadeDone = null;
                }
            } else {
                time -= this.screenBlackOutDuration;

                if (time < this.screenFadeInDuration) opacity = this.screenFadeInDuration > 0 ? 1 - time / this.screenFadeInDuration : 0;
                else {
                    opacity = 0;
                    this.screenFadeStartedAt = -1;
                }
            }
        }

        this.screenFadeElement.style.opacity = `${opacity * this.screenFadeColorAlpha}`;
        if (done) done();
    }
}

export default ScreenFadeComponent;
