import NCHtmlViewer from "@chronicle/nwindow/nc-html-viewer";

export class CreditHtmlViewer extends NCHtmlViewer {
    public hideScrollBar() { this.scrollBar.hidden = true; }
    protected getBackgroundWidth() { return this.width; }
    protected getLineStep() { return 3 * super.getLineStep(); } // NCScrollWnd::OnMouseWheel 0x12044bf0; hidden scrollbar controls still permit scrolling.
}

export default CreditHtmlViewer;
