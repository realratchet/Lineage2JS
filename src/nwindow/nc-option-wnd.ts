import { PartyLootType_T } from "@chronicle/network/game-packets";
import { PARTY_LOOT_OPTIONS } from "@chronicle/nwindow/party-loot-options";
import { type default as NDomLayer, NDOM_SCROLL_TEXTURES, type NDomButton_T, type NDomCheckBox_T, type NDomScrollPane_T } from "./ndom";
import NCFrameCtrl, { getFrameCrop } from "./nc-frame-ctrl";
import { FRAME_CROPS, FRAME_TEXTURES } from "@chronicle/nwindow/frame-style";
import NCComboBox from "@chronicle/nwindow/nc-combo-box";
import { FontType_T, UI_SCALES } from "./nwindow-canvas";
import { AMBIENT_OCCLUSION_OPTIONS, type AudioConfig_T, type AudioVolumeConfig_T, type BackgroundAudio_T, type GameConfig_T, type SkillEffectLighting_T } from "@chronicle/assets/unreal/contracts/config";
import type { GameOptions_T, ModifierKey_T, WaterEffect_T } from "../game/game-options";
import { SKIN_SLOTS } from "./skin-textures";
import { GAMMA_STEPS } from "../rendering/display-gamma";
import SysString_T from "./sys-string";
import { WINDOW_ACTIONS, getDefaultWindowKeyBindings, getWindowKeyChord, isWindowKeyChord, formatWindowKeyChord, type WindowAction_T, type WindowKeyBindings_T } from "../game/window-key-bindings";
import NWindowStyle from "./nwindow-style";
import { OPTION_STYLE } from "@chronicle/nwindow/window-style";

const { back: TEX_BACK, strip: arrStrip, tab: TEX_TAB, tabSelected: TEX_TAB_SELECTED, tabCrop, initialize: TEX_INITIALIZE, initializeDown: TEX_INITIALIZE_DOWN, checkBoxes: arrCheckBoxes } = OPTION_STYLE;
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;
const WIDTH = 340;
const COMBO_SIZE: [number, number] = [125, 17];
const AMBIENT_OCCLUSION_MODES = Object.values(AMBIENT_OCCLUSION_OPTIONS);

export const PAWN_RANGES = [3, 2.5, 2, 1.5, 1];
export const PAWN_LIMITS = [50, 100, 200, 300, 400, 10000];

export class NCOptionWnd {
    public static getTextures() { return [TEX_BACK, TEX_TAB, TEX_TAB_SELECTED, TEX_BUTTON, TEX_BUTTON_DOWN, ...arrStrip, TEX_INITIALIZE, TEX_INITIALIZE_DOWN, ...arrCheckBoxes, ...NDOM_SCROLL_TEXTURES, ...NCComboBox.getTextures(), ...NCFrameCtrl.getTextures()]; }
    public readonly element: HTMLDivElement;
    public getOptions: () => GameOptions_T = null;
    public onApply: (options: GameOptions_T) => void = null;
    public getAudioOptions: () => AudioConfig_T = null;
    public onApplyAudio: (options: AudioConfig_T) => void = null;
    public getGamma: () => number = null;
    public onApplyGamma: (gamma: number) => void = null;
    public getFogPreset: () => number = null;
    public onApplyFogPreset: (preset: number) => void = null;
    public getPawnRange: () => number = null;
    public getMinimumFrameRate: () => boolean = null;
    public onApplyMinimumFrameRate: (enabled: boolean) => void = null;
    public onApplyPawnRange: (range: number) => void = null;
    public onInitialize: () => void = null;
    public canChangePartyLoot: () => boolean = null;
    public canUseGMControls: () => boolean = null;
    public getAntiAliasingLevels: () => number[] = null;
    public hasWaterReflection: () => boolean = null;
    public getUIScale: () => number = null;
    public getUIScales: () => number[] = null;
    public onApplyUIScale: (scale: number) => void = null;
    protected readonly game: HTMLDivElement;
    protected readonly audio: HTMLDivElement;
    protected readonly video: HTMLDivElement;
    protected readonly controls: HTMLDivElement;
    protected readonly bindingButtons = new Map<WindowAction_T, NDomButton_T>();
    protected readonly bindingRows = new Map<WindowAction_T, HTMLDivElement>();
    protected gmControlsVisible: boolean = null;
    protected readonly bindingStatus: HTMLDivElement;
    protected readonly bindingList: NDomScrollPane_T;
    protected windowKeyBindings: WindowKeyBindings_T = getDefaultWindowKeyBindings();
    protected captureAction: WindowAction_T = null;
    protected readonly capturedKeys = new Set<string>();
    protected readonly uiScale: NCComboBox;
    protected readonly gamma: NCComboBox;
    protected readonly antiAliasing: NCComboBox;
    protected readonly shader: NCComboBox;
    protected antiAliasingLevels: number[] = [];
    protected readonly textureDetail: NCComboBox;
    protected readonly modelDetail: NCComboBox;
    protected readonly skipAnim: NCComboBox;
    protected readonly terrainRange: NCComboBox;
    protected readonly pawnLimit: NCComboBox;
    protected readonly waterReflection: NCComboBox;
    protected readonly pawnRange: NCComboBox;
    protected readonly lowerDetail: NDomCheckBox_T;
    protected readonly skillEffectLighting: NCComboBox;
    protected readonly skillEffectLightingModes: SkillEffectLighting_T[] = ["all", "pawnOnly", "none"];
    protected readonly staticMeshLod: NDomCheckBox_T;
    protected readonly ambientOcclusion: NCComboBox;
    protected readonly lightShafts: NDomCheckBox_T;
    protected readonly enhancedFog: NDomCheckBox_T;
    protected readonly sortTransparent: NDomCheckBox_T;
    protected readonly shadowDistance: NCComboBox;
    protected readonly groundDetail: NCComboBox;
    protected readonly useTrilinear: NDomCheckBox_T;
    protected uiScales = UI_SCALES;
    protected readonly background: HTMLCanvasElement;
    protected readonly tabs: NDomButton_T[] = [];
    protected readonly audioCombos: NCComboBox[] = [];
    protected readonly backgroundAudio: NCComboBox;
    protected readonly enhancedAudio: NDomCheckBox_T;
    protected readonly backgroundAudioModes: BackgroundAudio_T[] = ["all", "notices", "combat", "none"];
    protected readonly audioKeys: (keyof AudioVolumeConfig_T)[] = [];
    protected readonly audioGains = [1, 0.8, 0.6, 0.4, 0.2, 0];
    protected selectedTab = 2;
    protected readonly backRows = { body: 400, edge: 428, panel: [6, 7, 34] };
    protected readonly nameKeys: (keyof GameConfig_T)[] = ["myName", "npcName", "groupName", "pledgeMemberName", "partyMemberName", "otherPCName"];
    protected readonly nameChecks: NDomCheckBox_T[] = [];
    protected readonly autoTrackingPawn: NDomCheckBox_T;
    protected readonly useColorCursor: NDomCheckBox_T;
    protected readonly arrowMode: NDomCheckBox_T;
    protected readonly showZoneTitle: NDomCheckBox_T;
    protected readonly enterChatting: NDomCheckBox_T;
    protected readonly oldChatting: NDomCheckBox_T;
    protected readonly transparencyMode: NDomCheckBox_T;
    protected readonly systemMsgWnd: NDomCheckBox_T;
    protected readonly systemMsgWndDamage: NDomCheckBox_T;
    protected readonly systemMsgWndExpendableItem: NDomCheckBox_T;
    protected readonly partyLooting: NCComboBox;
    protected readonly titleStatus: NDomCheckBox_T;
    protected readonly titleStatusCp: NDomCheckBox_T;
    protected readonly titleStatusHp: NDomCheckBox_T;
    protected readonly titleStatusMp: NDomCheckBox_T;
    protected readonly invertMouseWheel: NDomCheckBox_T;
    protected readonly useJoystick: NDomCheckBox_T;
    public hasJoystick: () => boolean = null;
    protected readonly forceAttackKey: NCComboBox;
    protected readonly fixedAttackKey: NCComboBox;
    protected readonly corpseSelectKey: NCComboBox;
    protected readonly modifierKeys: ModifierKey_T[] = ["ctrl", "alt", "shift"];
    protected lootType = PartyLootType_T.ITEM_LOOTER;
    protected lootEnabled = true;

