import NDomLayer, { NDOM_EDIT_TEXTURES, NDomButton_T, NDomEdit_T } from "./ndom";
import { FontType_T } from "./nwindow-canvas";
import { SKIN_SLOTS } from "@chronicle/nwindow/skin-textures";
import SystemMessage_T from "./system-message";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const TEXT_COLOR = NWindowStyle.DEFAULT_COLOR;
const TEX_BACK = "L2UI_CH3.LoginWnd.logon_back";
const TEX_BUTTON = SKIN_SLOTS.bigButton;
const TEX_BUTTON_DOWN = SKIN_SLOTS.bigButtonDown;
const SEND_RESET_INTERVAL = 1000;

export class NCAuthWnd { // NCAuthWnd: 256x108, OnCreate 0x1009f230, paint 0x1009ea90.
    public static getTextures(): string[] { return [TEX_BACK, TEX_BUTTON, TEX_BUTTON_DOWN, `?${TEX_BUTTON}_over`, ...NDOM_EDIT_TEXTURES]; }

    public readonly element: HTMLFormElement;
    public onLogin: (account: string, password: string) => void = null;
    public onExit: () => void = null;
    public onError: (text: string) => void = null;

    protected readonly layer: NDomLayer;
    protected readonly accountEdit: NDomEdit_T;
    protected readonly passwordEdit: NDomEdit_T;
    protected readonly loginButton: NDomButton_T;
    protected isSent = false;
    protected isBusy = false;

    public constructor(layer: NDomLayer, parent: HTMLElement) {
        const manager = layer.getManager();
        const id = manager.getSysString(SysString_T.AccountId), pwd = manager.getSysString(SysString_T.Password);

        this.layer = layer;
        this.element = document.createElement("form");
        this.element.className = "ndom-window";
        this.element.method = "post";
        this.element.addEventListener("submit", event => {
            event.preventDefault();
            this.login();
        });
        layer.place(this.element, 0, 0, 256, 108);
        parent.appendChild(this.element);

        layer.tile(this.element, 0, 0, 256, 108, 0, 0, 256, 108, TEX_BACK);
        layer.text(this.element, id, TEXT_COLOR, FontType_T.SMALL, 78 - layer.measureText(id), 23);
        layer.text(this.element, pwd, TEXT_COLOR, FontType_T.SMALL, 78 - layer.measureText(pwd), 45);

        this.accountEdit = layer.edit(this.element, 84, 20, 128, 17, false);
        this.passwordEdit = layer.edit(this.element, 84, 42, 128, 17, true);

        this.accountEdit.input.name = "username";
        this.accountEdit.input.autocomplete = "username";
        this.accountEdit.input.setAttribute("aria-label", id);
        this.passwordEdit.input.name = "password";
        this.passwordEdit.input.autocomplete = "current-password";
        this.passwordEdit.input.setAttribute("aria-label", pwd);

        this.loginButton = layer.button(this.element, 31, 72, 96, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.LogIn), () => this.element.requestSubmit());
        layer.button(this.element, 131, 72, 96, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Exit), () => { if (this.onExit) this.onExit(); });

        [this.accountEdit, this.passwordEdit].forEach(edit => {
            edit.input.addEventListener("keydown", event => { // Retail Tab links ID<->PW (0x1009f53b); Enter is notified by PW (0x100bf260).
                if (event.key === "Tab") {
                    event.preventDefault();
                    (edit === this.accountEdit ? this.passwordEdit : this.accountEdit).focus();
                } else if (event.key === "Enter" && !event.isComposing) {
                    event.preventDefault();
                    manager.playButtonSound(true);
                    this.element.requestSubmit();
                }
            });
        });

        window.setInterval(() => { this.isSent = false; }, SEND_RESET_INTERVAL); // Timer 0xaff12013 (0x1009f25d) clears the sent flag [+0x110] every 1000 ms.
    }

    public placeOnScreen(parentWidth: number, parentHeight: number) {
        this.layer.place(this.element, Math.trunc(parentWidth * 0.5 - 128), Math.trunc(parentHeight * 0.5 - 54));
    }

    public setVisible(isVisible: boolean) {
        this.element.hidden = !isVisible;

        if (isVisible) this.accountEdit.focus();
    }

    public setBusy(isBusy: boolean) {
        this.isBusy = isBusy;
        this.loginButton.setEnabled(!isBusy);
    }

    public clear() {
        this.accountEdit.setValue("");
        this.passwordEdit.setValue("");
    }

    public getAccount() { return this.accountEdit.getValue(); }
    public clearPassword() { this.passwordEdit.setValue(""); }

    protected login() { // OnLogin 0x1009e3d0 (mode 0).
        const account = this.accountEdit.getValue(), password = this.passwordEdit.getValue();
        const manager = this.layer.getManager();

        if (this.isBusy) return;

        if (!account) {
            if (this.onError) this.onError(manager.getSystemMessage(SystemMessage_T.EnterAccountId));
            return;
        }

        if (!password) {
            if (this.onError) this.onError(manager.getSystemMessage(SystemMessage_T.EnterPassword));
            return;
        }

        if (this.isSent) return;

        this.isSent = true;

        if (this.onLogin) this.onLogin(account, password);
    }
}

export default NCAuthWnd;
