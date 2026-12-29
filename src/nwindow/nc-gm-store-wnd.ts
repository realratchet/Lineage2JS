import { ItemConsumeType_T } from "@chronicle/assets/decode-worker/decode-protocol";
import NCStoreWnd from "@chronicle/nwindow/nc-store-wnd";
import { GMCommand_T, WarehouseType_T, type GMViewWarehouseWithdrawList_T, type ShopItem_T } from "@chronicle/network/game-packets";
import type NDomLayer from "./ndom";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

export class NCGMStoreWnd extends NCStoreWnd {
    public onRequest: (targetName: string, kind: GMCommand_T) => void = null;
    public onQuantity: (side: number, item: ShopItem_T, maxCount: number) => void = null;

    public constructor(layer: NDomLayer) {
        super(layer);

        this.type = 0 as WarehouseType_T;
        layer.renderText(this.caption, "", NWindowStyle.WINDOW_TITLE_COLOR);
        this.element.setAttribute("aria-label", "");
        this.getLabelIds().forEach((id, index) => layer.renderText(this.labels[index], layer.getManager().getSysString(id), NWindowStyle.DEFAULT_COLOR));
        this.placeTotalLabel(layer.getManager().getSysString(SysString_T.WarehouseFee));
        this.drawAmount(this.money, "0", this.getLayout().amountY[1]);
        this.drawTotal();
        this.okButton.setEnabled(false);
        this.cancelButton.setEnabled(false);
        for (const button of this.arrowButtons) button.setEnabled(false);
        this.onMove = (side, item) => {
            const consumeType = layer.getManager().strings.itemInfos[item.itemId].consumeType;

            if (consumeType >= ItemConsumeType_T.Charge && consumeType <= ItemConsumeType_T.Asset && item.count > 1) {
                if (this.onQuantity) this.onQuantity(side, item, item.count);
            } else this.transfer(side, item, 1);
        };
    }

    public placeOnScreen(width: number, _height: number) { this.layer.place(this.element, width - 209, 100); }
    public toggle(targetName: string) {
        if (this.isVisible()) { this.setVisible(false); return; }

        if (this.onRequest) this.onRequest(targetName, GMCommand_T.Warehouse);
        this.setVisible(true);
        this.layer.activate(this.element);
        this.element.focus();
    }
    public async setWarehouseInfo(info: GMViewWarehouseWithdrawList_T) {
        const pending = this.show(true, info.adena, info.items.map(item => ({ ...item, price: 0 })));

        this.layer.activate(this.element);
        this.element.focus();
        await pending;
    }
    public transferQuantity(side: number, count: number) {
        const item = this.getPressedItem(side);

        if (item && count !== 0) this.transfer(side, item, count);
    }
    protected drawTotal() {
        super.drawTotal();
        this.drawAmount(this.total, "0", this.getLayout().amountY[0]);
    }
}

export default NCGMStoreWnd;