    public constructor(protected readonly layer: NDomLayer) {
        const manager = layer.getManager();

        this.element = layer.createWindow(0, 0, WIDTH, 0);
        this.element.classList.add("ndom-options");
        this.element.hidden = true;
        this.background = document.createElement("canvas");
        this.background.className = "ndom-tile ndom-options-background";
        this.element.appendChild(this.background);
        for (const texture of arrStrip) layer.tile(this.element, 0, 20, WIDTH, 28, 0, 0, 256, 28, texture);
        NCFrameCtrl.createDOM(layer, this.element, WIDTH, manager.getSysString(SysString_T.Options), false, () => this.setVisible(false));
        [manager.getSysString(SysString_T.Video), manager.getSysString(SysString_T.Audio), manager.getSysString(SysString_T.Game), "Controls"].forEach((label, index) => {
            const x = 12 + index * 79, y = 25;
            const tab = layer.tab(this.element, x, y, tabCrop[0], tabCrop[1], TEX_TAB, TEX_TAB_SELECTED, label, null, () => this.selectTab(index), tabCrop[2]);

            tab.setAttribute("aria-selected", String(index === 2));
            tab.tabIndex = 0;
            this.tabs.push(tab);
        });
        const content = document.createElement("div");

        content.className = "ndom-options-pages";
        this.element.appendChild(content);
        const game = this.game = layer.createWindow(0, 48, WIDTH, 400, content);
        this.audio = layer.createWindow(0, 48, WIDTH, 400, content);
        this.audio.hidden = true;
        this.video = layer.createWindow(0, 48, WIDTH, 400, content);
        this.video.hidden = true;
        this.controls = layer.createWindow(0, 48, WIDTH, 400, content);
        this.controls.hidden = true;
        const gammaLabel = manager.getSysString(SysString_T.Gamma);

        const gammaText = layer.text(this.video, gammaLabel, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 98 - layer.measureText(gammaLabel), 52);
        this.gamma = new NCComboBox(layer, this.video, 107, 49, ...COMBO_SIZE);
        this.gamma.setItems([SysString_T.VeryHigh, SysString_T.High, SysString_T.Average, SysString_T.Low, SysString_T.VeryLow, SysString_T.Off].map(id => manager.getSysString(id)));
        this.gamma.element.tabIndex = 0;
        this.gamma.element.setAttribute("role", "combobox");
        this.gamma.element.setAttribute("aria-label", gammaLabel);
        this.gamma.element.addEventListener("keydown", event => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

            event.preventDefault();
            this.gamma.setSelected(Math.max(0, Math.min(GAMMA_STEPS.length, this.gamma.getSelected() + (event.key === "ArrowDown" ? 1 : -1))));
            this.gamma.setOpen(false);
        });
        const textureLabel = manager.getSysString(SysString_T.Texture);

