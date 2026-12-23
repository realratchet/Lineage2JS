import type NDomLayer from "./ndom";
import type { NDomEdit_T } from "./ndom";
import type { EventMatchManage_T } from "../network/network-event-match";
import NCFrameCtrl from "./nc-frame-ctrl";
import NWindowStyle from "./nwindow-style";
import { SKIN_SLOTS } from "./skin-textures";

const WIDTH = 520, HEIGHT = 370;

export class NCBroadcastGMWnd {
    public readonly element: HTMLDivElement;
    protected readonly id: NDomEdit_T;
    protected readonly teams: NDomEdit_T[];
    protected readonly leaders: NDomEdit_T[];
    protected readonly scores: NDomEdit_T[];
    protected readonly message: NDomEdit_T;
    protected readonly params: NDomEdit_T[];
    protected readonly roster: HTMLDivElement;
    protected state: EventMatchManage_T;
    public onCommand: (command: string) => void = null;

    public constructor(protected readonly layer: NDomLayer) {
        this.element = layer.createWindow(0, 0, WIDTH, HEIGHT);
        this.element.dataset.window = "broadcast-gm";
        this.element.hidden = true;
        layer.tile(this.element, 0, 20, WIDTH, HEIGHT - 20, 0, 0, 256, 256, "l2ui_ch3.siegewnd.siege_back31");
        NCFrameCtrl.createDOM(layer, this.element, WIDTH, "Event Match", true, () => this.setVisible(false));

        layer.text(this.element, "Game ID", NWindowStyle.DEFAULT_COLOR, undefined, 12, 29);
        this.id = layer.edit(this.element, 75, 25, 100, 19, false, 32);
        this.button(188, 24, 76, "Remove", () => this.command("remove"));
        this.button(272, 24, 76, "Start", () => this.command("start"));
        this.button(356, 24, 76, "Pause", () => this.command("pause"));
        this.button(440, 24, 76, "End", () => this.command("end"));
        this.teams = [layer.edit(this.element, 12, 56, 240, 20, false, 128), layer.edit(this.element, 268, 56, 240, 20, false, 128)];
        this.roster = layer.createWindow(8, 82, 504, 145, this.element);
        this.leaders = [layer.edit(this.element, 12, 228, 100, 19, false, 48), layer.edit(this.element, 268, 228, 100, 19, false, 48)];
        for (let team = 0; team < 2; team++) {
            const x = team * 256;
            this.button(x + 115, 228, 74, "Leader", () => this.command(`leader`, `${team + 1} ${this.leaders[team].getValue()}`));
            this.button(x + 12, 251, 74, "Lock", () => this.command("lock", String(team + 1)));
            this.button(x + 89, 251, 74, "Unlock", () => this.command("unlock", String(team + 1)));
            this.button(x + 166, 251, 86, "Firecracker", () => this.firecracker(team + 1));
        }
        this.scores = [layer.edit(this.element, 12, 280, 40, 19, false, 6), layer.edit(this.element, 60, 280, 40, 19, false, 6)];
        this.button(106, 280, 66, "Score", () => this.command("score", this.scores.map(edit => edit.getValue()).join(" ")));
        this.button(178, 280, 70, "No Fence", () => this.command("fence", "0"));
        this.button(252, 280, 74, "Columns", () => this.command("fence", "1"));
        this.button(330, 280, 74, "Fence", () => this.command("fence", "2"));
        this.button(408, 280, 100, "Dispel All", () => this.command("dispelall"));
        this.message = layer.edit(this.element, 12, 309, 320, 19, false, 200);
        this.button(338, 309, 80, "Announce", () => this.command("msg", `0 "${this.message.getValue()}"`));
        this.button(422, 309, 86, "Finish", () => this.command("msg", "3 NULL"));
        this.params = ["X", "Y", "Z", "Width", "Height"].map((label, i) => {
            const edit = layer.edit(this.element, 12 + i * 80, 339, 76, 19, false, 32);
            edit.input.placeholder = label;
            edit.input.setAttribute("aria-label", label);
            return edit;
        });
        this.button(416, 338, 92, "Create", () => {
            const values = this.teams.map(edit => edit.getValue()).concat(this.params.map(edit => edit.getValue()));
            if (values.every(value => value.trim())) this.onCommand?.(`eventmatch create 1 ${values.join(" ")}`);
        });
    }

    protected button(x: number, y: number, width: number, label: string, callback: () => void): void {
        this.layer.button(this.element, x, y, width, 20, SKIN_SLOTS.button, SKIN_SLOTS.buttonDown, null, label, callback);
    }

    protected firecracker(team: number): void {
        for (const player of this.state?.players ?? [])
            if (player.team === team) this.onCommand?.(`eventmatch firecracker ${player.name}`);
    }

    protected command(command: string, suffix = ""): void {
        const id = this.id.getValue();
        if (id && this.onCommand) this.onCommand(`eventmatch ${command} ${id}${suffix ? " " + suffix : ""}`);
    }

    public setState(state: EventMatchManage_T, visible: boolean): void {
        this.setVisible(visible);
        if (!state) {
            if (!this.state) return;
            this.state = null;
            for (const edit of [this.id, this.message, ...this.teams, ...this.leaders, ...this.scores, ...this.params]) edit.setValue("");
            this.roster.replaceChildren();
            return;
        }
        const changed = this.state !== state;
        this.state = state;
        if (changed) {
            this.id.setValue(String(state.id));
            this.teams[0].setValue(state.team1);
            this.teams[1].setValue(state.team2);
        }
        this.roster.replaceChildren();
        const indexes = [0, 0];
        for (const player of state.players) {
            if (player.team < 1 || player.team > 2 || indexes[player.team - 1] >= 9) continue;
            const y = indexes[player.team - 1]++ * 16;
            const row = this.layer.text(this.roster, player.name, NWindowStyle.DEFAULT_COLOR, undefined, 4 + (player.team - 1) * 256, y);
            row.style.pointerEvents = "auto";
            row.style.cursor = "pointer";
            row.addEventListener("click", () => this.leaders[player.team - 1].setValue(player.name));
        }
    }

    public placeOnScreen(width: number, height: number): void { this.layer.place(this.element, Math.trunc((width - WIDTH) / 2), Math.trunc((height - HEIGHT) / 2)); }
    public setVisible(visible: boolean): void { this.element.hidden = !visible; }
    public isVisible(): boolean { return !this.element.hidden; }
}
export default NCBroadcastGMWnd;
