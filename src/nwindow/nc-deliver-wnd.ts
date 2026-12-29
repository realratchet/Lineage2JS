import NCShopWnd from "@chronicle/nwindow/nc-shop-wnd";
import type NDomLayer from "./ndom";
import type { PackageSendableList_T } from "../network/game-packets";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

export class NCDeliverWnd extends NCShopWnd {
    protected targetId = 0;
    public constructor(layer: NDomLayer) {
        super(layer);

        this.isStore = true;
        this.element.tabIndex = -1;
        const title = layer.getManager().getSysString(SysString_T.SendPackage);

        layer.renderText(this.caption, title, NWindowStyle.WINDOW_TITLE_COLOR);
        this.element.setAttribute("aria-label", title);
    }

    public getTargetId() { return this.targetId; }
    public setVisible(visible: boolean) {
        if (visible) this.reset();
        super.setVisible(visible);
    }
    public reset() {
        this.targetId = 0;
        super.reset();
    }
    public async showPackage(list: PackageSendableList_T) {
        const { itemInfos } = this.layer.getManager().strings;
        const items = list.items.filter(item => !!itemInfos[item.itemId]);
        const pending = this.show(false, list.adena, items.map(item => ({ ...item, price: 0 })));

        this.targetId = list.targetId;
        this.layer.activate(this.element);
        this.element.focus();
        await pending;
    }
    protected getLabelIds() { return [SysString_T.Inventory, SysString_T.SendingList, SysString_T.SendingFee]; }
    protected drawTotal() { this.drawAmount(this.total, String(this.items[1].length * 1000), this.getLayout().amountY[0]); }
}

export default NCDeliverWnd;
