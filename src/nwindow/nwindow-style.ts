import { DEFAULT_COLOR, HTML_LINK_COLOR, LABEL_COLOR, WINDOW_TITLE_COLOR } from "@chronicle/nwindow/nwindow-colors";

export class NWindowStyle {
    public static readonly DEFAULT_COLOR: number = DEFAULT_COLOR;
    public static readonly LABEL_COLOR: number = LABEL_COLOR;
    public static readonly CP_COLOR: number = 0xffcaa344;
    public static readonly VALUE_COLOR: number = 0xffb09b79;
    public static readonly MUTED_LABEL_COLOR: number = 0xffa3a3a3;
    public static readonly DISABLED_LABEL_COLOR: number = 0xffa0a0a0;
    public static readonly WINDOW_TITLE_COLOR: number = WINDOW_TITLE_COLOR;
    public static readonly DESCRIPTION_COLOR: number = 0xffb2becf;
    public static readonly GRAY_COLOR: number = 0xff808080;
    public static readonly LIGHT_GRAY_COLOR: number = 0xffb4b4b4;
    public static readonly WHITE_COLOR: number = 0xffffffff;
    public static readonly RED_COLOR: number = 0xffff0000;
    public static readonly GREEN_COLOR: number = 0xff00ff00;
    public static readonly BLUE_COLOR: number = 0xff0000ff;
    public static readonly YELLOW_COLOR: number = 0xffffff00;
    public static readonly CYAN_COLOR: number = 0xff00ffff;
    public static readonly MAGENTA_COLOR: number = 0xffff00ff;
    public static readonly ITEM_ADD_NAME_COLOR: number = 0xffffd969;
    public static readonly PRICE_PINK_COLOR: number = 0xffff80ff;
    public static readonly COOLDOWN_DIGIT_COLOR: number = 0xccdcdcdc;
    public static readonly NO_TINT: number = 0xffffff;
    public static readonly COOLDOWN_FINISH_TINT: number = 0x008080;
    public static readonly MINIMIZED_WINDOW_BLINK_TINT: number = 0xff388080;

    public static readonly CHAT_SHOUT_COLOR: number = 0xffff7200;
    public static readonly CHAT_CLAN_COLOR: number = 0xff7d77ff;
    public static readonly CHAT_TRADE_COLOR: number = 0xffeaa5f5;
    public static readonly CHAT_ALLIANCE_COLOR: number = 0xff77ff99;
    public static readonly CHAT_ANNOUNCEMENT_COLOR: number = 0xff80ffff;
    public static readonly CHAT_COMMANDER_COLOR: number = 0xffffe87b;
    public static readonly CHAT_CHANNEL_COLOR: number = 0xff7b7df2;
    public static readonly CHAT_HERO_COLOR: number = 0xff408cff;
    public static readonly MESSENGER_SPEAKER_COLOR: number = 0xff929292;
    public static readonly MESSENGER_ERROR_COLOR: number = 0xffe37171;

    public static readonly HTML_LINK_COLOR: number = HTML_LINK_COLOR;
    public static readonly HTML_LEVEL_COLOR: number = 0xffffcc00;
    public static readonly ZONE_TITLE_COLOR: number = 0xfff0f0dc;
    public static readonly MAP_GRID_COLOR: number = 0x40000000;
    public static readonly BLACK_COLOR: number = 0xff000000;
    public static readonly TRANSPARENT_COLOR: number = 0x00000000;

    public static readonly CON_LIGHT_RED_COLOR: number = 0xffff9191;
    public static readonly CON_LIGHT_YELLOW_COLOR: number = 0xfffafe91;
    public static readonly CON_LIGHT_GREEN_COLOR: number = 0xffa2ffab;
    public static readonly CON_LIGHT_BLUE_COLOR: number = 0xffa2a8fc;
    public static readonly CHARACTER_TITLE_COLOR: number = 0xffa2f9ec;
    public static readonly NPC_TITLE_COLOR: number = 0xffa9ec9c;
    public static readonly SUMMON_TITLE_COLOR: number = 0xff9cb3ec;
    public static readonly QUEST_DESCRIPTION_COLOR: number = 0xff8c8c8c;
    public static readonly FISHING_STATUS_COLOR: number = 0xffe7dcb6;
    public static readonly SERVER_TRAFFIC_HEAVY_COLOR: number = 0xffff8080;
    public static readonly SERVER_TRAFFIC_NORMAL_COLOR: number = 0xffbfae64;
    public static readonly SERVER_TRAFFIC_LIGHT_COLOR: number = 0xff64a3d9;

    public static readonly STORE_SELL_MATCH_COLOR: number = 0xff3cff3c;
    public static readonly STORE_BUY_MATCH_COLOR: number = 0xff3cffc8;
    public static readonly STORE_MANUFACTURE_MATCH_COLOR: number = 0xffc0ff00;
    public static readonly STORE_PACKAGE_SELL_COLOR: number = 0xff3cc8ff;
    public static readonly STORE_PACKAGE_SELL_MATCH_COLOR: number = 0xff1788f2;
    public static readonly STORE_BUY_BALLOON_COLOR: number = 0xfffdfea5;
    public static readonly STORE_MANUFACTURE_BALLOON_COLOR: number = 0xffffbb33;
    public static readonly STORE_PACKAGE_SELL_BALLOON_COLOR: number = 0xfffc7575;

    public static cssColor(color: number) {
        const rgb = (color & 0xffffff).toString(16).padStart(6, "0"), alpha = color >>> 24;

        return alpha === 0xff ? `#${rgb}` : `#${rgb}${alpha.toString(16).padStart(2, "0")}`;
    }

    public static setCSSVariables(element: HTMLElement) {
        element.style.setProperty("--nwindow-default-color", NWindowStyle.cssColor(NWindowStyle.DEFAULT_COLOR));
        element.style.setProperty("--nwindow-label-color", NWindowStyle.cssColor(NWindowStyle.LABEL_COLOR));
        element.style.setProperty("--nwindow-cp-color", NWindowStyle.cssColor(NWindowStyle.CP_COLOR));
        element.style.setProperty("--nwindow-cp-highlight", NWindowStyle.cssColor(0xffedce75));
        element.style.setProperty("--nwindow-cp-shadow", NWindowStyle.cssColor(0xff927024));
        element.style.setProperty("--nwindow-cp-border", NWindowStyle.cssColor(0xff655231));
        element.style.setProperty("--nwindow-cp-track", NWindowStyle.cssColor(0xff211b12));
    }
}

export default NWindowStyle;