        const textureText = layer.text(this.video, textureLabel, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 98 - layer.measureText(textureLabel), 71);
        this.textureDetail = new NCComboBox(layer, this.video, 107, 68, ...COMBO_SIZE);
        this.textureDetail.setItems([SysString_T.TextureHigh, SysString_T.TextureAverage, SysString_T.TextureLow].map(id => manager.getSysString(id)));
        this.textureDetail.element.tabIndex = 0;
        this.textureDetail.element.setAttribute("role", "combobox");
        this.textureDetail.element.setAttribute("aria-label", textureLabel);
        this.textureDetail.element.addEventListener("keydown", event => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

            event.preventDefault();
            this.textureDetail.setSelected(Math.max(0, Math.min(2, this.textureDetail.getSelected() + (event.key === "ArrowDown" ? 1 : -1))));
            this.textureDetail.setOpen(false);
        });
        const [modelLabel, motionLabel] = [SysString_T.ModelingDetail, SysString_T.MotionDetail].map(id => manager.getSysString(id));
        const detailItems = [SysString_T.TextureHigh, SysString_T.TextureLow];
        const modelText = layer.text(this.video, modelLabel), motionText = layer.text(this.video, motionLabel);

        this.modelDetail = this.createVideoCombo(modelLabel, detailItems); // NWindow 0x100c9242..0x100c927b
        this.skipAnim = this.createVideoCombo(motionLabel, detailItems);
        const antiAliasingLabel = manager.getSysString(SysString_T.AntiAliasing);

        const antiAliasingText = layer.text(this.video, antiAliasingLabel, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 98 - layer.measureText(antiAliasingLabel), 251);
        this.antiAliasing = new NCComboBox(layer, this.video, 107, 248, ...COMBO_SIZE);
        this.antiAliasing.element.tabIndex = 0;
        this.antiAliasing.element.setAttribute("role", "combobox");
        this.antiAliasing.element.setAttribute("aria-label", antiAliasingLabel);
        this.antiAliasing.element.addEventListener("keydown", event => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

            event.preventDefault();
            this.antiAliasing.setSelected(Math.max(0, Math.min(this.antiAliasingLevels.length - 1, this.antiAliasing.getSelected() + (event.key === "ArrowDown" ? 1 : -1))));
            this.antiAliasing.setOpen(false);
        });
        const shaderLabel = manager.getSysString(SysString_T.Shader);
        const shaderText = layer.text(this.video, shaderLabel, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 25, 270);
        const shaderItems = [SysString_T.NoAntiAliasing, SysString_T.GlowEffectA, SysString_T.GlowEffectB, SysString_T.HDRRenderingA, SysString_T.HDRRenderingB, SysString_T.HDRRenderingC];

        this.shader = new NCComboBox(layer, this.video, 107, 267, ...COMBO_SIZE);
        this.shader.setItems(shaderItems.map(id => manager.getSysString(id)));
        this.shader.element.tabIndex = 0;
        this.shader.element.setAttribute("role", "combobox");
        this.shader.element.setAttribute("aria-label", shaderLabel);
        this.shader.element.addEventListener("keydown", event => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

            event.preventDefault();
            this.shader.setSelected(Math.max(0, Math.min(shaderItems.length - 1, this.shader.getSelected() + (event.key === "ArrowDown" ? 1 : -1))));
            this.shader.setOpen(false);
        });
        const shadowDistanceText = layer.text(this.video, "Shadow distance", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 25, 307);

        const detailModes = ["Off", "Standard", "Extended"];
        this.shadowDistance = new NCComboBox(layer, this.video, 107, 304, ...COMBO_SIZE);
        this.shadowDistance.setItems(detailModes);
        this.shadowDistance.element.tabIndex = 0;
        this.shadowDistance.element.setAttribute("role", "combobox");
        this.shadowDistance.element.setAttribute("aria-label", "Shadow distance");
        this.shadowDistance.element.addEventListener("keydown", event => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

            event.preventDefault();
            this.shadowDistance.setSelected(Math.max(0, Math.min(detailModes.length - 1, this.shadowDistance.getSelected() + (event.key === "ArrowDown" ? 1 : -1))));
            this.shadowDistance.setOpen(false);
        });
        const groundDetailLabel = manager.getSysString(SysString_T.GroundDetail);
        const groundDetailText = layer.text(this.video, groundDetailLabel, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 25, 270);

        this.groundDetail = new NCComboBox(layer, this.video, 107, 267, ...COMBO_SIZE);
        this.groundDetail.setItems(detailModes);
        this.groundDetail.element.tabIndex = 0;
        this.groundDetail.element.setAttribute("role", "combobox");
        this.groundDetail.element.setAttribute("aria-label", groundDetailLabel);
        this.groundDetail.element.addEventListener("keydown", event => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

            event.preventDefault();
            this.groundDetail.setSelected(Math.max(0, Math.min(detailModes.length - 1, this.groundDetail.getSelected() + (event.key === "ArrowDown" ? 1 : -1))));
            this.groundDetail.setOpen(false);
        });
        this.useTrilinear = layer.checkbox(this.video, 135, 287, 100, 12, manager.getSysString(SysString_T.TextureFilter));
        this.sortTransparent = layer.checkbox(this.video, 25, 287, 109, 17, "Sort transparent");
        this.staticMeshLod = layer.checkbox(this.video, 25, 304, 130, 17, "Static mesh LOD");
        const ambientOcclusionText = layer.text(this.video, "Ambient occlusion", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 25, 324);

        this.ambientOcclusion = new NCComboBox(layer, this.video, 107, 321, ...COMBO_SIZE);
        this.ambientOcclusion.setItems(Object.keys(AMBIENT_OCCLUSION_OPTIONS));
        this.ambientOcclusion.element.tabIndex = 0;
        this.ambientOcclusion.element.setAttribute("role", "combobox");
        this.ambientOcclusion.element.setAttribute("aria-label", "Ambient occlusion");
        this.ambientOcclusion.element.addEventListener("keydown", event => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

            event.preventDefault();
            this.ambientOcclusion.setSelected(Math.max(0, Math.min(AMBIENT_OCCLUSION_MODES.length - 1, this.ambientOcclusion.getSelected() + (event.key === "ArrowDown" ? 1 : -1))));
            this.ambientOcclusion.setOpen(false);
        });
        this.lightShafts = layer.checkbox(this.video, 25, 321, 110, 17, "Light shafts");
        this.enhancedFog = layer.checkbox(this.video, 25, 338, 110, 17, "Enhanced fog");
        const skillEffectLightingText = layer.text(this.video, "Skill effect lighting", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 25, 307);

        this.skillEffectLighting = new NCComboBox(layer, this.video, 107, 304, ...COMBO_SIZE);
        this.skillEffectLighting.setItems(["All", "Pawn only", "None"]);
        this.skillEffectLighting.element.tabIndex = 0;
        this.skillEffectLighting.element.setAttribute("role", "combobox");
        this.skillEffectLighting.element.setAttribute("aria-label", "Skill effect lighting");
        this.skillEffectLighting.element.addEventListener("keydown", event => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

            event.preventDefault();
            this.skillEffectLighting.setSelected(Math.max(0, Math.min(this.skillEffectLightingModes.length - 1, this.skillEffectLighting.getSelected() + (event.key === "ArrowDown" ? 1 : -1))));
            this.skillEffectLighting.setOpen(false);
        });
        [this.useTrilinear, this.sortTransparent, this.staticMeshLod, this.lightShafts, this.enhancedFog].forEach(checkbox => {
            checkbox.tabIndex = 0;
            checkbox.addEventListener("keydown", event => {
                if (event.repeat || event.key !== " " && event.key !== "Enter") return;

                event.preventDefault();
                checkbox.setChecked(!checkbox.getChecked());
            });
        });
        const rangeLabel = manager.getSysString(SysString_T.PCNPCRange);

        const rangeText = layer.text(this.video, rangeLabel, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 98 - layer.measureText(rangeLabel), 161);
        this.pawnRange = new NCComboBox(layer, this.video, 107, 158, ...COMBO_SIZE);
        this.pawnRange.setItems([SysString_T.VeryWide, SysString_T.Wide, SysString_T.RangeAverage, SysString_T.Narrow, SysString_T.VeryNarrow].map(id => manager.getSysString(id)));
        this.pawnRange.element.tabIndex = 0;
        this.pawnRange.element.setAttribute("role", "combobox");
        this.pawnRange.element.setAttribute("aria-label", rangeLabel);
        const terrainLabel = manager.getSysString(SysString_T.TerrainRange), limitLabel = manager.getSysString(SysString_T.PCNPCLimit);

        const terrainText = layer.text(this.video, terrainLabel, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 98 - layer.measureText(terrainLabel), 142);
        this.terrainRange = new NCComboBox(layer, this.video, 107, 139, ...COMBO_SIZE);
        this.terrainRange.setItems([SysString_T.VeryWide, SysString_T.Wide, SysString_T.RangeAverage, SysString_T.Narrow, SysString_T.VeryNarrow].map(id => manager.getSysString(id)));
        this.terrainRange.element.setAttribute("aria-label", terrainLabel);
        const limitText = layer.text(this.video, limitLabel, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 98 - layer.measureText(limitLabel), 180);
        this.pawnLimit = new NCComboBox(layer, this.video, 107, 177, ...COMBO_SIZE);
        this.pawnLimit.setItems([SysString_T.None, SysString_T.VeryHigh, SysString_T.High, SysString_T.Average, SysString_T.Low, SysString_T.VeryLow].map(id => manager.getSysString(id)));
        this.pawnLimit.element.setAttribute("aria-label", limitLabel);
        const reflectionLabel = manager.getSysString(SysString_T.Reflections), reflectionItems = [SysString_T.None, SysString_T.ReflectionAll, SysString_T.ReflectionSky];
        const reflectionText = layer.text(this.video, reflectionLabel);

        this.waterReflection = new NCComboBox(layer, this.video, 107, 196, ...COMBO_SIZE);
        this.waterReflection.setItems(reflectionItems.map(id => manager.getSysString(id)));
        this.waterReflection.element.setAttribute("aria-label", reflectionLabel);
        [this.pawnRange, this.terrainRange, this.pawnLimit, this.waterReflection].forEach((combo, index) => {
            combo.element.tabIndex = 0;
            combo.element.setAttribute("role", "combobox");
            combo.element.addEventListener("keydown", event => {
                if (combo.element.inert || event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

                event.preventDefault();
                combo.setSelected(Math.max(0, Math.min([4, 4, 5, reflectionItems.length - 1][index], combo.getSelected() + (event.key === "ArrowDown" ? 1 : -1))));
                combo.setOpen(false);
            });
        });
        const scaleText = layer.text(this.video, "UI Scale", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 98 - layer.measureText("UI Scale"), 377);
        this.uiScale = new NCComboBox(layer, this.video, 107, 374, ...COMBO_SIZE);
        this.uiScale.element.tabIndex = 0;
        this.uiScale.element.setAttribute("role", "combobox");
        this.uiScale.element.setAttribute("aria-label", "UI Scale");
        this.uiScale.element.addEventListener("keydown", event => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

            event.preventDefault();
            this.uiScale.setSelected(Math.max(0, Math.min(this.uiScales.length - 1, this.uiScale.getSelected() + (event.key === "ArrowDown" ? 1 : -1))));
            this.uiScale.setOpen(false);
        });
        const interfaceText = layer.text(game, manager.getSysString(SysString_T.Interface), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 24, 15);
        const initialize = layer.button(game, 88, 11, 66, 21, TEX_INITIALIZE, TEX_INITIALIZE_DOWN, null, manager.getSysString(SysString_T.Initialize), () => this.onInitialize());

        initialize.tabIndex = 0;
        initialize.setAttribute("role", "button");
        initialize.setAttribute("aria-label", manager.getSysString(SysString_T.Initialize));
        initialize.addEventListener("keydown", event => {
            if (event.repeat || event.key !== " " && event.key !== "Enter") return;

            event.preventDefault();
            manager.playButtonSound(true);
            this.onInitialize();
        });
        const displayText = layer.text(game, manager.getSysString(SysString_T.Display), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 76 - layer.measureText(manager.getSysString(SysString_T.Display)), 82);
        const audioRows: HTMLElement[][] = [];
        const volumes: [keyof AudioVolumeConfig_T, SysString_T][] = [["soundVolume", SysString_T.SFXVol], ["musicVolume", SysString_T.MusicVol]];

        if (manager.hasSystemVoice()) volumes.push(["wavVoiceVolume", SysString_T.SystemVoice]);
        if (manager.hasTutorialVoice()) volumes.push(["oggVoiceVolume", SysString_T.TutorialVoice]);
        volumes.forEach(([key, id], index) => {
            const label = manager.getSysString(id);
            const combo = new NCComboBox(layer, this.audio, 107, 11 + index * 19, ...COMBO_SIZE);

            const text = layer.text(this.audio, label, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 98 - layer.measureText(label), 14 + index * 19);
            combo.setItems([SysString_T.VeryHigh, SysString_T.High, SysString_T.Average, SysString_T.Low, SysString_T.VeryLow, SysString_T.Off].map(id => manager.getSysString(id)));
            combo.element.tabIndex = 0;
            combo.element.setAttribute("role", "combobox");
            combo.element.setAttribute("aria-label", label);
            combo.element.addEventListener("keydown", event => {
                if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

                event.preventDefault();
                combo.setSelected(Math.max(0, Math.min(5, combo.getSelected() + (event.key === "ArrowDown" ? 1 : -1))));
                combo.setOpen(false);
            });
            this.audioKeys.push(key);
            this.audioCombos.push(combo);
            audioRows.push([text, combo.element]);
        });

        this.backgroundAudio = new NCComboBox(layer, this.audio, 107, 87, ...COMBO_SIZE);
        this.backgroundAudio.setItems(["All", "No Music", "Combat", "None"]);
        this.backgroundAudio.element.tabIndex = 0;
        this.backgroundAudio.element.setAttribute("role", "combobox");
        this.backgroundAudio.element.setAttribute("aria-label", "Background Audio");
        this.backgroundAudio.element.addEventListener("keydown", event => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

            event.preventDefault();
            this.backgroundAudio.setSelected(Math.max(0, Math.min(3, this.backgroundAudio.getSelected() + (event.key === "ArrowDown" ? 1 : -1))));
            this.backgroundAudio.setOpen(false);
        });
        audioRows.push([layer.text(this.audio, "Background Audio", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 98 - layer.measureText("Background Audio"), 90), this.backgroundAudio.element]);

        this.enhancedAudio = layer.checkbox(this.audio, 25, 106, 125, 17, "Enhanced Audio");
        audioRows.push([this.enhancedAudio]);

        [SysString_T.Player, SysString_T.Monsters, SysString_T.OtherPCs, SysString_T.Clan, SysString_T.PartyNames, SysString_T.GeneralNames].forEach((id, index) => {
            const x = index < 3 ? 84 : 95, y = index < 3 ? [85, 99, 116][index] : 133 + (index - 3) * 17;
            const checkbox = layer.checkbox(game, x, y, 100, 12, manager.getSysString(id), index === 2 ? () => this.updateNameControls() : null);

            this.nameChecks.push(checkbox);
        });
        this.autoTrackingPawn = layer.checkbox(game, 25, 240, 100, 12, manager.getSysString(SysString_T.Tracking));
        this.useColorCursor = layer.checkbox(game, 135, 240, 100, 12, manager.getSysString(SysString_T.GraphicCursor));
        this.arrowMode = layer.checkbox(game, 25, 257, 100, 12, manager.getSysString(SysString_T.Arrow3D));
        this.showZoneTitle = layer.checkbox(game, 135, 257, 100, 12, manager.getSysString(SysString_T.ShowRegion));
        this.enterChatting = layer.checkbox(game, 25, 200, 100, 12, manager.getSysString(SysString_T.EnterChat));
        this.oldChatting = layer.checkbox(game, 135, 200, 100, 12, manager.getSysString(SysString_T.AutoCode));
        this.transparencyMode = layer.checkbox(game, 164, 15, 100, 12, manager.getSysString(SysString_T.Transparent));
        this.systemMsgWnd = layer.checkbox(game, 25, 327, 150, 12, manager.getSysString(SysString_T.SystemMessageWindow), () => this.updateSystemMessageControls());
        this.systemMsgWndDamage = layer.checkbox(game, 36, 344, 70, 12, manager.getSysString(SysString_T.Damage));
        this.systemMsgWndExpendableItem = layer.checkbox(game, 120, 344, 130, 12, manager.getSysString(SysString_T.Consumables));
        this.titleStatus = layer.checkbox(game, 25, 361, 180, 12, "Status in title when inactive", () => this.updateTitleStatusControls());
        this.titleStatusCp = layer.checkbox(game, 36, 378, 40, 12, "CP");
        this.titleStatusHp = layer.checkbox(game, 84, 378, 40, 12, "HP");
        this.titleStatusMp = layer.checkbox(game, 132, 378, 40, 12, "MP");
        this.invertMouseWheel = layer.checkbox(this.controls, 25, 0, 150, 12, "Invert mouse scroll");
        this.useJoystick = layer.checkbox(game, 135, 217, 100, 12, manager.getSysString(SysString_T.UseJoystick)); // C4 0x100caa9e, only with a pad
        [this.enhancedAudio, ...this.nameChecks, this.autoTrackingPawn, this.useColorCursor, this.arrowMode, this.showZoneTitle, this.enterChatting, this.oldChatting, this.transparencyMode, this.systemMsgWnd, this.systemMsgWndDamage, this.systemMsgWndExpendableItem, this.titleStatus, this.titleStatusCp, this.titleStatusHp, this.titleStatusMp, this.invertMouseWheel].forEach(checkbox => {
            checkbox.tabIndex = 0;
            checkbox.addEventListener("keydown", event => {
                if (checkbox.getAttribute("aria-disabled") === "true" || event.repeat || event.key !== " " && event.key !== "Enter") return;

                event.preventDefault();
                checkbox.setChecked(!checkbox.getChecked());
                if (checkbox === this.nameChecks[2]) this.updateNameControls();
                if (checkbox === this.systemMsgWnd) this.updateSystemMessageControls();
                if (checkbox === this.titleStatus) this.updateTitleStatusControls();
            });
        });
        const lootLabel = manager.getSysString(SysString_T.PartyLoot);

        const lootText = layer.text(game, lootLabel, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 79 - layer.measureText(lootLabel), 377);
        this.partyLooting = new NCComboBox(layer, game, 87, 374, 140, 17);
        this.partyLooting.setItems(PARTY_LOOT_OPTIONS.map(id => manager.getSysString(id)));
        this.partyLooting.onChange = index => { this.lootType = index as PartyLootType_T; };
        this.partyLooting.element.tabIndex = 0;
        this.partyLooting.element.setAttribute("role", "combobox");
        this.partyLooting.element.setAttribute("aria-label", lootLabel);
        this.partyLooting.element.addEventListener("keydown", event => {
            if (!this.lootEnabled || event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

            event.preventDefault();
            this.lootType = Math.max(PartyLootType_T.ITEM_LOOTER, Math.min(PARTY_LOOT_OPTIONS.length - 1, this.lootType + (event.key === "ArrowDown" ? 1 : -1))) as PartyLootType_T;
            this.partyLooting.setSelected(this.lootType);
            this.partyLooting.setOpen(false);
        });
        this.forceAttackKey = new NCComboBox(layer, this.controls, 0, 0, ...COMBO_SIZE);
        this.fixedAttackKey = new NCComboBox(layer, this.controls, 0, 0, ...COMBO_SIZE);
        this.corpseSelectKey = new NCComboBox(layer, this.controls, 0, 0, ...COMBO_SIZE);
        const modifierRows = [this.forceAttackKey, this.fixedAttackKey, this.corpseSelectKey].map((combo, index) => {
            const label = ["Forced attack", "Fixed attack", "Corpse select"][index];

            combo.setItems(["Ctrl", "Alt", "Shift"]);
            combo.element.tabIndex = 0;
            combo.element.setAttribute("role", "combobox");
            combo.element.setAttribute("aria-label", label);
            combo.element.addEventListener("keydown", event => {
                if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

                event.preventDefault();
                combo.setSelected(Math.max(0, Math.min(this.modifierKeys.length - 1, combo.getSelected() + (event.key === "ArrowDown" ? 1 : -1))));
                combo.setOpen(false);
            });
            return [layer.text(this.controls, label, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 0, 0), combo.element];
        });
        this.lowerDetail = layer.checkbox(this.video, 25, 199, 100, 12, manager.getSysString(SysString_T.LowerDetail), () => this.updateLowerDetailControls()); // NWindow 0x100c9fd9, xdat FrameBox
        this.bindCheckBoxKey(this.lowerDetail, () => this.updateLowerDetailControls());
        layoutSections(this.video, [
            [[gammaText, this.gamma.element], [textureText, this.textureDetail.element], [modelText, this.modelDetail.element], [motionText, this.skipAnim.element]],
            [[terrainText, this.terrainRange.element], [rangeText, this.pawnRange.element], [limitText, this.pawnLimit.element], [this.lowerDetail, this.useTrilinear]],
            [[reflectionText, this.waterReflection.element], [antiAliasingText, this.antiAliasing.element], [shadowDistanceText, this.shadowDistance.element], [groundDetailText, this.groundDetail.element], [shaderText, this.shader.element]],
            [[scaleText, this.uiScale.element], [skillEffectLightingText, this.skillEffectLighting.element], [ambientOcclusionText, this.ambientOcclusion.element], [this.sortTransparent, this.staticMeshLod], [this.lightShafts, this.enhancedFog]]
        ]);
        layoutSections(this.audio, [audioRows]);
        const names = document.createElement("div");

        names.className = "ndom-options-names";
        this.nameChecks.forEach((checkbox, index) => {
            if (index >= 3) checkbox.style.marginLeft = "12px";
            names.appendChild(checkbox);
        });
        this.systemMsgWndDamage.style.marginLeft = "12px";
        this.titleStatusCp.style.marginLeft = "12px";
        layoutSections(game, [
            [[interfaceText, initialize, this.transparencyMode]],
            [[displayText, names]],
            [[this.enterChatting, this.oldChatting], [this.useJoystick], [this.autoTrackingPawn, this.useColorCursor], [this.arrowMode, this.showZoneTitle]],
            [[this.systemMsgWnd], [this.systemMsgWndDamage, this.systemMsgWndExpendableItem]],
            [[lootText, this.partyLooting.element]],
            [[this.titleStatus], [this.titleStatusCp, this.titleStatusHp, this.titleStatusMp]]
        ]);
        names.parentElement.classList.add("ndom-options-tree");
        const bindings = document.createElement("div");
        const headings = document.createElement("div");

        bindings.className = "ndom-control-bindings";
        headings.className = "ndom-control-heading";
        ["Window", "Key", "Clear"].forEach(label => layer.text(headings, label, NWindowStyle.VALUE_COLOR));
        this.bindingList = layer.scrollPane(bindings, 0, 0, WIDTH - 38, 208, 26);
        this.bindingList.setContentHeight(WINDOW_ACTIONS.length * 26);
        WINDOW_ACTIONS.forEach(({ id, label }, index) => {
            const row = document.createElement("div");

            row.className = "ndom-control-binding";
            layer.text(row, label);
            const button = layer.button(row, 0, 0, 110, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, "", () => this.startKeyCapture(id), null, 76);
            const clearBinding = () => {
                this.cancelKeyCapture();
                this.windowKeyBindings[id] = "";
                this.updateKeyBindings();
            };
            const clearCrop = FRAME_CROPS.close ? (texture: string) => getFrameCrop(layer, texture, 15, 15, FRAME_CROPS.close) : null;
            const clear = layer.button(row, 0, 0, 15, 15, FRAME_TEXTURES.frameClose, FRAME_TEXTURES.frameCloseDown, null, null, clearBinding, null, 15, clearCrop);

            button.setAttribute("aria-label", `Rebind ${label}`);
            clear.setAttribute("aria-label", `Clear ${label} binding`);
            clear.title = `Clear ${label} binding`;
            [button, clear].forEach(element => element.addEventListener("focus", () => {
                const top = index * 26, scroll = this.bindingList.getScroll();

                if (top < scroll) this.bindingList.setScroll(top);
                else if (top + 26 > scroll + 208) this.bindingList.setScroll(top + 26 - 208);
            }));
            this.bindKeyButton(button, () => this.startKeyCapture(id));
            this.bindKeyButton(clear, clearBinding);
            this.bindingButtons.set(id, button);
            this.bindingRows.set(id, row);
            this.bindingList.content.appendChild(row);
        });
        const bindingHelp = layer.text(null, "Click a key to rebind; Esc cancels.");
        const resetBindings = layer.button(this.controls, 0, 0, 150, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, "Reset key bindings", () => this.resetKeyBindings(), null, 76);

        resetBindings.setAttribute("aria-label", "Reset key bindings");
        this.bindKeyButton(resetBindings, () => this.resetKeyBindings());
        this.bindingStatus = layer.text(null, "F1–F12 are reserved for shortcuts.");
        this.bindingStatus.classList.add("ndom-binding-status");
        this.bindingStatus.setAttribute("role", "status");
        layoutSections(this.controls, [[[this.invertMouseWheel], ...modifierRows], [[bindingHelp], [headings], [bindings], [resetBindings], [this.bindingStatus]]]);
        resetBindings.parentElement.style.justifyContent = "center";
        this.updateKeyBindings();
        this.updateGMControls();
        const footer = document.createElement("div");

        footer.className = "ndom-options-footer";
        this.element.appendChild(footer);
        [SysString_T.OK, SysString_T.Cancel, SysString_T.Apply].forEach((id, index) => {
            const press = () => {
                if (index !== 1) this.apply();
                if (index !== 2) this.setVisible(false);
            };
            const button = layer.button(footer, 11 + index * 80, 450, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(id), press);

            button.tabIndex = 0;
            button.setAttribute("role", "button");
            button.setAttribute("aria-label", manager.getSysString(id));
            button.addEventListener("keydown", event => {
                if (event.repeat || event.key !== " " && event.key !== "Enter") return;

                event.preventDefault();
                manager.playButtonSound(true);
                press();
            });
        });
        new ResizeObserver(() => this.updateBackground()).observe(this.element);
    }

    protected createVideoCombo(label: string, items: SysString_T[]) {
        const manager = this.layer.getManager(), combo = new NCComboBox(this.layer, this.video, 107, 0, ...COMBO_SIZE);

        combo.setItems(items.map(id => manager.getSysString(id)));
        combo.element.tabIndex = 0;
        combo.element.setAttribute("role", "combobox");
        combo.element.setAttribute("aria-label", label);
        combo.element.addEventListener("keydown", event => {
            if (combo.element.inert || event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

            event.preventDefault();
            combo.setSelected(Math.max(0, Math.min(items.length - 1, combo.getSelected() + (event.key === "ArrowDown" ? 1 : -1))));
            combo.setOpen(false);
        });

        return combo;
    }

    protected setVideoControlEnabled(control: HTMLElement, enabled: boolean) {
        control.inert = !enabled;
        control.setAttribute("aria-disabled", String(!enabled));
        control.style.opacity = enabled ? "" : "0.5";
        control.tabIndex = enabled ? 0 : -1;
    }

    public setLowerDetail(enabled: boolean) {
        this.lowerDetail.setChecked(enabled);
        this.updateLowerDetailControls();
    }

    protected updateLowerDetailControls() {
        const enabled = !this.lowerDetail.getChecked();

        this.waterReflection.setOpen(false);
        this.setVideoControlEnabled(this.waterReflection.element, enabled && this.hasWaterReflection());
        for (const combo of [this.textureDetail, this.modelDetail, this.skipAnim, this.terrainRange, this.pawnRange, this.shader, this.shadowDistance, this.groundDetail]) { // NWindow 0x100c6d60, OptionWnd.MinFrameRateOn
            combo.setOpen(false);
            this.setVideoControlEnabled(combo.element, enabled);
        }
    }

    public placeOnScreen(width: number, height: number) {
        const element = this.element;

        if (element.hidden) element.style.display = "block";
        const h = element.offsetHeight;

        if (element.hidden) element.style.display = "";
        this.layer.place(element, Math.trunc((width - WIDTH) * 0.5), Math.max(0, Math.trunc((height - h) * 0.5)), WIDTH, h);
    }

    public isVisible() { return !this.element.hidden; }

    public setVisible(isVisible: boolean) {
        this.cancelKeyCapture();
        this.gamma.setOpen(false);
        this.pawnRange.setOpen(false);
        this.terrainRange.setOpen(false);
        this.pawnLimit.setOpen(false);
        this.waterReflection.setOpen(false);
        this.textureDetail.setOpen(false);
        this.modelDetail.setOpen(false);
        this.skipAnim.setOpen(false);
        this.antiAliasing.setOpen(false);
        this.skillEffectLighting.setOpen(false);
        this.shadowDistance.setOpen(false);
        this.groundDetail.setOpen(false);
        this.partyLooting.setOpen(false);
        this.forceAttackKey.setOpen(false);
        this.fixedAttackKey.setOpen(false);
        this.corpseSelectKey.setOpen(false);
        this.uiScale.setOpen(false);
        this.audioCombos.forEach(combo => combo.setOpen(false));
        this.backgroundAudio.setOpen(false);
        this.element.hidden = !isVisible;

        if (isVisible) {
            this.updateGMControls();
            const gamma = this.getGamma();

            this.gamma.setSelected(gamma === 0 ? GAMMA_STEPS.length : GAMMA_STEPS.indexOf(gamma));
            const range = this.getPawnRange();

            this.terrainRange.setSelected(5 - this.getFogPreset());
            this.pawnLimit.setSelected(6 - this.getOptions().renderActorLimitOpt);
            this.pawnRange.setSelected(range < 1.5 ? 4 : range < 2 ? 3 : range < 2.5 ? 2 : range < 3 ? 1 : 0);
            this.uiScales = this.getUIScales();
            this.uiScale.setItems(this.uiScales.map(scale => `${scale * 100}%`));
            this.uiScale.setSelected(this.uiScales.indexOf(this.getUIScale()));

            const options = this.getOptions();

            this.waterReflection.setSelected(options.waterReflection);
            this.shader.setSelected(options.postProcessType);
            this.shadowDistance.setSelected(!options.pawnShadow ? 0 : options.extendedShadows ? 2 : 1);
            this.staticMeshLod.setChecked(options.staticMeshLod);
            this.ambientOcclusion.setSelected(AMBIENT_OCCLUSION_MODES.indexOf(options.ambientOcclusion));
            this.lightShafts.setChecked(options.lightShafts);
            this.enhancedFog.setChecked(options.enhancedFog);
            this.sortTransparent.setChecked(options.sortTransparent);
            this.skillEffectLighting.setSelected(this.skillEffectLightingModes.indexOf(options.skillEffectLighting));
            this.groundDetail.setSelected(!options.renderDeco ? 0 : options.extendedGroundDetail ? 2 : 1);
            this.useTrilinear.setChecked(options.useTrilinear);
            this.textureDetail.setSelected(options.textureDetail);
            this.modelDetail.setSelected(options.modelDetail);
            this.skipAnim.setSelected(options.skipAnim);
            this.antiAliasingLevels = this.getAntiAliasingLevels();
            this.antiAliasing.setItems(this.antiAliasingLevels.map(level => this.layer.getManager().getSysString(SysString_T.NoAntiAliasing + level)));
            this.antiAliasing.setSelected(Math.max(0, this.antiAliasingLevels.indexOf(options.antiAliasing)));
            this.setLowerDetail(this.getMinimumFrameRate());

            this.nameChecks.forEach((checkbox, index) => checkbox.setChecked(options[this.nameKeys[index]] as boolean));
            this.updateNameControls();
            this.useJoystick.setChecked(options.useJoystick);
            this.setJoystickVisible(this.hasJoystick());
            this.autoTrackingPawn.setChecked(options.autoTrackingPawn);
            this.useColorCursor.setChecked(options.useColorCursor);
            this.arrowMode.setChecked(options.arrowMode);
            this.showZoneTitle.setChecked(options.showZoneTitle);
            this.enterChatting.setChecked(options.enterChatting);
            this.oldChatting.setChecked(options.oldChatting);
            this.transparencyMode.setChecked(options.transparencyMode);
            this.systemMsgWnd.setChecked(options.systemMsgWnd);
            this.systemMsgWndDamage.setChecked(options.systemMsgWndDamage);
            this.systemMsgWndExpendableItem.setChecked(options.systemMsgWndExpendableItem);
            this.updateSystemMessageControls();
            this.titleStatus.setChecked(options.titleStatus);
            this.titleStatusCp.setChecked(options.titleStatusCp);
            this.titleStatusHp.setChecked(options.titleStatusHp);
            this.titleStatusMp.setChecked(options.titleStatusMp);
            this.updateTitleStatusControls();
            this.lootType = options.partyLooting;
            this.partyLooting.setSelected(this.lootType);
            this.invertMouseWheel.setChecked(options.invertMouseWheel);
            this.forceAttackKey.setSelected(this.modifierKeys.indexOf(options.forceAttackKey));
            this.fixedAttackKey.setSelected(this.modifierKeys.indexOf(options.fixedAttackKey));
            this.corpseSelectKey.setSelected(this.modifierKeys.indexOf(options.corpseSelectKey));
            this.windowKeyBindings = { ...options.windowKeyBindings };
            this.updateKeyBindings();
            const audio = this.getAudioOptions();

            this.backgroundAudio.setSelected(this.backgroundAudioModes.indexOf(audio.backgroundAudio));
            this.enhancedAudio.setChecked(audio.enhancedAudio);
            this.updatePartyLootControl();
            this.audioCombos.forEach((combo, index) => {
                const value = audio[this.audioKeys[index]];
                const selected = value >= 1 ? 0 : value >= 0.8 ? 1 : value >= 0.6 ? 2 : value >= 0.4 ? 3 : value >= 0.2 ? 4 : 5;

                combo.setSelected(selected);
            });
            this.selectTab(this.selectedTab);
            this.layer.activate(this.element);
        } else if (this.element.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    }

    public toggle() {
        this.setVisible(!this.isVisible());
        const manager = this.layer.getManager();

        if (this.isVisible()) manager.playWindowSound();
        else manager.playWindowCloseSound();
    }

    public captureKeyEvent(event: KeyboardEvent) {
        if (event.type === "keyup") return this.capturedKeys.delete(event.code) || this.captureAction !== null;
        if (event.repeat && this.capturedKeys.has(event.code)) return true;

        this.capturedKeys.delete(event.code);
        if (this.captureAction === null) return false;

        this.capturedKeys.add(event.code);
        if (event.isComposing || event.repeat) return true;
        if (event.key === "Escape") {
            this.cancelKeyCapture();
            return true;
        }
        if (/^(Control|Alt|Shift|Meta)(Left|Right)$/.test(event.code)) return true;

        const chord = getWindowKeyChord(event);

        if (event.metaKey || !isWindowKeyChord(chord)) {
            this.layer.renderText(this.bindingStatus, /^F\d+$/.test(event.code) ? "Function keys are reserved for shortcuts." : "That key combination is reserved.", NWindowStyle.VALUE_COLOR);
            return true;
        }
        const conflict = WINDOW_ACTIONS.find(action => action.id !== this.captureAction && this.windowKeyBindings[action.id] === chord);

        if (conflict) {
            this.layer.renderText(this.bindingStatus, `${formatWindowKeyChord(chord)} is assigned to ${conflict.label}.`, NWindowStyle.VALUE_COLOR);
            return true;
        }

        this.windowKeyBindings[this.captureAction] = chord;
        this.cancelKeyCapture();
        return true;
    }

    public cancelKeyCapture() {
        this.captureAction = null;
        this.updateKeyBindings();
        this.layer.renderText(this.bindingStatus, "F1–F12 are reserved for shortcuts.", NWindowStyle.VALUE_COLOR);
    }

    protected startKeyCapture(id: WindowAction_T) {
        if (this.bindingRows.get(id)!.hidden) return;

        this.cancelKeyCapture();
        this.captureAction = id;
        this.bindingButtons.get(id)!.setLabel("Press a key…");
        this.bindingButtons.get(id)!.focus();
        this.layer.renderText(this.bindingStatus, "Press a key combination. Esc cancels.", NWindowStyle.DEFAULT_COLOR);
    }

    protected bindCheckBoxKey(checkbox: NDomCheckBox_T, onChange: () => void = null) {
        checkbox.tabIndex = 0;
        checkbox.addEventListener("keydown", event => {
            if (event.repeat || event.key !== " " && event.key !== "Enter") return;

            event.preventDefault();
            checkbox.setChecked(!checkbox.getChecked());
            if (onChange) onChange();
        });
    }

    protected bindKeyButton(button: NDomButton_T, press: () => void) {
        button.tabIndex = 0;
        button.setAttribute("role", "button");
        button.addEventListener("keydown", event => {
            if (event.repeat || event.key !== " " && event.key !== "Enter") return;

            event.preventDefault();
            press();
        });
    }

    protected resetKeyBindings() {
        this.cancelKeyCapture();
        this.windowKeyBindings = getDefaultWindowKeyBindings();
        this.updateKeyBindings();
    }

    protected updateKeyBindings() {
        for (const { id } of WINDOW_ACTIONS) {
            const button = this.bindingButtons.get(id)!;

            button.setLabel(formatWindowKeyChord(this.windowKeyBindings[id]));
            button.title = formatWindowKeyChord(this.windowKeyBindings[id]);
        }
    }

    public updateGMControls() {
        const visible = this.canUseGMControls ? this.canUseGMControls() : false;

        if (visible === this.gmControlsVisible) return;

        this.gmControlsVisible = visible;
        this.bindingRows.get("gm")!.hidden = this.bindingRows.get("gmPetitions")!.hidden = !visible;
        if (!visible && (this.captureAction === "gm" || this.captureAction === "gmPetitions")) this.cancelKeyCapture();
        this.bindingList.setContentHeight((WINDOW_ACTIONS.length - (visible ? 0 : 2)) * 26);
    }

    public updatePartyLootControl() {
        if (!this.isVisible()) return;

        const enabled = this.canChangePartyLoot();

        if (enabled === this.lootEnabled) return;

        this.lootEnabled = enabled;
        this.partyLooting.setOpen(false);
        this.partyLooting.element.inert = !enabled;
        this.partyLooting.element.setAttribute("aria-disabled", String(!enabled));
        this.partyLooting.element.tabIndex = enabled ? 0 : -1;
    }

    protected selectTab(index: number) {
        this.cancelKeyCapture();
        this.gamma.setOpen(false);
        this.pawnRange.setOpen(false);
        this.terrainRange.setOpen(false);
        this.pawnLimit.setOpen(false);
        this.waterReflection.setOpen(false);
        this.textureDetail.setOpen(false);
        this.modelDetail.setOpen(false);
        this.skipAnim.setOpen(false);
        this.antiAliasing.setOpen(false);
        this.selectedTab = index;
        this.game.hidden = index !== 2;
        this.audio.hidden = index !== 1;
        this.video.hidden = index !== 0;
        this.controls.hidden = index !== 3;
        this.partyLooting.setOpen(false);
        this.forceAttackKey.setOpen(false);
        this.fixedAttackKey.setOpen(false);
        this.corpseSelectKey.setOpen(false);
        this.uiScale.setOpen(false);
        this.audioCombos.forEach(combo => combo.setOpen(false));
        this.backgroundAudio.setOpen(false);
        this.tabs.forEach((tab, i) => {
            tab.setTextures(i === index ? TEX_TAB_SELECTED : TEX_TAB, TEX_TAB_SELECTED);
            tab.setAttribute("aria-selected", String(i === index));
        });
        this.updateBackground();
    }

    protected updateBackground() {
        if (!this.element.offsetWidth) return;

        const width = this.element.offsetWidth, height = this.element.offsetHeight - 48;
        const image = this.layer.getManager().canvas.getTexture(TEX_BACK);
        const canvas = this.background, context = canvas.getContext("2d");

        canvas.width = width;
        canvas.height = height;
        context.imageSmoothingEnabled = false;
        context.drawImage(image, 0, this.backRows.body, 256, 1, 0, 0, width, height - 4);
        context.drawImage(image, 0, this.backRows.edge, 256, 4, 0, height - 4, width, 4);

        const panel = [this.video, this.audio, this.game, this.controls][this.selectedTab];

        for (const section of Array.from(panel.children) as HTMLElement[]) {
            const x = panel.offsetLeft + section.offsetLeft, y = panel.offsetTop + section.offsetTop - 48;
            const w = section.offsetWidth, h = section.offsetHeight;

            context.clearRect(x, y, w, h);
            for (let row = 0; row < 3; row++)
                for (let col = 0; col < 3; col++)
                    context.drawImage(image, [11, 12, 244][col], this.backRows.panel[row], [1, 232, 1][col], [1, 27, 1][row], x + [0, 1, w - 1][col], y + [0, 1, h - 1][row], [1, w - 2, 1][col], [1, h - 2, 1][row]);
        }
    }

    protected updateNameControls() {
        const enabled = this.nameChecks[2].getChecked();

        this.nameChecks.slice(3).forEach(checkbox => {
            checkbox.setAttribute("aria-disabled", String(!enabled));
            checkbox.style.pointerEvents = enabled ? "auto" : "none";
            checkbox.style.opacity = enabled ? "" : "0.5";
            checkbox.tabIndex = enabled ? 0 : -1;
        });
    }

    protected updateSystemMessageControls() {
        const enabled = this.systemMsgWnd.getChecked();

        [this.systemMsgWndDamage, this.systemMsgWndExpendableItem].forEach(checkbox => {
            checkbox.setAttribute("aria-disabled", String(!enabled));
            checkbox.style.pointerEvents = enabled ? "" : "none";
            checkbox.style.opacity = enabled ? "" : "0.5";
            checkbox.tabIndex = enabled ? 0 : -1;
        });
    }

    protected updateTitleStatusControls() {
        const enabled = this.titleStatus.getChecked();

        [this.titleStatusCp, this.titleStatusHp, this.titleStatusMp].forEach(checkbox => {
            checkbox.setAttribute("aria-disabled", String(!enabled));
            checkbox.style.pointerEvents = enabled ? "auto" : "none";
            checkbox.style.opacity = enabled ? "" : "0.5";
            checkbox.tabIndex = enabled ? 0 : -1;
        });
    }

    protected apply() {
        const gamma = this.gamma.getSelected();

        this.onApplyGamma(gamma === GAMMA_STEPS.length ? 0 : GAMMA_STEPS[gamma]);
        this.onApplyFogPreset(5 - this.terrainRange.getSelected());
        this.onApplyPawnRange(PAWN_RANGES[this.pawnRange.getSelected()]);
        this.onApplyUIScale(this.uiScales[this.uiScale.getSelected()]);
        this.updatePartyLootControl();
        if (!this.lootEnabled) {
            this.lootType = this.getOptions().partyLooting;
            this.partyLooting.setSelected(this.lootType);
        }
        this.onApplyAudio(this.getSelectedAudio());
        this.onApply(this.getSelectedOptions());
        this.onApplyMinimumFrameRate(this.lowerDetail.getChecked());
    }

    protected setJoystickVisible(isVisible: boolean) { this.useJoystick.parentElement.style.display = isVisible ? "" : "none"; }
    protected getSelectedAudio() {
        const audio = { ...this.getAudioOptions() };

        this.audioKeys.forEach((key, index) => audio[key] = this.audioGains[this.audioCombos[index].getSelected()]);
        audio.backgroundAudio = this.backgroundAudioModes[this.backgroundAudio.getSelected()];
        audio.enhancedAudio = this.enhancedAudio.getChecked();
        return audio;
    }

    protected getSelectedWaterReflection(): WaterEffect_T { return this.waterReflection.getSelected(); }

    protected getSelectedOptions() { return { renderActorLimitOpt: 6 - this.pawnLimit.getSelected(), waterReflection: this.getSelectedWaterReflection(), antiAliasing: this.antiAliasingLevels[this.antiAliasing.getSelected()], modelDetail: this.modelDetail.getSelected(), skipAnim: this.skipAnim.getSelected(), postProcessType: this.shader.getSelected(), textureDetail: this.textureDetail.getSelected(), useTrilinear: this.useTrilinear.getChecked(), renderDeco: this.groundDetail.getSelected() > 0, extendedGroundDetail: this.groundDetail.getSelected() === 2, pawnShadow: this.shadowDistance.getSelected() > 0, extendedShadows: this.shadowDistance.getSelected() === 2, sortTransparent: this.sortTransparent.getChecked(), staticMeshLod: this.staticMeshLod.getChecked(), ambientOcclusion: AMBIENT_OCCLUSION_MODES[this.ambientOcclusion.getSelected()], lightShafts: this.lightShafts.getChecked(), enhancedFog: this.enhancedFog.getChecked(), skillEffectLighting: this.skillEffectLightingModes[this.skillEffectLighting.getSelected()], ...Object.fromEntries(this.nameKeys.map((key, index) => [key, this.nameChecks[index].getChecked()])), autoTrackingPawn: this.autoTrackingPawn.getChecked(), useColorCursor: this.useColorCursor.getChecked(), arrowMode: this.arrowMode.getChecked(), showZoneTitle: this.showZoneTitle.getChecked(), enterChatting: this.enterChatting.getChecked(), oldChatting: this.oldChatting.getChecked(), transparencyMode: this.transparencyMode.getChecked(), systemMsgWnd: this.systemMsgWnd.getChecked(), systemMsgWndDamage: this.systemMsgWndDamage.getChecked(), systemMsgWndExpendableItem: this.systemMsgWndExpendableItem.getChecked(), partyLooting: this.lootType, invertMouseWheel: this.invertMouseWheel.getChecked(), useJoystick: this.useJoystick.getChecked(), forceAttackKey: this.modifierKeys[this.forceAttackKey.getSelected()], fixedAttackKey: this.modifierKeys[this.fixedAttackKey.getSelected()], corpseSelectKey: this.modifierKeys[this.corpseSelectKey.getSelected()], windowKeyBindings: { ...this.windowKeyBindings }, titleStatus: this.titleStatus.getChecked(), titleStatusCp: this.titleStatusCp.getChecked(), titleStatusHp: this.titleStatusHp.getChecked(), titleStatusMp: this.titleStatusMp.getChecked() } as GameOptions_T; }
}

function layoutSections(parent: HTMLElement, sections: HTMLElement[][][]) {
    parent.classList.add("ndom-options-content");
    sections.forEach(rows => {
        const section = document.createElement("div");

        section.className = "ndom-options-section";
        const columnWidth = Math.max(0, ...rows.filter(elements => elements.length === 2 && elements.every(element => element.getAttribute("role") === "checkbox")).map(elements => 16 + parseFloat(elements[0].querySelector<HTMLElement>(".ndom-text").style.width)));

        rows.forEach(elements => {
            const row = document.createElement("div");

            row.className = "ndom-options-row";
            elements.forEach(element => {
                if (element.getAttribute("role") === "checkbox") {
                    const label = element.querySelector<HTMLElement>(".ndom-text");

                    element.style.width = `${16 + parseFloat(label.style.width)}px`;
                }
                if (elements.length === 2 && elements.every(element => element.getAttribute("role") === "checkbox") && element === elements[0])
                    element.style.minWidth = `${columnWidth}px`;

                row.appendChild(element);
            });
            section.appendChild(row);
        });
        parent.appendChild(section);
    });
}

export default NCOptionWnd;
