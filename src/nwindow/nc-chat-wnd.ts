import { SystemMessageGroup_T } from "../assets/decode-worker/decode-protocol";
import { Say2_T } from "@chronicle/network/game-packets";
import NCChatListBox from "@chronicle/nwindow/nc-chat-list-box";
import type NDomLayer from "./ndom";
import type { NDomButton_T, NDomEdit_T } from "./ndom";
import { DEFAULT_CHAT_FILTERS, type ChatFilter_T } from "@chronicle/nwindow/nc-chat-filter-wnd";
import SysString_T from "./sys-string";
import SystemMessage_T from "./system-message";
import NWindowStyle from "./nwindow-style";

const TEX_BACK1 = "L2UI_CH3.ChatWnd.Chatting_Back1";
const TEX_BACK2 = "L2UI_CH3.ChatWnd.Chatting_Back2";
const TEX_BACK3 = "L2UI_CH3.ChatWnd.Chatting_Back3";
const TEX_BACK4 = "L2UI_CH3.ChatWnd.Chatting_Back4";
const TEX_SIZECONTROL = "L2UI_CH3.ChatWnd.Chatting_sizeControl";
const TEX_IME_EN = "L2UI_CH3.ChatWnd.Chatting_IMEen";
const TEX_TAB1 = "L2UI_CH3.ChatWnd.Chatting_Tab1";
const TEX_TAB2 = "L2UI_CH3.ChatWnd.Chatting_Tab2";
const TEX_TAB2_OVER = "L2UI_CH3.ChatWnd.Chatting_Tab2_over";
const TEX_OPTION1 = "L2UI_CH3.ChatWnd.Chatting_Option1";
const TEX_OPTION2 = "L2UI_CH3.ChatWnd.Chatting_Option2";
const TEX_MSN1 = "L2UI_CH3.Msn.chatting_msn5"; // NCChatWnd OnPaint re-skins the button from messenger status; an empty status (no messenger login) is msn5.
const TEX_MSN2 = "L2UI_CH3.Msn.chatting_msn5_down";
const MIN_HEIGHT = 187;
const MAX_HEIGHT = 502;
const RESIZE_STEP = 15;
const DEFAULT_COLOR = NWindowStyle.DEFAULT_COLOR;
const LABEL_COLOR = NWindowStyle.LABEL_COLOR;
const WIDTH = 348;
const WINDOW_NAME = "ChatWnd";
const MAX_CHAT_LENGTH = 99; // Lisvus Say2.runImpl rejects text.length() >= 100.

const TABS: [number, number, string][] = [[SysString_T.AllChat, Say2_T.ALL, ""], [SysString_T.TradeChat, Say2_T.TRADE, "+"], [SysString_T.PartyChat, Say2_T.PARTY, "#"], [SysString_T.ClanChat, Say2_T.CLAN, "@"], [SysString_T.AllianceChat, Say2_T.ALLIANCE, "$"]]; // 0x1005b245..0x1005b2f1 tab sysstring labels; send type per tab from jump table 0x1005a338.

const CHAT_FILTER_TYPES: { [type: number]: keyof ChatFilter_T } = { [Say2_T.ALL]: "normal", [Say2_T.SHOUT]: "shout", [Say2_T.TELL]: "tell", [Say2_T.PARTY]: "party", [Say2_T.CLAN]: "pledge", [Say2_T.TRADE]: "market", [Say2_T.ALLIANCE]: "ally", [Say2_T.HERO_VOICE]: "hero" };

