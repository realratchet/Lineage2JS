import type NWindowCanvas from "../nwindow/nwindow-canvas";
import Nameplate from "./nameplate";

export const CHAT_BALLOON_TEXTURES = ["L2UI_ch3.ChatBack.balloon1_1", "L2UI_ch3.ChatBack.balloon1_2", "L2UI_ch3.ChatBack.balloon1_3", "L2UI_ch3.ChatBack.balloon1_4", "L2UI_ch3.ChatBack.balloon2_1", "L2UI_ch3.ChatBack.balloon2_2", "L2UI_ch3.ChatBack.balloon2_3", "L2UI_ch3.ChatBack.balloon2_4"];

export class ChatBalloon extends Nameplate {
    protected text: string = null;
    protected color = 0;
    protected backgroundColor = 0;
    protected isChat = false;

    protected drawBalloon(context: CanvasRenderingContext2D, canvas: NWindowCanvas, textWidth: number): void {
        const { isChat, backgroundColor } = this, half = Math.trunc(textWidth / 2);
        const prefix = isChat ? "L2UI_ch3.ChatBack.balloon1_" : "L2UI_ch3.ChatBack.balloon2_", boxHeight = isChat ? 19 : 32, tailHeight = this.height;

        context.drawImage(canvas.getTintedImage(`${prefix}1`, backgroundColor), 0, 0, 8, boxHeight, 0, 0, 8, boxHeight);
        context.drawImage(canvas.getTintedImage(`${prefix}2`, backgroundColor), 0, 0, 8, boxHeight, 8, 0, half - 8, boxHeight);
        context.drawImage(canvas.getTintedImage(`${prefix}3`, backgroundColor), 0, 0, 8, tailHeight, half, 0, 8, tailHeight);
        context.drawImage(canvas.getTintedImage(`${prefix}2`, backgroundColor), 0, 0, 8, boxHeight, half + 8, 0, textWidth - half - 6, boxHeight);
        context.drawImage(canvas.getTintedImage(`${prefix}4`, backgroundColor), 0, 0, 8, boxHeight, textWidth + 2, 0, 8, boxHeight);
    }

    public setText(canvas: NWindowCanvas, text: string, color: number, isChat: boolean, backgroundColor = 0) { // UCanvas::DrawChatting 0x10518620: black-tinted 8px caps, stretched middle and tail around SmallFont text, 5px padding.
        if (text === this.text && color === this.color && isChat === this.isChat && backgroundColor === this.backgroundColor) return;

        this.text = text;
        this.color = color;
        this.backgroundColor = backgroundColor;
        this.isChat = isChat;

        const lines = text.split("\n"), textWidth = Math.max(...lines.map(line => canvas.measureText(line))), textHeight = lines.length * canvas.getLineHeight();
        const half = Math.trunc(textWidth / 2);

        this.width = Math.ceil(textWidth) + 10;
        this.height = isChat ? 25 : 38;
        const isResized = this.canvas.width !== this.width || this.canvas.height !== this.height;

        this.canvas.width = this.width;
        this.canvas.height = this.height;
        this.center.set(1 - (half + 5) / this.width, 1 - (textHeight + 5) / this.height);

        const context = this.canvas.getContext("2d", { willReadFrequently: true });

        context.imageSmoothingEnabled = false;
        this.drawBalloon(context, canvas, textWidth);
        canvas.renderText(context, 5, 5, color, text);
        if (isResized) {
            this.material.map.dispose();
            this.material.map = this.createTexture();
        } else this.material.map.needsUpdate = true;
    }
}

export default ChatBalloon;