const CHAT_COLORS: { [type: number]: [number, number] } = { [Say2_T.SHOUT]: [NWindowStyle.CHAT_SHOUT_COLOR, Say2_T.SHOUT], [Say2_T.TELL]: [NWindowStyle.MAGENTA_COLOR, Say2_T.TELL], [Say2_T.PARTY]: [NWindowStyle.GREEN_COLOR, Say2_T.PARTY], [Say2_T.CLAN]: [NWindowStyle.CHAT_CLAN_COLOR, Say2_T.CLAN], [Say2_T.PETITION_PLAYER]: [NWindowStyle.CHAT_ANNOUNCEMENT_COLOR, Say2_T.PETITION_PLAYER], [Say2_T.PETITION_GM]: [NWindowStyle.CHAT_ANNOUNCEMENT_COLOR, Say2_T.PETITION_GM], [Say2_T.TRADE]: [NWindowStyle.CHAT_TRADE_COLOR, Say2_T.TRADE], [Say2_T.ALLIANCE]: [NWindowStyle.CHAT_ALLIANCE_COLOR, Say2_T.ALLIANCE], [Say2_T.ANNOUNCEMENT]: [NWindowStyle.CHAT_ANNOUNCEMENT_COLOR, Say2_T.ANNOUNCEMENT], 11: [NWindowStyle.CHAT_SHOUT_COLOR, Say2_T.SHOUT], [Say2_T.PARTYROOM_ALL]: [NWindowStyle.DEFAULT_COLOR, Say2_T.PARTYROOM_ALL], [Say2_T.PARTYROOM_COMMANDER]: [NWindowStyle.CHAT_COMMANDER_COLOR, Say2_T.PARTYROOM_COMMANDER], [Say2_T.CHANNEL_ALL]: [NWindowStyle.CHAT_CHANNEL_COLOR, Say2_T.CHANNEL_ALL], [Say2_T.HERO_VOICE]: [NWindowStyle.CHAT_HERO_COLOR, Say2_T.HERO_VOICE], [Say2_T.CRITICAL_ANNOUNCE]: [NWindowStyle.CYAN_COLOR, Say2_T.CRITICAL_ANNOUNCE] }; // NConsoleWnd 0x1007d200: [color, routed type]; anything missing takes the default branch 0x1007d352 (0xffdcdcdc, type 0).

const CHAT_PREFIXES = new Map<string, number>([["~", Say2_T.ALL], ["～", Say2_T.ALL], ["!", Say2_T.SHOUT], ["！", Say2_T.SHOUT], ["\"", Say2_T.TELL], ["”", Say2_T.TELL], ["#", Say2_T.PARTY], ["＃", Say2_T.PARTY], ["@", Say2_T.CLAN], ["＠", Say2_T.CLAN], ["&", Say2_T.PETITION_PLAYER], ["＆", Say2_T.PETITION_PLAYER], ["*", Say2_T.PETITION_GM], ["＊", Say2_T.PETITION_GM], ["+", Say2_T.TRADE], ["＋", Say2_T.TRADE], ["$", Say2_T.ALLIANCE], ["＄", Say2_T.ALLIANCE], ["%", Say2_T.HERO_VOICE], ["％", Say2_T.HERO_VOICE]]); // Prefix table 0x1023dbb8 (ASCII, fullwidth per type).

function foldName(name: string) { return name.replace(/[A-Z]/g, value => value.toLowerCase()); } // NWindow 0x10171e76: C-locale comparison folds ASCII only.

function isCommand(line: string) { return line.startsWith("/") || line.startsWith("／"); }

export class NCChatWnd { // NCChatWnd (vtable 0x101acbc8): NCConsole 0x10062948 SetWindow(0, H - 187, 348, 187), bottom anchored.
    public static getTextures(): string[] { return [TEX_BACK1, TEX_BACK2, TEX_BACK3, TEX_BACK4, TEX_SIZECONTROL, TEX_IME_EN, TEX_TAB1, TEX_TAB2, `?${TEX_TAB2_OVER}`, TEX_OPTION1, TEX_OPTION2, `?${TEX_OPTION1}_over`, TEX_MSN1, TEX_MSN2, `?${TEX_MSN1}_over`, ...NCChatListBox.getTextures()]; }

    public readonly element: HTMLDivElement;
    protected readonly loadingStatus = document.createElement("div");
    protected loadingAssetCount = 0;
    protected readonly lists: NCChatListBox[] = [];
    protected readonly systemPane: NCChatListBox;
    protected oldChatting = true;
    protected systemMsgWnd = false;
    protected systemMsgWndDamage = true;
    protected systemMsgWndExpendableItem = true;
    protected readonly rows: HTMLDivElement;
    protected readonly back4: HTMLDivElement;
    protected readonly back1: HTMLDivElement;
    protected readonly imeMode: HTMLDivElement;
    protected readonly tabs: NDomButton_T[] = [];
    protected readonly arrTabLabels: HTMLDivElement[] = [];
    protected readonly optionButton: NDomButton_T;
    protected readonly messengerButton: NDomButton_T;
    protected readonly editBox: NDomEdit_T;
    protected selected = 0;
    protected height = MIN_HEIGHT;
    protected resizeDelta = 0;
    protected filters: ChatFilter_T[];
    protected readonly tellTargets: string[] = [];
    protected tellTargetIndex = -1;
    protected isReplyMode = false;
    protected readonly arrSentMessages: string[] = [];
    protected sentMessageIndex = 0;
    protected draftMessage = "";

    public onSend: (text: string, type: number, target: string) => void = null;
    public onBuildCommand: (command: string) => void = null;
    public onCommand: (command: string, isShift: boolean) => void = null;
    public onExpandText: (text: string) => string = null;
    public onHideOptions: () => void = null;
    public onFriends: () => void = null;
    public onOptions: (index: number) => void = null;

    public constructor(protected readonly layer: NDomLayer, protected readonly filterWindow: HTMLElement) {
        const W = WIDTH, H = MIN_HEIGHT, manager = layer.getManager();
        const saved = localStorage.getItem("chatFilters");

        this.filters = saved === null ? DEFAULT_CHAT_FILTERS.map(filter => ({ ...filter })) : JSON.parse(saved);
        if (!Array.isArray(this.filters) || this.filters.length !== TABS.length || this.filters.some(filter => !filter || Object.keys(DEFAULT_CHAT_FILTERS[0]).some(key => typeof filter[key as keyof ChatFilter_T] !== "boolean"))) throw new Error(`Invalid chat filters.`);

        this.element = layer.createWindow(0, 0, W, H);
        this.element.hidden = true;
        this.element.classList.add("ndom-opaque");
        this.loadingStatus.className = "chat-loading-status";
        this.loadingStatus.textContent = "Loading assets…";
        this.loadingStatus.hidden = true;
        this.loadingStatus.setAttribute("role", "status");
        this.element.appendChild(this.loadingStatus);
        layer.tile(this.element, 0, 0, 348, 18, 0, 0, 348, 18, TEX_BACK2); // OnPaint 0x100544a0: 1:1 stacked tiles, Back3 rows = int((H - 82) / 15).
        layer.tile(this.element, 0, -3, 24, 10, 0, 0, 24, 10, TEX_SIZECONTROL);
        this.rows = layer.createWindow(0, 18, W, 0, this.element);
        this.back4 = layer.tile(this.element, 0, 0, 348, 18, 0, 0, 348, 18, TEX_BACK4);
        this.back1 = layer.tile(this.element, 0, 0, 348, 46, 0, 0, 348, 46, TEX_BACK1);
        this.imeMode = layer.tile(this.element, 24, 0, 15, 15, 0, 0, 15, 15, TEX_IME_EN); // IME mode 0x10064b10 has no browser equivalent; drawn as mode 1 (IMEen).

        for (let i = 0; i < TABS.length; i++) {
            const list = new NCChatListBox(layer, this.element, 0, 0, W - 10, H - 46);

            list.setVisible(i === 0);
            this.lists.push(list);
        }

        this.systemPane = new NCChatListBox(layer, this.element, 0, -130, W, 125, true); // 0x1005b165 hidden at create; ShowWindow 0x10053c2a keeps it hidden unless GL2SystemMsgWnd.
        this.systemPane.setVisible(false);

        TABS.forEach(([labelId], index) => {
            const texture = index === 0 ? TEX_TAB1 : TEX_TAB2, label = manager.getSysString(labelId);
            const tab = layer.button(this.element, 23 + index * 64, 0, 64, 23, texture, texture, texture, null, null, isDown => { if (isDown) this.onTabClick(index); });
            const caption = layer.text(tab, label, LABEL_COLOR, undefined, Math.trunc(64 * 0.5 + 2 - Math.trunc(layer.measureText(label) / 2)), Math.trunc(23 * 0.5 + 1 - Math.trunc(manager.canvas.getLineHeight() / 2)));

            this.tabs.push(tab);
            this.arrTabLabels.push(caption);
            this.updateTabTexture(index);
        });

        this.optionButton = layer.button(this.element, 5, 0, 15, 15, TEX_OPTION1, TEX_OPTION2, null, null, () => { if (this.onOptions) this.onOptions(this.selected); });
        this.messengerButton = layer.button(this.element, 5, 0, 15, 15, TEX_MSN1, TEX_MSN2, null, null, () => { if (this.onFriends) this.onFriends(); });
        this.messengerButton.setAttribute("aria-label", manager.getSysString(SysString_T.Friends));
        this.editBox = layer.edit(this.element, 39, 0, 303, 16);
        this.bindChatLength();
        this.editBox.input.addEventListener("keydown", event => {
            if (event.isComposing) return;

            if (event.key === "Enter") this.submit(this.editBox.getValue(), event.shiftKey);
            if (event.key === "Escape") this.editBox.input.blur();
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                event.preventDefault();
                if (this.isReplyMode) this.selectTell(event.key === "ArrowUp");
                else this.selectSentMessage(event.key === "ArrowUp");
            }
        });
        this.editBox.input.addEventListener("input", event => {
            const input = event as InputEvent;

            if (input.isComposing || input.inputType !== "insertText" || input.data !== "\"" || this.editBox.input.selectionStart !== 1) return;

            const target = this.tellTargets[this.tellTargets.length - 1];

            if (target) this.editBox.appendValue(target + " ");
            this.isReplyMode = true;
        });
        this.createResizeFrame();
        this.element.addEventListener("wheel", event => {
            if (!this.systemPane.element.contains(event.target as Node) && !this.lists.some(list => list.element.contains(event.target as Node))) this.lists[this.selected].onWheel(Math.sign(event.deltaY));
        });
        this.element.appendChild(this.filterWindow);
        this.setPledgeChat(0, 0);
        this.layout();
    }

    protected bindChatLength() {
        const input = this.editBox.input;
        let value = input.value, start = 0, end = 0, direction = input.selectionDirection;

        const saveEdit = () => {
            value = input.value;
            start = input.selectionStart;
            end = input.selectionEnd;
            direction = input.selectionDirection;
        };
        const checkEdit = (isPasted = false) => {
            if (this.isChatTooLong(input.value)) {
                this.editBox.setValue(value);
                input.setSelectionRange(start, end, direction);
                if (isPasted) this.showChatLengthLimit();
            } else saveEdit();
        };

        input.addEventListener("beforeinput", event => {
            if (event.isComposing) return;

            saveEdit();
            if (!event.cancelable || event.inputType !== "insertText" && event.inputType !== "insertFromPaste") return;

            const text = event.data ?? event.dataTransfer?.getData("text/plain");

            if (!text || !this.isChatTooLong(value.slice(0, start) + text.replace(/[\r\n]/g, "") + value.slice(end))) return;

            event.preventDefault();
            if (event.inputType === "insertFromPaste") this.showChatLengthLimit();
        });
        input.addEventListener("compositionstart", saveEdit);
        input.addEventListener("compositionend", () => checkEdit());
        input.addEventListener("input", event => {
            const input = event as InputEvent;

            if (!input.isComposing) checkEdit(input.inputType === "insertFromPaste" || input.inputType === "insertFromDrop");
        }, true);
    }

    protected isChatTooLong(line: string) {
        return !isCommand(line) && (this.parseChat(line)?.text.length ?? line.length) > MAX_CHAT_LENGTH;
    }

    protected showChatLengthLimit() {
        const manager = this.layer.getManager(), id = SystemMessage_T.TextLimit80Characters;

        this.addSystemMessage(`Chat messages can be up to ${MAX_CHAT_LENGTH} characters.`, manager.strings.systemMessageColors[id] ?? NWindowStyle.VALUE_COLOR, SystemMessageGroup_T.AlwaysVisible);
        manager.playSystemMessageSound(id);
    }

    protected createResizeFrame() { // NCResizeFrame 0xf007 (0x1005aab6): drag feeds OnResizeWnd; dragging up grows the window.
        const frame = this.layer.createWindow(0, -3, 24, 13, this.element);

        this.layer.bindResizeCursor(frame, 5, "ns-resize", event => {
            event.preventDefault();
            let lastY = this.layer.toUI(event.clientY);

            return move => {
                const y = this.layer.toUI(move.clientY);

                this.onResizeWnd(lastY - y);
                lastY = y;
            };
        });
    }

    public isVisible() { return !this.element.hidden; }
    public setLoadingAssets(count: number) {
        if (this.loadingAssetCount === count) return;

        this.loadingAssetCount = count;
        this.loadingStatus.hidden = count === 0;
        this.loadingStatus.textContent = `Loading assets (${count} pending)…`;
    }
    public setVisible(isVisible: boolean) {
        this.element.hidden = !isVisible;
        for (let i = 0; i < this.lists.length; i++)
            this.lists[i].setVisible(isVisible && i === this.selected);
        this.systemPane.setVisible(isVisible);
        if (isVisible) this.layer.place(this.filterWindow, 0, -321);
        if (this.onHideOptions) this.onHideOptions();
        if (isVisible && !this.systemMsgWnd) this.systemPane.setVisible(false);
    }

    public placeOnScreen(_screenWidth: number, screenHeight: number) {
        const owner = this.layer.getManager().getWindowOwner();
        const saved = owner === null ? null : localStorage.getItem(`wnd:${owner}:${WINDOW_NAME}:height`);
        const height = saved === null ? MIN_HEIGHT : JSON.parse(saved);

        if (!Number.isInteger(height) || height < MIN_HEIGHT || height > MAX_HEIGHT || (height - MIN_HEIGHT) % RESIZE_STEP !== 0) throw new Error(`Invalid chat height.`);

        this.resizeDelta = 0;
        this.onResizeWnd(height - this.height, false);
        this.layer.place(this.element, 0, screenHeight - this.height);
    }

    public resetLayout() {
        this.resizeDelta = 0;
        this.onResizeWnd(MIN_HEIGHT - this.height);
    }

    public setOldChatting(isEnabled: boolean) { this.oldChatting = isEnabled; }
    public getFilter(index: number) { return this.filters[index]; }
    public setFilter(index: number, filter: ChatFilter_T) {
        this.filters[index] = { ...filter };
        localStorage.setItem("chatFilters", JSON.stringify(this.filters));
    }

    public setSystemMessageFilters(damage: boolean, expendableItem: boolean) { this.systemMsgWndDamage = damage; this.systemMsgWndExpendableItem = expendableItem; }

    public setSystemMsgWnd(isVisible: boolean) {
        this.systemMsgWnd = isVisible;
        this.element.classList.toggle("has-system-messages", isVisible);
        this.systemPane.setVisible(isVisible);
        this.layer.place(this.filterWindow, 0, isVisible ? -321 : -191);
    }

    public focusInput() { this.editBox.focus(); }
    public isInputFocused() { return document.activeElement === this.editBox.input; }

    public addCreatureSay(name: string, text: string, type: number) { // NConsoleWnd 0x1007d200 -> NCConsole 0x1005d580 "%s: %s" (0x101ad5e8).
        if (type === Say2_T.TELL) this.rememberTell(name);

        const [color, routed] = CHAT_COLORS[type] || [DEFAULT_COLOR, Say2_T.ALL];

        if (routed === Say2_T.PETITION_PLAYER || routed === Say2_T.PETITION_GM || routed === Say2_T.PARTYROOM_ALL || routed === Say2_T.PARTYROOM_COMMANDER || routed === Say2_T.CHANNEL_ALL) return; // 0x1005d5e9..0x1005d622: 6/7 go to the petition window, 14 to the party room, 15/16 to [+0x264].

        const sender = routed === Say2_T.ANNOUNCEMENT ? this.layer.getManager().getSysString(SysString_T.Announcements) : name;

        this.addChat(routed === Say2_T.CRITICAL_ANNOUNCE ? text : `${sender}: ${text}`, color, routed);
    }

    public addSystemMessage(text: string, color: number, group = SystemMessageGroup_T.Default) { this.addChat(text, color, Say2_T.GM, group); } // NWindow 0x10081af2 -> 0x1005c2b0 forwards record+0x10.

    protected addChat(text: string, color: number, type: number, group = SystemMessageGroup_T.Default) { // AddChat 0x10052f40, case table 0x10053920 / 0x100538f4; 11..16 and > 18 are dropped.
        switch (type) {
            case Say2_T.PETITION_PLAYER: case Say2_T.PETITION_GM: case Say2_T.ANNOUNCEMENT: case Say2_T.CRITICAL_ANNOUNCE:
                for (const list of this.lists) list.addString(text, color);
                break;
            case Say2_T.GM:
                for (let i = 0; i < this.lists.length; i++)
                    if (group === SystemMessageGroup_T.AlwaysVisible || this.filters[i].system && (group !== SystemMessageGroup_T.Damage || this.filters[i].damage) && (group !== SystemMessageGroup_T.ItemUse || this.filters[i].useitems)) this.lists[i].addString(text, color);

                if (group !== SystemMessageGroup_T.Damage && group !== SystemMessageGroup_T.ItemUse || group === SystemMessageGroup_T.Damage && this.systemMsgWndDamage || group === SystemMessageGroup_T.ItemUse && this.systemMsgWndExpendableItem)
                    this.systemPane.addString(text, color);
                break;
            case Say2_T.ALL: case Say2_T.SHOUT: case Say2_T.TELL: case Say2_T.PARTY: case Say2_T.CLAN: case Say2_T.TRADE: case Say2_T.ALLIANCE: case Say2_T.HERO_VOICE:
                for (let i = 0; i < this.lists.length; i++)
                    if (this.filters[i].chat && this.filters[i][CHAT_FILTER_TYPES[type]]) this.lists[i].addString(text, color);
                break;
        }
    }

    public setPledgeChat(clanId: number, allyId: number) { // 0x10053cd0 / 0x10053d60 set enabled state for indices 3 / 4.
        this.setTabEnabled(3, clanId > 0);
        this.setTabEnabled(4, clanId > 0 && allyId > 0);
    }

    protected setTabEnabled(index: number, isEnabled: boolean) {
        const tab = this.tabs[index], caption = this.arrTabLabels[index], disabled = String(!isEnabled);

        if (tab.getAttribute("aria-disabled") === disabled) return;

        tab.setEnabled(isEnabled);
        tab.setAttribute("aria-disabled", disabled);
        this.layer.renderText(caption, caption.textContent, isEnabled ? LABEL_COLOR : NWindowStyle.DISABLED_LABEL_COLOR);
        this.updateTabTexture(index);
    }

    protected updateTabTexture(index: number) { // 0x10001a50 / 0x10001000: state 1 paints Tab1, state 0 paints Tab2.
        const tab = this.tabs[index], texture = index === this.selected ? TEX_TAB1 : TEX_TAB2;
        const over = texture === TEX_TAB2 && tab.getAttribute("aria-disabled") !== "true" && this.layer.hasTexture(TEX_TAB2_OVER) ? TEX_TAB2_OVER : texture;

        tab.setTextures(texture, texture, over);
    }

    protected onTabClick(index: number) { // 0x10002a50 -> 0x1002e550; sound 5 at 0x1002e59d and 0x1002e680.
        if (this.tabs[index].getAttribute("aria-disabled") === "true") return;

        const manager = this.layer.getManager();

        if (index !== this.selected) manager.playWindowSound();
        this.select(index);
        manager.playWindowSound();
    }

    protected select(index: number) {
        if (index === this.selected) return;

        const previous = this.selected;

        this.selected = index;
        this.updateTabTexture(previous);
        this.updateTabTexture(index);

        if (this.oldChatting) {
            const text = this.editBox.getValue();
            const line = TABS[index][2] + (["+", "＋", "#", "＃", "@", "＠", "$", "＄"].includes(text.charAt(0)) ? text.slice(1) : text);

            if (!this.isChatTooLong(line)) this.editBox.setValue(line);
        }

        for (let i = 0; i < this.lists.length; i++)
            this.lists[i].setVisible(!this.element.hidden && i === index);
    }

    protected submit(line: string, isShift: boolean = false) { // Enter handler 0x10059a3a..0x10059f66; U+FF02 is a tell prefix (0x10059aff) outside the strip list.
        if (!this.trySendText(line, isShift)) return;

        if (line.trim()) {
            this.arrSentMessages.push(line);
            if (this.arrSentMessages.length > 10) this.arrSentMessages.shift();
        }
        this.sentMessageIndex = this.arrSentMessages.length;
        this.draftMessage = "";
        this.isReplyMode = false;
        this.editBox.setValue("");

        if (line && this.oldChatting) this.editBox.setValue(TABS[this.selected][2]);
    }

    public dispatchCommand(line: string, isShift: boolean = false) {
        if (line.startsWith("//")) {
            const command = line.slice(2).trim();

            if (command && this.onBuildCommand) this.onBuildCommand(command);

            return true;
        }
        if (isCommand(line)) {
            if (this.onCommand) this.onCommand(line, isShift);
            return true;
        }

        return false;
    }

    public sendText(line: string, isShift: boolean = false) {
        this.trySendText(line, isShift);
    }

    protected trySendText(line: string, isShift: boolean) {
        if (this.dispatchCommand(line, isShift)) return true;
        if (this.onExpandText) line = this.onExpandText(line);

        const message = this.parseChat(line);

        if (!message || !message.text) return true;
        if (message.text.length > MAX_CHAT_LENGTH) {
            this.showChatLengthLimit();
            return false;
        }

        if (!this.onSend) return true;
        if (message.target) this.rememberTell(message.target);
        this.onSend(message.text, message.type, message.target);
        return true;
    }

    protected parseChat(line: string) {
        const first = line.charAt(0);
        const hasPrefix = CHAT_PREFIXES.has(first) && (!this.oldChatting || first !== "~" && first !== "～");
        const type = first === "＂" ? Say2_T.TELL : hasPrefix ? CHAT_PREFIXES.get(first) : this.oldChatting ? Say2_T.ALL : TABS[this.selected][1];

        if (type !== Say2_T.TELL) return { text: hasPrefix ? line.slice(1) : line, type, target: "" };

        const rest = line.slice(1);
        const length = rest.search(/[ 　]/); // 0x10059bff..0x10059da2.

        if (!rest || length === 0) return { text: line, type, target: "" };
        if (length < 0) return null;
        return { text: rest.slice(length + 1), type, target: rest.slice(0, length) };
    }

    protected rememberTell(name: string) { // NCChatWnd 0x10056cd0.
        if (!name || name.length >= 24 || name.charAt(0) === "-") return;

        const key = foldName(name), index = this.tellTargets.findIndex(target => foldName(target) === key);

        if (index >= 0) name = this.tellTargets.splice(index, 1)[0];
        else if (this.tellTargets.length === 64) this.tellTargets.shift();

        this.tellTargets.push(name);
        this.tellTargetIndex = this.tellTargets.length - 1;
    }

    protected selectSentMessage(isUp: boolean) {
        if (!this.arrSentMessages.length) return;

        if (this.sentMessageIndex === this.arrSentMessages.length) {
            if (!isUp) return;

            this.draftMessage = this.editBox.getValue();
        }

        this.sentMessageIndex = Math.max(0, Math.min(this.arrSentMessages.length, this.sentMessageIndex + (isUp ? -1 : 1)));
        this.editBox.setValue("");
        this.editBox.appendValue(this.sentMessageIndex === this.arrSentMessages.length ? this.draftMessage : this.arrSentMessages[this.sentMessageIndex]);
    }

    protected selectTell(isUp: boolean) { // NCChatWnd 0x10054380.
        if (!this.isReplyMode) return;

        const last = this.tellTargets.length - 1;

        if (isUp) this.tellTargetIndex = Math.max(0, this.tellTargetIndex - 1);
        else if (this.tellTargetIndex === last) {
            this.tellTargetIndex++;
            this.editBox.setValue("");
            this.editBox.appendValue("\"");
            return;
        } else if (this.tellTargetIndex > last) return;
        else this.tellTargetIndex = Math.min(this.tellTargetIndex + 1, last);

        if (!this.tellTargets.length) return;

        this.editBox.setValue("");
        this.editBox.appendValue("\"" + this.tellTargets[this.tellTargetIndex] + " ");
    }

    public resetRecipients() { // NCChatWnd 0x100576a0 retains the cursor integer.
        this.editBox.setValue("");
        this.tellTargets.length = 0;
        this.isReplyMode = false;
        this.arrSentMessages.length = 0;
        this.sentMessageIndex = 0;
        this.draftMessage = "";
    }

    public onResizeWnd(delta: number, save = true) { // OnResizeWnd 0x10054d50: 15 px steps, 187 <= H <= 502, grows upward; the delta resets either way.
        this.resizeDelta += delta;

        if (this.resizeDelta < RESIZE_STEP && this.resizeDelta > -RESIZE_STEP) return;

        const step = Math.trunc(this.resizeDelta / RESIZE_STEP) * RESIZE_STEP;
        const height = this.height + step;

        this.resizeDelta = 0;

        if (height < MIN_HEIGHT || height > MAX_HEIGHT) return;

        this.height = height;
        this.layer.place(this.element, parseFloat(this.element.style.left), parseFloat(this.element.style.top) - step, WIDTH, height);
        this.layout();

        const owner = this.layer.getManager().getWindowOwner();

        if (save && owner !== null) {
            localStorage.setItem(`wnd:${owner}:${WINDOW_NAME}:height`, JSON.stringify(this.height));
            this.layer.saveWindowPosition(this.element);
        }
    }

    protected layout() {
        const layer = this.layer, H = this.height;

        this.rows.replaceChildren();

        for (let i = 0, rows = Math.trunc((H - 82) / 15); i < rows; i++)
            layer.tile(this.rows, 0, 15 * i, 348, 15, 0, 0, 348, 15, TEX_BACK3);

        layer.place(this.back4, 0, H - 64);
        layer.place(this.back1, 0, H - 46);
        layer.place(this.imeMode, 24, H - 20);
        layer.place(this.editBox, 39, H - 22);
        layer.place(this.optionButton, 5, H - 20);
        layer.place(this.messengerButton, 5, H - 39);
        this.tabs.forEach((tab, index) => layer.place(tab, 23 + index * 64, H - 46));

        for (const list of this.lists) list.resize(WIDTH - 10, H - 46);
    }
}

export default NCChatWnd;
