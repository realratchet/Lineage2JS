import NCBroadcastObserverWnd from "@chronicle/nwindow/nc-broadcast-observer-wnd";
import EventMatchMessageWnd from "@chronicle/nwindow/event-match-message-wnd";
import NCBroadcastGMWnd from "./nc-broadcast-gm-wnd";
import type NCPartyWnd from "./nc-party-wnd";
import type { EventMatchState_T } from "../network/network-event-match";
import NCPluginsWnd from "@chronicle/nwindow/nc-plugins-wnd";
import { loadBuiltInPlugins, loadPlugins, type InstalledPlugin_T } from "../plugins/plugin-file";
import { PledgePowerMode_T } from "@chronicle/nwindow/nc-pledge-power-wnd";
import { TradePane_T } from "@chronicle/nwindow/nc-trade-wnd";
import { loginExitUrl } from "../build-settings";
import { getClientStorageKey } from "../game-version";
import { setLoadingProgress, hideLoadingProgress, loadingTexts } from "../loading-progress";
import * as GamePackets from "@chronicle/network/game-packets";
import { EDrawType_T } from "@l2js/engine/contracts/actor";
import { SHADER_OPTIONS, getAmbientOcclusionMode, type AudioConfig_T } from "@chronicle/assets/unreal/contracts/config";
import { WaterEffect_T, type GameOptions_T } from "../game/game-options";
import { getShaderOption, setShaderOption } from "@chronicle/game/shader-options";
import { WINDOW_ACTIONS, getDefaultWindowKeyBindings, getWindowKeyChord, validateWindowKeyBindings, type WindowAction_T } from "../game/window-key-bindings";
import { Vector3 } from "three";
import { GAMMA_STEPS } from "../rendering/display-gamma";
import NWindowManager from "@chronicle/nwindow/nwindow-manager";
import { NAMEPLATE_FONT, UI_SCALES, type default as NWindowCanvas } from "./nwindow-canvas";
import type BaseActor from "../base-actor";
import type RenderManager from "../rendering/render-manager";
import Nameplate from "../rendering/nameplate";
import GroundItemLabel from "../rendering/ground-item-label";
import ChatBalloon, { CHAT_BALLOON_TEXTURES } from "@chronicle/rendering/chat-balloon";
import LandmarkComponent from "../rendering/components/landmark-component";
import NDomLayer from "./ndom";
import NCCreditWnd from "./credit-wnd";
import type { TargetStatus_T } from "./nc-target-status-wnd";
import type { ShortcutEntry_T } from "@chronicle/nwindow/shortcut-wnd";
import { getMacroIconTexture } from "@chronicle/nwindow/nc-macro-wnd";
import { getRelationMarks, RELATION_TEXTURES } from "@chronicle/nwindow/nameplate-marks";
import NCCoolTimeIcon from "./nc-cool-time-icon";
import { listReplayFiles, readReplayFile, saveReplayFile, deleteReplayFile } from "../network/replay-files";
import L2ReplayFile from "@chronicle/network/l2-replay-file";
import { TEX_START_BACK, type LobbyPawnLabel_T } from "@chronicle/nwindow/nc-lobby-wnd";
import type { PawnCreateSelection_T } from "./nc-pawn-create-wnd";
import { InventoryEquipmentSlot_T, ItemTooltipContext_T, ItemTooltipFlags_T, type InventoryEntry_T } from "@chronicle/nwindow/nc-inventory-wnd";
import type { GMClanInfo_T } from "./nc-gm-detail-status-wnd";
import { convertDDSTextureInfo } from "@l2js/engine/dds/dxt-decode";
import type { MenuButton_T } from "./nc-menu-wnd";
import type { MainTab_T } from "./nc-main-wnd";
import type { MapPartyMember_T } from "./nc-map-wnd";
import { PAWN_LIMITS } from "@chronicle/nwindow/nc-option-wnd";
import { PARTY_INVITATIONS } from "@chronicle/nwindow/party-loot-options";
import { DialogType_T } from "./nc-dialog-box";
import type NetworkManager from "../network/network-manager";
import type AssetManager from "../assets/asset-manager";
import type { GameServerInfo_T } from "../network/login-client";
import { encodeCrestImage, PLEDGE_CREST_WIDTH, PLEDGE_CREST_HEIGHT, PLEDGE_LARGE_CREST_WIDTH, PLEDGE_LARGE_CREST_HEIGHT, ALLY_CREST_WIDTH, ALLY_CREST_HEIGHT } from "../network/crest-encoder";
import NCTooltip from "@chronicle/nwindow/nc-tooltip";
import { ItemConsumeType_T, ItemEtcType_T, SystemMessageGroup_T, type GameStrings_T } from "@chronicle/assets/decode-worker/decode-protocol";
import type { IEngineComponent } from "../game/components";
import Skin, { type AbnormalStatusWndView_T, type ChatWndView_T, type MessengerWndView_T, type ChatFilterWndView_T, type CommandInfoWndView_T, type CommunityWndView_T, type DeliverWndView_T, type DialogBoxView_T, type WarningDialogBoxView_T, type FishViewportWndView_T, type GMClanWndView_T, type GMDetailStatusWndView_T, type GMInventoryWndView_T, type GMMagicSkillWndView_T, type GMQuestWndView_T, type GMStoreWndView_T, type GMWndView_T, type GMSnoopWndView_T, type GMSnoopManagerView_T, type GMPetitionWndView_T, type HennaInfoWndView_T, type HennaListWndView_T, type HeroTowerWndView_T, type InventoryWndView_T, type ItemEnchantWndView_T, type LoadingWndView_T, type LobbyWndView_T, type LoginServerWndView_T, type LoginWndView_T, type ReplayWndView_T, type ReplayLogoWndView_T, type MacroWndView_T, type MainWndView_T, type ManorShopWndView_T, type MapWndView_T, type TownMapWndView_T, type MatchWndView_T, type MenuWndView_T, type MessageWndView_T, type NPCHtmlViewerView_T, type ObserverWndView_T, type OlympiadControlWndView_T, type OlympiadPlayerWndView_T, type OlympiadTargetWndView_T, type OptionWndView_T, type PartyRoomMakingWndView_T, type PartyRoomWndView_T, type PawnCreateWndView_T, type PetStatusWndView_T, type PetWndView_T, type PetitionBeginWndView_T, type PetitionWndView_T, type PetitionFeedBackWndView_T, type PartyWndView_T, type CalcWndView_T, type QuestListInfoWndView_T, type TutorialViewerWndView_T, type EffectButtonView_T, type SiegeInfoWndView_T, type ManorInfoWndView_T, type ManorSeedSettingWndView_T, type ManorCropSettingWndView_T, type ManorCropSellWndView_T, type XMasSealWndView_T, type PlayerStatusWndView_T, type PledgePowerWndView_T, type PrivateBuyWndView_T, type PrivateShopWndView_T, type RecipeBookWndView_T, type RecipeBuyListWndView_T, type RecipeBuyManufactureWndView_T, type RecipeManufactureWndView_T, type RecipeShopWndView_T, type RecipeTreeWndView_T, type RecordMarkView_T, type RestartMenuWndView_T, type SSQMainBoardView_T, type SelectDeliverWndView_T, type ShopWndView_T, type ShortCutWndView_T, type SkillWndView_T, type StoreWndView_T, type SummonedWndView_T, type SystemMenuWndView_T, type TargetStatusWndView_T, type TradeWndView_T, type TrainWndView_T, type VIPShopWndView_T, type ZoneTitleWndView_T } from "@chronicle/nwindow/skin";
import type GameManager from "../game/game-manager";
import SystemMessage_T from "./system-message";
import type NCQuestWnd from "./nc-quest-wnd";
import NCRadarWnd from "./nc-radar-wnd";
import SysString_T from "./sys-string";
import { TEX_HELP_BACK } from "@chronicle/nwindow/nc-npc-html-viewer";
import { CommandType_T } from "@chronicle/network/command-parser";
import { EInputKey_T, EInputAction_T } from "@l2js/engine/contracts/input";
import NWindowStyle from "./nwindow-style";
import { maxChronicle, minChronicle } from "../chronicle-range";

export type Nameplate_T = { actor: BaseActor, name: string, title: string, isNpc: boolean, questMarkType: number, isSummon: boolean, isAttackable: boolean, isSelf: boolean, isPartyMember: boolean, isPledgeMember: boolean, isDead: boolean, isSitting: boolean, isChairSitting: boolean, abnormalState: number, karma: number, pvpFlag: GamePackets.PvpFlag_T, relation: number, recommendations: number, nameColor: number, titleColor: number, isLookingForParty: boolean, clanCrestId: number, allyCrestId: number, isTarget: boolean, isMouseTarget: boolean, isChatRange: boolean, privateStoreType: GamePackets.PrivateStoreType_T, matchedStoreType: GamePackets.PrivateStoreType_T, storeMessage: string, chatMessage: string };
export type PlateText_T = { title: string, titleColor: number, notice: string };

const waterReflectionKey = getClientStorageKey("option:WaterReflection");
const TEX_TARGET_BRACKET = "L2ui.NWindow.target";
const TEX_MOUSE_TARGET_BRACKET = "L2ui.NWindow.normal"; // UCanvas::Init 0x7f0769, TargetRenderType 1
const arrGaugeTextures = ["L2UI_CH3.Etc.Minibar_Magic", "L2UI_CH3.Etc.Minibar_Arrow", "L2UI_CH3.Etc.Minibar_water", "L2UI_CH3.Etc.Minibar_Food"];
const arrGaugeBack = ["L2UI_CH3.Etc.Minibar_Back21", "L2UI_CH3.Etc.Minibar_Back22", "L2UI_CH3.Etc.Minibar_Back23"];
const arrGaugeOrder = [GamePackets.GaugeColor_T.CYAN, GamePackets.GaugeColor_T.RED, GamePackets.GaugeColor_T.BLUE, GamePackets.GaugeColor_T.GREEN];
const storeMatchColors: Record<number, [number, number]> = { [GamePackets.PrivateStoreType_T.STORE_PRIVATE_SELL]: [NWindowStyle.GREEN_COLOR, NWindowStyle.STORE_SELL_MATCH_COLOR], [GamePackets.PrivateStoreType_T.STORE_PRIVATE_BUY]: [NWindowStyle.CYAN_COLOR, NWindowStyle.STORE_BUY_MATCH_COLOR], [GamePackets.PrivateStoreType_T.STORE_PRIVATE_MANUFACTURE]: [NWindowStyle.YELLOW_COLOR, NWindowStyle.STORE_MANUFACTURE_MATCH_COLOR], [GamePackets.PrivateStoreType_T.STORE_PRIVATE_PACKAGE_SELL]: [NWindowStyle.STORE_PACKAGE_SELL_COLOR, NWindowStyle.STORE_PACKAGE_SELL_MATCH_COLOR] };
const arrChatStoreTypes = [GamePackets.PrivateStoreType_T.STORE_PRIVATE_NONE, GamePackets.PrivateStoreType_T.STORE_PRIVATE_SELL_MANAGE, GamePackets.PrivateStoreType_T.STORE_PRIVATE_BUY_MANAGE, GamePackets.PrivateStoreType_T.STORE_PRIVATE_MANUFACTURE_MANAGE];
const storeBalloons: Record<number, [SysString_T, number]> = { [GamePackets.PrivateStoreType_T.STORE_PRIVATE_SELL]: [SysString_T.PrivateStoreSell, NWindowStyle.CHAT_TRADE_COLOR], [GamePackets.PrivateStoreType_T.STORE_PRIVATE_BUY]: [SysString_T.PrivateStoreBuy, NWindowStyle.STORE_BUY_BALLOON_COLOR], [GamePackets.PrivateStoreType_T.STORE_PRIVATE_MANUFACTURE]: [SysString_T.PrivateCreation, NWindowStyle.STORE_MANUFACTURE_BALLOON_COLOR], [GamePackets.PrivateStoreType_T.STORE_PRIVATE_PACKAGE_SELL]: [SysString_T.PrivateStoreSaleByBulk, NWindowStyle.STORE_PACKAGE_SELL_BALLOON_COLOR] }; // FDynamicActor::DrawChat 0x106185ef..0x1061889d: sysstring label, text colour.
const equipmentSlots: Record<number, number> = { // NWindow 0x100744e0, primary cells for 16 / 15 / 17.
    1: InventoryEquipmentSlot_T.Underwear, 8: InventoryEquipmentSlot_T.Neck, 64: InventoryEquipmentSlot_T.Head,
    128: InventoryEquipmentSlot_T.RightHand, 256: InventoryEquipmentSlot_T.LeftHand,
    512: InventoryEquipmentSlot_T.Gloves, 1024: InventoryEquipmentSlot_T.Chest, 2048: InventoryEquipmentSlot_T.Legs,
    4096: InventoryEquipmentSlot_T.Feet, 8192: InventoryEquipmentSlot_T.Back, 16384: InventoryEquipmentSlot_T.RightHand,
    32768: InventoryEquipmentSlot_T.Chest, 65536: InventoryEquipmentSlot_T.Hair, 131072: InventoryEquipmentSlot_T.Chest
};
const ACTION_REPEAT_DELAYS: Record<number, number> = { 2: 200, 5: 500 }; // Attack and pickup: C4 0x10109cbf
const tmpNameplateAnchor = new Vector3();
const tmpBalloonAnchor = new Vector3();
const tmpBalloonUp = new Vector3();
const tmpAlarmPosition = new Vector3();
const tmpAlarmDelta = new Vector3();
const tmpAlarmExtent = new Vector3();
const tmpGaugeAnchor = new Vector3();
const tmpGaugeDown = new Vector3();
const tmpGaugePosition = new Vector3();
const tmpDropPoint = new Vector3();
const tmpMapDirection = new Vector3();

export type Screen_T = "login" | "replay" | "servers" | "lobby" | "create" | "loading" | "world";
type SkillPointerDrag_T = { type: "skill" | "action", id: number, pointerId: number, icon: string, button: HTMLElement, isDragging: boolean };
export enum WindowGroup_T { Game = 0, BroadcastObserver = 1, OlympiadObserver = 2 }

type WindowGroupEntry_T = { element: HTMLElement, modalIndex: number };
export type ConsoleWindowAction_T = WindowAction_T | "chat" | "hud" | "friends" | "plugins" | "partyEffects" | "minimumFrameRate";

export function getEquipmentSlot(bodyPart: number, objectId: number, paperdoll: number[]): number {
    if (bodyPart & 0x6) {
        if (paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_REAR] === objectId) return InventoryEquipmentSlot_T.RightEar;
        if (paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_LEAR] === objectId) return InventoryEquipmentSlot_T.LeftEar;
    }
    if (bodyPart & 0x30) {
        if (paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_RFINGER] === objectId) return InventoryEquipmentSlot_T.RightFinger;
        if (paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_LFINGER] === objectId) return InventoryEquipmentSlot_T.LeftFinger;
    }

    return equipmentSlots[bodyPart] ?? -1;
}

function dropMissingGlyphs(table: any, missing: RegExp) { // UCanvas::DrawNormalText skips characters without a glyph
    for (const key of Object.keys(table)) {
        const value = table[key];

        if (typeof value === "string") table[key] = value.replace(missing, "");
        else if (value && typeof value === "object") dropMissingGlyphs(value, missing);
    }
}

export const enterChatWindowActions = new Map<string, ConsoleWindowAction_T>([
    ["KeyB", "community"], ["KeyC", "actions"], ["KeyI", "character"], ["KeyK", "skills"],
    ["KeyT", "status"], ["KeyU", "quest"], ["KeyV", "inventory"], ["KeyX", "systemMenu"]
]);
const moreEnterChatWindowActions = new Map<string, ConsoleWindowAction_T>([
    ...enterChatWindowActions, ["KeyF", "partyEffects"], ["KeyM", "map"], ["KeyN", "clan"], ["KeyP", "minimumFrameRate"], ["KeyR", "macro"], ["KeyY", "friends"]
]);
const windowActions = new Map<string, ConsoleWindowAction_T>([["Alt+KeyF", "partyEffects"], ["Alt+KeyP", "minimumFrameRate"], ["Alt+Shift+KeyP", "plugins"]]);

const { SHOUT, TELL, PARTY, CLAN, PETITION_PLAYER, PETITION_GM, TRADE, ALLIANCE, ANNOUNCEMENT, PARTYROOM_COMMANDER, CHANNEL_ALL, CRITICAL_ANNOUNCE } = GamePackets.Say2_T;
const npcChatTypes = new Set<GamePackets.Say2_T>([SHOUT, TELL, PARTY, CLAN, PETITION_PLAYER, PETITION_GM, TRADE, ALLIANCE]);

export class NConsoleWnd implements IEngineComponent<GameManager> {
    protected readonly npcPetitionColors: Record<number, number> = { [ANNOUNCEMENT]: NWindowStyle.CHAT_ANNOUNCEMENT_COLOR, [PARTYROOM_COMMANDER]: NWindowStyle.CHAT_COMMANDER_COLOR, [CHANNEL_ALL]: NWindowStyle.CHAT_CHANNEL_COLOR, [CRITICAL_ANNOUNCE]: NWindowStyle.CHAT_CHANNEL_COLOR };
    protected manGame: GameManager;
    protected manNetwork: NetworkManager;
    protected nwindow: NWindowManager = null;
    protected layer: NDomLayer;
    protected playerStatusWnd: PlayerStatusWndView_T = null;
    protected petStatusWnd: PetStatusWndView_T = null;
    protected partyWnd: PartyWndView_T = null;
    protected calcWnd: CalcWndView_T = null;
    protected questListInfoWnd: QuestListInfoWndView_T = null;
    protected tutorialViewerWnd: TutorialViewerWndView_T = null;
    protected tutorialBtn: EffectButtonView_T = null;
    protected questBtn: EffectButtonView_T = null;
    protected mailBtn: EffectButtonView_T = null;
    protected siegeInfoWnd: SiegeInfoWndView_T = null;
    protected manorInfoWnd: ManorInfoWndView_T = null;
    protected manorSeedSettingWnd: ManorSeedSettingWndView_T = null;
    protected manorCropSettingWnd: ManorCropSettingWndView_T = null;
    protected manorCropSellWnd: ManorCropSellWndView_T = null;
    protected xmasSealWnd: XMasSealWndView_T = null;
    protected summonedStatusWnd: PetStatusWndView_T = null;
    protected abnormalStatusWnd: AbnormalStatusWndView_T = null;
    protected targetStatusWnd: TargetStatusWndView_T = null;
    protected restartMenuWnd: RestartMenuWndView_T = null;
    protected readonly skillCoolTimes = new Map<number, NCCoolTimeIcon>();
    protected shortCutWnd: ShortCutWndView_T = null;
    protected chatWnd: ChatWndView_T = null;
    protected messengerWnd: MessengerWndView_T = null;
    protected chatFilterWnd: ChatFilterWndView_T = null;
    protected loginWnd: LoginWndView_T = null;
    protected creditWnd: NCCreditWnd = null;
    protected replayWnd: ReplayWndView_T = null;
    protected replayLogoWnd: ReplayLogoWndView_T = null;
    protected replayRequest = 0;
    protected loginServerWnd: LoginServerWndView_T = null;
    protected lobbyWnd: LobbyWndView_T = null;
    protected pawnCreateWnd: PawnCreateWndView_T = null;
    protected readonly characterLoadingStatus = document.createElement("div");
    protected loadingWnd: LoadingWndView_T = null;
    protected npcItemHtmlViewer: NPCHtmlViewerView_T = null;
    protected npcHtmlViewer: NPCHtmlViewerView_T = null;
    protected communityWnd: CommunityWndView_T = null;
    protected helpWnd: NPCHtmlViewerView_T = null;
    protected helpPath = "";
    protected inventoryWnd: InventoryWndView_T = null;
    protected petWnd: PetWndView_T = null;
    protected summonedWnd: SummonedWndView_T = null;
    protected pledgePowerWnd: PledgePowerWndView_T = null;
    protected tradeWnd: TradeWndView_T = null;
    protected shopWnd: ShopWndView_T = null;
    protected manorShopWnd: ManorShopWndView_T = null;
    protected recipeBookWnd: RecipeBookWndView_T = null;
    protected recipeManufactureWnd: RecipeManufactureWndView_T = null;
    protected recipeTreeWnd: RecipeTreeWndView_T = null;
    protected recipeShopWnd: RecipeShopWndView_T = null;
    protected recipeBuyListWnd: RecipeBuyListWndView_T = null;
    protected recipeBuyManufactureWnd: RecipeBuyManufactureWndView_T = null;
    protected hennaListWnd: HennaListWndView_T = null;
    protected hennaInfoWnd: HennaInfoWndView_T = null;
    protected ssqMainBoard: SSQMainBoardView_T = null;
    protected itemEnchantWnd: ItemEnchantWndView_T = null;
    protected matchWnd: MatchWndView_T = null;
    protected partyRoomMakingWnd: PartyRoomMakingWndView_T = null;
    protected partyRoomWnd: PartyRoomWndView_T = null;
    protected fishViewportWnd: FishViewportWndView_T = null;
    protected heroTowerWnd: HeroTowerWndView_T = null;
    protected commandInfoWnd: CommandInfoWndView_T = null;
    protected trainWnd: TrainWndView_T = null;
    protected readonly defaultWaterEffect: WaterEffect_T = WaterEffect_T.None;
    protected readonly repeatedItems: number[][] = [[734, 735], [1060, 1061], [1374, 1375], [1463, 1467], [1539, 1540], [1831, 1835], [2509, 2514], [3947, 3952], [4677, 4680], [5234, 5234], [5591, 5790], [6035, Infinity]]; // Potions and shots: C4 0x1006b700
    protected readonly toggleRepeatDelay: number = 1000;
    protected readonly helpTitleId: number = SysString_T.Help;
    protected readonly shopStockMessage: SystemMessage_T = SystemMessage_T.TransferQuantityExceeded;
    protected readonly asksSingleSale: boolean = false;
    protected readonly closesStoreOnCancel: boolean = true;
    protected options: AssetManager["userConfig"] & { audio: AudioConfig_T; game: GameOptions_T };
    protected privateShopWnd: PrivateShopWndView_T = null;
    protected privateBuyWnd: PrivateBuyWndView_T = null;
    protected vipShopWnd: VIPShopWndView_T = null;
    protected previewShopWnd: ShopWndView_T = null;
    protected storeWnd: StoreWndView_T = null;
    protected gmSkillWnd: GMMagicSkillWndView_T = null;
    protected gmInventoryWnd: GMInventoryWndView_T = null;
    protected gmStoreWnd: GMStoreWndView_T = null;
    protected gmQuestWnd: GMQuestWndView_T = null;
    protected gmDetailWnd: GMDetailStatusWndView_T = null;
    protected gmClanWnd: GMClanWndView_T = null;
    protected gmWnd: GMWndView_T = null;
    protected gmDetailClan: GMClanInfo_T = null;
    protected cacheCrests = new Map<number, HTMLCanvasElement>();
    protected cacheServerCrests = new Map<number, Map<number, HTMLCanvasElement>>([[0, this.cacheCrests]]);
    protected broadcastObserverWnd: NCBroadcastObserverWnd = null;
    protected eventMatchMessageWnd: EventMatchMessageWnd = null;
    protected broadcastGMWnd: NCBroadcastGMWnd = null;
    protected broadcastCommandWnd: NPCHtmlViewerView_T = null;
    protected observerWnd: ObserverWndView_T = null;
    protected olympiadControlWnd: OlympiadControlWndView_T = null;
    protected isOlympiadObserver = false;
    protected olympiadPlayerWnds: OlympiadPlayerWndView_T[] = [];
    protected olympiadAbnormalWnds: AbnormalStatusWndView_T[] = [];
    protected olympiadTargetWnd: OlympiadTargetWndView_T = null;
    protected windowGroup = WindowGroup_T.Game;
    protected savedLandmarkEnabled: boolean = null;
    protected readonly savedWindowGroups: WindowGroupEntry_T[][] = [[], [], []];
    protected deliverWnd: DeliverWndView_T = null;
    protected selectDeliverWnd: SelectDeliverWndView_T = null;
    protected inventory: GamePackets.InventoryItem_T[] = [];
    protected menuWnd: MenuWndView_T = null;
    protected mainWnd: MainWndView_T = null;
    protected skillWnd: SkillWndView_T = null;
    protected mapWnd: MapWndView_T = null;
    protected townMapWnd: TownMapWndView_T = null;
    protected macroWnd: MacroWndView_T = null;
    protected pluginsWnd: NCPluginsWnd = null;
    protected systemMenuWnd: SystemMenuWndView_T = null;
    protected gmPetitionWnd: GMPetitionWndView_T = null;
    protected gmSnoopManager: GMSnoopManagerView_T = null;
    protected gmSnoopWnds: GMSnoopWndView_T[] = [];
    protected petitionBeginWnd: PetitionBeginWndView_T = null;
    protected petitionWnd: PetitionWndView_T = null;
    protected petitionFeedBackWnd: PetitionFeedBackWndView_T = null;
    protected optionWnd: OptionWndView_T = null;
    protected zoneTitleWnd: ZoneTitleWndView_T = null;
    protected radarBoardWnd: NCRadarWnd = null;
    protected recordMark: RecordMarkView_T = null;
    protected messageWnd: MessageWndView_T = null;
    protected warningDialogBox: WarningDialogBoxView_T = null;
    protected godDialogBox: DialogBoxView_T = null;
    protected lobbyDialogBox: DialogBoxView_T = null;
    protected dialogBox: DialogBoxView_T = null;
    protected yesNoDialogBox: DialogBoxView_T = null;
    protected strings: GameStrings_T;
    protected characterNames: string[] = [];
    protected statusInfo: GamePackets.UserInfo_T = null;
    protected readonly pageTitle = document.title;
    protected areHudWindowsAdded = false;
    protected screen: Screen_T = null;
    protected inputCtrl = false;
    protected isJoypadForceAttack = false;
    protected inputShift = false;
    protected inputCorpseSelect = false;
    protected skillPointerDrag: SkillPointerDrag_T = null;
    protected readonly gauges = new Map<GamePackets.GaugeColor_T, { remaining: number, maximum: number, startedAt: number }>();
    protected readonly nameplates = new Map<BaseActor, Nameplate>();
    protected readonly balloons = new Map<BaseActor, ChatBalloon>();
    protected pickupLabel: GroundItemLabel = null;
    protected readonly pickupLabelColor: number = NWindowStyle.DEFAULT_COLOR;

    protected manRender: RenderManager;

    protected skin = new Skin();
    protected pluginErrors: string[] = [];
    protected pluginsInitialized = false;

    public constructor() {
        for (const type of ["keydown", "keyup"])
            window.addEventListener(type, (event: KeyboardEvent) => {
                if (!this.optionWnd || !this.optionWnd.captureKeyEvent(event)) return;

                event.preventDefault();
                event.stopImmediatePropagation();
            }, true);
        window.addEventListener("keydown", event => this.onWindowKeyDown(event), true);
        window.addEventListener("blur", () => { if (this.optionWnd) this.optionWnd.cancelKeyCapture(); });
    }

    protected getWindowActions(): ReadonlyMap<string, ConsoleWindowAction_T> { return windowActions; }
    protected getEnterChatWindowActions(): ReadonlyMap<string, ConsoleWindowAction_T> { return moreEnterChatWindowActions; }
    protected isConsoleChord(chord: string): boolean { return chord === "Alt+KeyW" || chord === "Alt+PageUp" || chord === "Alt+PageDown"; }

    protected getDefaultWindowAction(chord: string): ConsoleWindowAction_T | null { // NWindow C4 0x10076590.
        const windowAction = this.getWindowActions().get(chord);

        if (windowAction === "minimumFrameRate" && Object.values(this.options.game.windowKeyBindings).includes("Alt+Shift+KeyP")) return "plugins";
        if (windowAction) return windowAction;

        const action = this.getEnterChatWindowActions().get(chord);

        if (action && this.options.game.enterChatting && !this.manGame.getComponent("input").isFreeCameraEnabled()) return action;
        return chord === "Tab" || chord === "Shift+Tab" ? "inventory" : chord === "Alt+KeyJ" ? "chat" : chord === "Alt+KeyH" ? "hud" : chord === "Alt+KeyY" ? "friends" : null;
    }

    protected toggleHUD() { this.requestHUDVisible(this.layer.consoleRoot.hidden); }

    protected onWindowKeyDown(event: KeyboardEvent) {
        if (this.screen !== "world" || event.defaultPrevented || event.isComposing || event.metaKey) return;

        const chord = getWindowKeyChord(event), bindings = this.options.game.windowKeyBindings;

        if (this.isChatEnter(event)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            this.chatWnd.focusInput();
            return;
        }

        if (this.onObserverKeyDown(event, chord)) return;

        // A dialog can arrive while its parent is hidden.
        const modals = chord === "Alt+KeyH" && this.layer.consoleRoot.hidden ? this.layer.getModalWindows() : null;
        const modal = modals && modals[modals.length - 1];

        if ((modal || this.isConsoleChord(chord)) && !Object.values(bindings).includes(chord)) {
            if (modal ? !this.layer.consoleRoot.contains(modal) : !this.canHandleConsoleKey(event, chord !== "Alt+KeyW")) return;

            event.preventDefault();
            event.stopImmediatePropagation();
            if (event.repeat) return;
            if (modal) {
                this.onWindowAction("hud");
                if (!this.layer.consoleRoot.hidden) modal.focus();
            } else if (chord === "Alt+KeyW") this.closeWindows();
            else this.chatWnd.selectAdjacentTab(chord === "Alt+PageDown");
            return;
        }

        const action = WINDOW_ACTIONS.find(action => bindings[action.id] === chord)?.id ?? this.getDefaultWindowAction(chord);

        if (!action) return;
        if (!this.canHandleConsoleKey(event, action === "plugins")) {
            if (event.code === "Tab" && this.layer.getModalWindows().length) event.preventDefault(); // the browser would focus a button behind the question
            return;
        }
        if ((action === "gm" || action === "gmPetitions") && (this.windowGroup !== WindowGroup_T.Game || !this.statusInfo || !(this.statusInfo.gmLevel > 0 && this.statusInfo.gmLevel < 7))) return;

        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.repeat) return;

        this.onWindowAction(action);
    }

    protected onObserverKeyDown(event: KeyboardEvent, chord: string): boolean { // C4 0x10076288
        if (this.windowGroup !== WindowGroup_T.BroadcastObserver) return false;
        if (chord === "Alt+KeyJ" || chord === "Alt+Shift+KeyP" || WINDOW_ACTIONS.some(action => action.key !== chord && this.options.game.windowKeyBindings[action.id] === chord)) return false;
        if (event.ctrlKey || event.shiftKey || event.repeat || !this.canHandleConsoleKey(event, false) || this.chatWnd.isInputFocused()) return true;
        if (!event.altKey && this.manGame.getComponent("input").isFreeCameraEnabled()) return true;
        if (this.broadcastObserverWnd.onShortcut(event.code)) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }

        return true;
    }

    protected isChatEnter(event: KeyboardEvent) { // C4 0x10076144 reserves Enter for an edit field.
        const target = event.target as HTMLElement;

        return getWindowKeyChord(event) === "Enter" && !this.layer.getModalWindows().length && target instanceof Element && target.matches(".ndom-inventory-item, .ndom-window") && !this.isDialogBox(target);
    }

    protected isDialogBox(element: HTMLElement) { return element === this.dialogBox.element || element === this.yesNoDialogBox.element; }

    protected onWindowAction(action: ConsoleWindowAction_T) {
        switch (action) {
            case "character": this.toggleCharacterStatus(); break;
            case "status": this.toggleSkillTab("status"); break;
            case "skills": this.toggleSkills(); break;
            case "actions": this.toggleSkillTab("actions"); break;
            case "quest": this.toggleSkillTab("quest"); break;
            case "clan": this.toggleSkillTab("clan"); break;
            case "inventory": this.toggleInventory(); break;
            case "chat": this.chatWnd.setVisible(!this.chatWnd.isVisible()); break;
            case "hud": // NCConsole C4 0x1005b640 ignores the key in replay mode.
                if (!this.manNetwork.session.game?.isPlayingReplay()) this.toggleHUD();
                break;
            case "partyEffects": this.togglePartyEffects(); break;
            case "minimumFrameRate": this.toggleMinimumFrameRate(); break;
            case "map": this.toggleMap(); break;
            case "systemMenu": this.toggleSystemMenu(); break;
            case "community": this.communityWnd.toggle(); break;
            case "macro": this.macroWnd.toggle(); break;
            case "friends": this.toggleFriends(); break;
            case "plugins": this.pluginsWnd.setVisible(!this.pluginsWnd.isVisible()); break;
            case "gm": this.gmWnd.toggle(); break;
            case "gmPetitions": this.gmPetitionWnd.setVisible(true); this.gmPetitionWnd.focus(); break;
            default: throw new Error(`Unknown window action '${action}'.`);
        }
    }

    protected togglePartyEffects() {
        (this.partyWnd as NCPartyWnd).toggleEffectIcons();
        this.petStatusWnd.toggleEffectIcons();
        this.summonedStatusWnd.toggleEffectIcons();
    }

    protected toggleMinimumFrameRate() { // ApplyMinFrame C4 0x100c6d00.
        const enabled = !this.manRender.isMinimumFrameRateEnabled();
        const id = enabled ? SystemMessage_T.MinimumFrameRateActivated : SystemMessage_T.MinimumFrameRateDeactivated;

        this.manRender.setMinimumFrameRate(enabled);
        this.optionWnd.setLowerDetail(enabled);
        this.addSystemMessage(this.nwindow.getSystemMessage(id), this.strings.systemMessageColors[id]);
    }

    protected closePreviewShop() { if (this.previewShopWnd.isVisible()) this.previewShopWnd.setVisible(false); }
    protected closeSSQMainBoard() { if (this.ssqMainBoard.isVisible()) this.ssqMainBoard.setVisible(false); }

    protected closeWindows() { // NWindow C4 0x1005b790.
        if (this.inventoryWnd.isVisible()) this.inventoryWnd.setVisible(false);
        if (this.shopWnd.isVisible()) this.shopWnd.setVisible(false);
        this.closePreviewShop();

        for (const wnd of [this.vipShopWnd, this.storeWnd, this.tradeWnd, this.systemMenuWnd, this.helpWnd])
            if (wnd.isVisible()) wnd.setVisible(false);

        if (this.dialogBox.isOpen()) this.dialogBox.hide();
        if (this.yesNoDialogBox.isOpen()) this.yesNoDialogBox.hide();
        this.radarBoardWnd.setVisible(false);

        for (const wnd of [this.privateShopWnd, this.privateBuyWnd, this.mainWnd])
            if (wnd.isVisible()) wnd.setVisible(false);

        this.closeSSQMainBoard();

        for (const wnd of [this.petitionWnd, this.gmPetitionWnd, this.deliverWnd, this.selectDeliverWnd, this.siegeInfoWnd])
            if (wnd.isVisible()) wnd.setVisible(false);
    }

    protected canHandleConsoleKey(event: KeyboardEvent, allowChatInput: boolean) {
        const target = event.target as HTMLElement;

        if ((event.code === "Tab" || event.code === "Space") && this.chatFilterWnd?.element.contains(target)) return false;
        if ((target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable) &&
            !this.isEditSkipped(event) && (!allowChatInput || !this.chatWnd.isInputFocused())) return false;
        return !this.layer.getModalWindows().length && !this.optionWnd.element.contains(target);
    }

    protected isEditSkipped(event: KeyboardEvent) { return event.code === "Tab" && !this.layer.isLinkedEdit(event.target as HTMLElement); } // C4 0x100761cf
    protected isRepeatedItem(itemId: number) { return this.repeatedItems.some(([first, last]) => itemId >= first && itemId <= last); }

    protected onShortCutKeyDown(event: KeyboardEvent) { // C4 0x1007677c, 0x100767b6, 0x10108860
        if (event.defaultPrevented || event.isComposing || event.metaKey) return;

        const key = event.code || event.key;
        const functionKey = /^F([1-9]|1[0-2])$/.exec(key);
        const digit = /^(?:Digit)?([0-9])$/.exec(key);
        let slot = functionKey ? Number(functionKey[1]) - 1 : digit ? (Number(digit[1]) + 9) % 10 : -1;

        if (key === "Minus" || key === "-") slot = 10;
        if (key === "Equal" || key === "=") slot = 11;
        if (slot < 0 || slot >= GamePackets.SHORTCUT_SLOTS_PER_PAGE) return;
        if (!this.canHandleConsoleKey(event, !!functionKey || event.altKey)) return;

        const { forceAttackKey, fixedAttackKey, windowKeyBindings } = this.options.game;
        const altAttack = functionKey && (forceAttackKey === "alt" || fixedAttackKey === "alt");

        if (!functionKey && Object.values(windowKeyBindings).includes(getWindowKeyChord(event))) return;
        if (event.altKey && !altAttack) {
            if (event.ctrlKey || slot >= GamePackets.SHORTCUT_PAGE_COUNT || !functionKey && !this.manGame.getComponent("asset").playerController.isEnterChatting) return;
            if (!event.repeat) this.shortCutWnd.setPage(slot);
        } else if (functionKey) {
            if (!this.manGame.getComponent("input").isFollowingPlayer() && !event.altKey && !event.ctrlKey && slot < 2) return;
            this.shortCutWnd.onKeyDown(event);
            return;
        } else {
            if (!this.manGame.getComponent("asset").playerController.isEnterChatting || this.chatWnd.isInputFocused() || this.manGame.getComponent("input").isFreeCameraEnabled()) return;
            this.shortCutWnd.useSlot(this.shortCutWnd.getPage(), slot, event.ctrlKey, event.shiftKey, event.repeat);
        }

        event.preventDefault();
        event.stopImmediatePropagation();
    }

    public setParent(parent: GameManager): this { this.manGame = parent; return this; }
    public getParent(): GameManager { return this.manGame; }
    public isCreated() { return this.nwindow !== null; }

    public configureSkin(skin: Skin, pluginErrors: string[]) {
        this.skin = skin;
        this.pluginErrors = pluginErrors;
    }

    public async initializePlugins() {
        if (this.pluginsInitialized) return;

        this.pluginsInitialized = true;
        await loadBuiltInPlugins(text => this.reportPluginError(text));

        let plugins: InstalledPlugin_T[] = [];
        try {
            plugins = loadPlugins();
        } catch (error) {
            const text = error instanceof Error ? error.message : String(error);
            if (!this.pluginErrors.includes(text)) this.reportPluginError(text);
        }

        this.manNetwork.plugins.initialize(plugins);
        this.pluginsWnd.refresh();
    }

    public onEngineTick(_currentTime: number, deltaTime: number): void { if (this.nwindow) this.tick(deltaTime); }
    public onAfterEngineTick(_currentTime: number, _deltaTime: number): void {
        if (!this.nwindow) return;
        this.render();
    }

    public create() {
        const network = this.manGame.getComponent("network");
        const asset = this.manGame.getComponent("asset");
        const render = this.manGame.getComponent("render");

        this.manNetwork = network;
        this.options = { ...asset.userConfig, game: { ...asset.userConfig.game, waterReflection: render.hasWaterReflection() ? this.defaultWaterEffect : WaterEffect_T.None, extendedShadows: false, extendedGroundDetail: false, enhancedFog: false, invertMouseWheel: false, useJoystick: true, forceAttackKey: "ctrl", fixedAttackKey: "shift", corpseSelectKey: "shift", windowKeyBindings: getDefaultWindowKeyBindings(), titleStatus: true, titleStatusCp: false, titleStatusHp: true, titleStatusMp: true }, audio: { ...asset.userConfig.audio, backgroundAudio: "notices", enhancedAudio: false }, display: { ...asset.userConfig.display } };
        this.manRender = render;
        this.nwindow = new NWindowManager(asset, this.skin.textures);
        this.nwindow.canvas.onSkinImageError = text => this.reportPluginError(text);
        this.layer = new NDomLayer(this.nwindow);
        this.applyUIScale(Number(localStorage.getItem("option:UIScale") ?? 1));
        this.manRender.setPawnRelightDistance(Number(localStorage.getItem("option:PawnRelightDistance") ?? 0));
        this.strings = this.nwindow.strings;
        for (const type of ["keydown", "keyup", "mousedown", "mouseup", "mousemove", "pointerup"])
            window.addEventListener(type, (event: KeyboardEvent | MouseEvent) => {
                const { forceAttackKey, fixedAttackKey, corpseSelectKey } = this.options.game;

                this.inputCtrl = this.isJoypadForceAttack || event[`${forceAttackKey}Key`];
                this.inputShift = event[`${fixedAttackKey}Key`];
                this.inputCorpseSelect = event[`${corpseSelectKey}Key`] && (!this.inputCtrl || corpseSelectKey === forceAttackKey);
                if (type === "mousedown" && (event as MouseEvent).button === 0) network.resetMacros();
                if (type === "keydown" && !event.altKey && this.screen === "world" && this.chatWnd.isInputFocused()) {
                    const key = (event as KeyboardEvent).key;

                    if (!/^F\d+$/.test(key) && !["PageUp", "PageDown", "Insert", "PrintScreen"].includes(key)) network.resetMacros(); // NWindow 0x10076242..0x1007626c, before edit dispatch 0x1007f80d.
                }
            }, true);

        const replayInput = (event: KeyboardEvent) => {
            if (event.isComposing) return;

            let key: number;

            switch (event.code) {
                case "Escape": key = 27; break;
                case "Space": key = 32; break;
                case "NumpadAdd": key = 107; break;
                case "NumpadSubtract": key = 109; break;
                default: return;
            }
            if (key !== EInputKey_T.IK_Escape && this.screen !== "world" || !network.inputReplay(key, event.type === "keydown" ? EInputAction_T.IST_Press : EInputAction_T.IST_Release)) return;

            event.preventDefault();
            event.stopImmediatePropagation();
        };

        window.addEventListener("keydown", replayInput, true);
        window.addEventListener("keyup", replayInput, true);
        window.addEventListener("keydown", event => { if (this.screen === "world") this.onShortCutKeyDown(event); }, true);
        window.addEventListener("keydown", event => { // UL2Console 0x100760e7..0x10076126.
            if (event.isComposing || event.key !== "Escape" || this.screen !== "world" || !network.actors.inWorld) return;
            if ((event.target as HTMLElement).closest(".ndom-item-search")) return;
            if (asset.playerController.scriptProperties.get("bCameraWalking")) return;

            event.preventDefault();
            network.cancelTarget();
        }, true);
        window.addEventListener("keydown", event => {
            const target = event.target as HTMLElement;

            if (event.key !== "Enter" || !this.isLobbyVisible() || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || !this.lobbyDialogBox.element.hidden || !this.dialogBox.element.hidden || !this.yesNoDialogBox.element.hidden) return;
            if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) return;

            event.preventDefault();
            event.stopPropagation();
            this.lobbyWnd.gameStart();
        }, true);
        window.addEventListener("keydown", event => {
            const target = event.target as HTMLElement;

            if (event.key !== "Enter" || this.screen !== "world" || this.chatWnd.isInputFocused() || target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) return;

            event.preventDefault();
            this.chatWnd.focusInput();
        });
        window.addEventListener("keydown", event => {
            const target = event.target as HTMLElement;

            if (event.code === "Backquote" || this.manGame.getComponent("input").isFreeCameraEnabled()) return;
            if (asset.playerController.isEnterChatting || this.screen !== "world" || event.key.length !== 1 && !event.key.startsWith("Arrow") || event.ctrlKey || event.altKey || event.metaKey) return;
            if (this.chatWnd.isInputFocused() || target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) return;
            if (event.key === " " && target.closest('[role="checkbox"], [role="tab"], [role="button"], [role="combobox"]')) return;
            if ((event.key === "ArrowUp" || event.key === "ArrowDown") && target.closest('[role="combobox"]')) return;

            event.stopPropagation();
            this.chatWnd.focusInput();
        }, true);
        window.addEventListener("resize", () => this.placeScreens());
        window.addEventListener("dragover", event => this.onSkillDrop(event));
        window.addEventListener("drop", event => this.onSkillDrop(event));
        window.addEventListener("pointerdown", event => this.onSkillPointerDown(event), true);
        window.addEventListener("pointermove", event => this.onSkillPointerMove(event), true);
        window.addEventListener("pointerup", event => this.onSkillPointerUp(event), true);
        window.addEventListener("pointercancel", event => this.onSkillPointerCancel(event), true);
        window.addEventListener("blur", () => {
            this.inputCtrl = this.inputShift = this.inputCorpseSelect = false;
            this.endSkillPointerDrag();
        });
        window.addEventListener("focus", () => this.updateTitle());
        window.addEventListener("blur", () => this.updateTitle());
        document.addEventListener("visibilitychange", () => this.updateTitle());
        this.loadOptions();
    }

    protected readonly missingGlyphs: RegExp = /[^\x00-\xff\p{L}\p{M}\p{N}]/gu; // smallfont-e.gly holds 0x00..0xff, letters stay for translated tables
    protected getDrawnTables(strings: GameStrings_T): any[] { return [strings.systemMessages, strings.skillInfos, strings.skillNames, strings.quests, strings.classNames, strings.itemInfos, strings.itemNames, strings.actions]; }

    public async setStrings(strings: GameStrings_T) {
        for (const table of this.getDrawnTables(strings)) dropMissingGlyphs(table, this.missingGlyphs);
        this.strings = strings;
        this.nwindow.strings = strings;
        await this.nwindow.loadTrueFonts();
        if (this.mainWnd) void this.mainWnd.actionWnd.setActions(strings);
        if (this.mainWnd) void this.mainWnd.questWnd.setStrings(strings);
        if (this.mainWnd) this.mainWnd.clanWnd.setStrings(strings);
        if (this.gmClanWnd) this.gmClanWnd.setStrings(strings);
        if (this.petWnd) void this.petWnd.setActions(strings);
        if (this.summonedWnd) void this.summonedWnd.setActions(strings);
        this.nwindow.invalidate();
    }

    public getStrings() { return this.strings; }
    public addPartyMember(member: GamePackets.PartyMember_T, leaderId: number, lootType: GamePackets.PartyLootType_T) { this.partyWnd.addMember(member, leaderId, lootType); }
    public updatePartyMember(member: GamePackets.PartyMember_T) { this.partyWnd.updateMember(member); }
    public deletePartyMember(name: string) { this.partyWnd.deleteMember(name); }
    public deleteAllPartyMembers() { this.partyWnd.deleteAll(); }
    public showQuestInfo() { this.questListInfoWnd.show(); }
    public showCalculator(itemId: number) { if (itemId === 4393) this.calcWnd.show(); } // NWindow 0x10069840 only opens for the Calculator item
    public async showXMasSeal(itemId: number) { await this.xmasSealWnd.toggle(itemId); }
    public showSiegeInfo(info: GamePackets.SiegeInfo_T) { this.siegeInfoWnd.show(info, this.manNetwork.actors.userInfo.clanId); }
    public showManorSeedInfo(info: GamePackets.ManorSeedInfo_T, manors: GamePackets.ManorEntry_T[]) { this.manorInfoWnd.showSeedInfo(info, manors); }
    public showManorCropInfo(info: GamePackets.ManorCropInfo_T, manors: GamePackets.ManorEntry_T[]) { this.manorInfoWnd.showCropInfo(info, manors); }
    public showManorSeedSetting(settings: GamePackets.ManorSeedSettings_T) { this.manorSeedSettingWnd.show(settings); }
    public showManorCropSetting(settings: GamePackets.ManorCropSettings_T) { this.manorCropSettingWnd.show(settings); }
    public showManorDefaultInfo(info: GamePackets.ManorDefaultInfo_T) { this.manorInfoWnd.showDefaultInfo(info); }
    public showManorSellCropList(info: GamePackets.ManorSellCropList_T) { this.manorCropSellWnd.showSellCropList(info); }
    public showManorProcureCropDetail(detail: GamePackets.ManorProcureCropDetail_T) { this.manorCropSellWnd.showDetail(detail); }
    public addSiegeClans(isDefender: boolean, list: GamePackets.SiegeClanList_T) {
        if (this.manNetwork.getSiegeInfo()?.castleId !== list.castleId) return;
        const [, pageCount, pageIndex] = list.unknown; // Engine 0x104285d2 / 0x1042874c sends start/end on page boundaries.

        this.siegeInfoWnd.addClans(isDefender, list.clans, pageIndex, pageCount);
    }

    @minChronicle("C3")
    public refreshSiegeCrests(crestId: number, isAlly: boolean) { this.siegeInfoWnd.refreshCrests(crestId, isAlly); }

    public setPetInfo(info: GamePackets.PetStatus_T) {
        this.petWnd.setInfo(info);
        this.summonedWnd.setInfo(info);
        this.petStatusWnd.setInfo(info);
        this.summonedStatusWnd.setInfo(info);
    }

    public showPetStatus(statusType: GamePackets.PetStatusType_T) {
        if (this.screen !== "world" && this.screen !== "loading") return;

        this.prepareWorld();
        (statusType === GamePackets.PetStatusType_T.Summon ? this.summonedStatusWnd : this.petStatusWnd).showStatus();
    }

    public setPetStatusEffects(spelled: GamePackets.PartySpelled_T) {
        if (spelled.type === GamePackets.PartySpelledType_T.PLAYER) this.partyWnd.setEffects(spelled.objectId, spelled.effects);
        else if (spelled.type === GamePackets.PartySpelledType_T.PET) this.petStatusWnd.setEffects(spelled.effects);
        else if (spelled.type === GamePackets.PartySpelledType_T.SUMMON) this.summonedStatusWnd.setEffects(spelled.effects);
    }

    public setSummonRemainTime(maximum: number, remaining: number) { this.summonedStatusWnd.setRemainTime(maximum, remaining); }
    public setPetRenameAvailable(available: boolean) { this.petWnd.setRenameAvailable(available); }
    public showPet(statusType = GamePackets.PetStatusType_T.Pet) {
        const wnd = statusType === GamePackets.PetStatusType_T.Summon ? this.summonedWnd : this.petWnd;

        wnd.setVisible(true);
        this.playPetSound(true);
        wnd.element.focus();
    }
    public hidePet() {
        this.petWnd.setVisible(false);
        this.summonedWnd.setVisible(false);
        this.petStatusWnd.setVisible(false);
        this.summonedStatusWnd.setVisible(false);
        this.summonedStatusWnd.resetGauge();
        this.playPetSound(false);
    }

    @minChronicle("C1")
    protected playPetSound(isOpen: boolean) {
        if (isOpen) this.nwindow.playWindowSound();
        else this.nwindow.playWindowCloseSound();
    }

    public isCorpseSelect() { return this.inputCorpseSelect; }
    public setJoypadForceAttack(isForced: boolean) {
        if (this.isJoypadForceAttack !== isForced) this.inputCtrl = isForced;
        this.isJoypadForceAttack = isForced;
    }
    public useShortcutSlot(slot: number) { this.shortCutWnd.onUse(this.shortCutWnd.getPage(), slot, this.inputCtrl, this.inputShift); }
    public turnShortcutPage(step: number) { this.shortCutWnd.setPage((this.shortCutWnd.getPage() + step + GamePackets.SHORTCUT_PAGE_COUNT) % GamePackets.SHORTCUT_PAGE_COUNT); }
    public getInputModifiers() { return [this.inputCtrl, this.inputShift]; }
    public sendMacroText(text: string) { this.chatWnd.sendText(text, this.inputShift); }

    protected onSkillDrop(event: DragEvent) {
        const skillType = event.dataTransfer.types.includes("application/x-lineage-skill");
        const actionType = event.dataTransfer.types.includes("application/x-lineage-action");

        if (this.screen !== "world" || !skillType && !actionType) return;

        const slot = this.getShortCutSlot(event.clientX, event.clientY);

        if (slot < 0) return;

        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "copy";

        if (event.type === "drop") {
            if (skillType) this.manNetwork.registerSkillShortCut(Number(event.dataTransfer.getData("application/x-lineage-skill")), this.shortCutWnd.getPage(), slot);
            else this.manNetwork.registerActionShortCut(Number(event.dataTransfer.getData("application/x-lineage-action")), this.shortCutWnd.getPage(), slot);
        }
    }

    protected onSkillPointerDown(event: PointerEvent) {
        if (event.button !== 0 || this.screen !== "world" || !this.skillWnd) return;

        const target = event.target as Element;
        const button = target && target.closest ? target.closest("[data-skill-id], [data-action-id]") as HTMLElement : null;

        if (!button || !this.mainWnd.element.contains(button) && !this.petWnd.element.contains(button) && !this.summonedWnd.element.contains(button) || button.getAttribute("aria-disabled") === "true") return;

        const skillId = button.dataset.skillId, actionId = button.dataset.actionId;
        this.skillPointerDrag = { type: skillId ? "skill" : "action", id: Number(skillId || actionId), pointerId: event.pointerId, icon: button.dataset.icon, button, isDragging: false };
    }

    protected onSkillPointerMove(event: PointerEvent) {
        const drag = this.skillPointerDrag;

        if (!drag || drag.pointerId !== event.pointerId) return;
        if (!(event.buttons & 1) || !drag.button.getClientRects().length) {
            this.endSkillPointerDrag();
            return;
        }
        if (!drag.isDragging) {
            drag.isDragging = true;
            this.nwindow.setCursor(`url(${this.layer.getWrapUrl(drag.icon)}) 16 16, default`);
            document.documentElement.classList.add("ndom-item-drag");
        }

        this.macroWnd.highlightCommand(event.clientX, event.clientY);

        event.preventDefault();
    }

    protected onSkillPointerUp(event: PointerEvent) {
        const drag = this.skillPointerDrag;

        if (!drag || drag.pointerId !== event.pointerId || event.button !== 0) return;

        this.endSkillPointerDrag();
        if (!drag.button.getClientRects().length) return;
        if (drag.type === "skill" ? this.macroWnd.dropCommand(this.skillWnd.getMacroCommand(drag.id), event.clientX, event.clientY) : this.macroWnd.dropAction(drag.id, event.clientX, event.clientY)) {
            event.preventDefault();
            return;
        }
        if (event.target instanceof Element && event.target.closest(".ndom-layer") && !this.shortCutWnd.element.contains(event.target)) return;

        event.preventDefault();
        this.registerSkillDrop(drag.type, drag.id, event.clientX, event.clientY);
    }

    protected onSkillPointerCancel(event: PointerEvent) {
        if (this.skillPointerDrag?.pointerId === event.pointerId) this.endSkillPointerDrag();
    }

    protected endSkillPointerDrag() {
        if (!this.skillPointerDrag) return;

        if (this.skillPointerDrag.type === "skill") this.skillWnd.clearSelection();
        else if (this.mainWnd.element.contains(this.skillPointerDrag.button)) this.mainWnd.actionWnd.clearSelection();
        this.skillPointerDrag = null;
        this.nwindow.setCursor("");
        document.documentElement.classList.remove("ndom-item-drag");
    }

    protected getShortCutSlot(clientX: number, clientY: number) {
        const target = document.elementFromPoint(clientX, clientY), rect = this.shortCutWnd.element.getBoundingClientRect();

        if (!target || !this.shortCutWnd.element.contains(target)) return -1;

        return this.shortCutWnd.getSlotAt(this.layer.toUI(clientX - rect.left), this.layer.toUI(clientY - rect.top));
    }

    protected registerSkillDrop(type: "skill" | "action" | "item" | "petItem" | "macro" | "recipe", id: number, clientX: number, clientY: number) {
        if (this.screen !== "world") return false;

        const slot = this.getShortCutSlot(clientX, clientY);

        if (slot < 0) return false;

        if (type === "skill") this.manNetwork.registerSkillShortCut(id, this.shortCutWnd.getPage(), slot);
        else if (type === "action") this.manNetwork.registerActionShortCut(id, this.shortCutWnd.getPage(), slot);
        else if (type === "recipe") this.manNetwork.registerRecipeShortCut(id, this.shortCutWnd.getPage(), slot);
        else if (type === "macro") this.manNetwork.registerMacroShortCut(id, this.shortCutWnd.getPage(), slot);
        else if (type === "petItem") this.manNetwork.registerPetItemShortCut(id, this.shortCutWnd.getPage(), slot);
        else this.manNetwork.registerItemShortCut(id, this.shortCutWnd.getPage(), slot); // 0x1007a1e0(1, page * 12 + slot, objectId, 1)

        return true;
    }

    public async createScreens() {
        if (this.loginWnd) return;

        await this.nwindow.ready;

        await this.layer.loadTextures([...new Set(this.skin.getTextures(this.strings))]);

        const network = this.manNetwork, render = this.manRender;

        this.playerStatusWnd = this.skin.createPlayerStatusWnd(this.layer);
        this.petStatusWnd = this.skin.createPetStatusWnd(this.layer, GamePackets.PetStatusType_T.Pet);
        this.partyWnd = this.skin.createPartyWnd(this.layer);
        this.calcWnd = this.skin.createCalcWnd(this.layer);
        this.questListInfoWnd = this.skin.createQuestListInfoWnd(this.layer);
        this.questListInfoWnd.onLocation = quest => {
            const location = { id: quest.id, name: this.strings.npcNames[quest.startNpcId], x: quest.entityX, y: quest.entityY, z: quest.entityZ, isHuntingTarget: quest.isHuntingTarget };

            this.mapWnd.setQuestLocation(location);
            this.manNetwork.community.questArrowDestination = location;
            this.manNetwork.community.isQuestArrowOn = true;
            this.manNetwork.community.mapMarkers.length = 0;
            this.mapWnd.setTargetLocations(this.manNetwork.community.mapMarkers);
        };
        this.xmasSealWnd = this.skin.createXMasSealWnd(this.layer);
        this.siegeInfoWnd = this.skin.createSiegeInfoWnd(this.layer);
        this.manorInfoWnd = this.skin.createManorInfoWnd(this.layer);
        this.manorInfoWnd.onBypass = command => network.bypass(command);
        this.manorSeedSettingWnd = this.skin.createManorSeedSettingWnd(this.layer);
        this.manorCropSettingWnd = this.skin.createManorCropSettingWnd(this.layer);
        for (const wnd of [this.manorSeedSettingWnd, this.manorCropSettingWnd]) {
            wnd.setAlertHandler(text => this.dialogBox.show(text, DialogType_T.OK, null, true, 0, undefined, true));
            wnd.onConfirm = (text, onOk) => this.dialogBox.show(text, DialogType_T.OK_CANCEL, isOk => { if (isOk) onOk(); }, true);
        }
        this.manorSeedSettingWnd.onSubmit = (manorId, items) => network.setManorSeeds(manorId, items);
        this.manorCropSettingWnd.onSubmit = (manorId, items) => network.setManorCrops(manorId, items);
        this.manorCropSellWnd = this.skin.createManorCropSellWnd(this.layer);
        this.manorCropSellWnd.onBypass = command => network.bypass(command);
        this.manorCropSellWnd.onProcure = items => network.procureCrops(items);
        this.siegeInfoWnd.setCrestGetter((clanId, isAlly) => {
            const info = network.community.pledgeInfos.get(clanId);

            return info ? isAlly ? info.allyCrest : info.crest : null;
        });
        this.siegeInfoWnd.onSetTime = (castleId, time, label) => this.siegeConfirm(SystemMessage_T.ConfirmSetSiegeTime, label, () => network.requestSetCastleSiegeTime(castleId, time));
        this.siegeInfoWnd.onRequestList = (castleId, isDefender) => isDefender ? network.requestSiegeDefenderList(castleId) : network.requestSiegeAttackerList(castleId);
        this.siegeInfoWnd.onParticipate = (castleId, isDefender) => this.siegeConfirm(
            isDefender ? SystemMessage_T.ConfirmSiegeDefenderRegistration : SystemMessage_T.ConfirmSiegeAttackerRegistration,
            this.strings.residences[castleId],
            () => network.requestJoinSiege(castleId, !isDefender, true)
        ); // 0x1010ac40
        this.siegeInfoWnd.onCancelApplication = (castleId, isDefender) => this.siegeConfirm(SystemMessage_T.ConfirmCancelSiegeRegistration, this.strings.residences[castleId], () => network.requestJoinSiege(castleId, !isDefender, false)); // 0x1010ad20
        this.siegeInfoWnd.onApprove = (castleId, clan) => this.siegeConfirm(SystemMessage_T.ConfirmApproveSiegeDefender, clan.name, () => network.confirmSiegeWaitingList(castleId, clan.clanId, true)); // 0x1010ae00
        this.siegeInfoWnd.onRefuse = (castleId, clan) => this.siegeConfirm(SystemMessage_T.ConfirmRejectSiegeDefender, clan.name, () => network.confirmSiegeWaitingList(castleId, clan.clanId, false)); // 0x1010af20
        this.summonedStatusWnd = this.skin.createPetStatusWnd(this.layer, GamePackets.PetStatusType_T.Summon);
        this.abnormalStatusWnd = this.skin.createAbnormalStatusWnd(this.layer);
        this.targetStatusWnd = this.skin.createTargetStatusWnd(this.layer);
        this.restartMenuWnd = this.skin.createRestartMenuWnd(this.layer);
        this.shortCutWnd = this.skin.createShortCutWnd(this.layer, this.skillCoolTimes);
        this.chatFilterWnd = this.skin.createChatFilterWnd(this.layer);
        this.chatWnd = this.skin.createChatWnd(this.layer, this.chatFilterWnd.element);
        this.messengerWnd = this.skin.createMessengerWnd(this.layer, true);
        this.messengerWnd.onSend = (peer, message) => network.sendFriendMessage(peer, message);
        this.chatWnd.onFriends = () => this.toggleFriends();
        this.broadcastObserverWnd = new NCBroadcastObserverWnd(this.layer);
        this.broadcastObserverWnd.onSelect = (team, index) => network.eventMatch.selectFighter(team, index);
        this.eventMatchMessageWnd = new EventMatchMessageWnd(this.layer);
        this.createBroadcastGMWnd(network);
        this.observerWnd = this.skin.createObserverWnd(this.layer);
        this.observerWnd.onReturn = () => network.observerReturn();
        this.chatWnd.onOptions = index => {
            const isOpen = !this.chatFilterWnd.isVisible();

            if (isOpen) this.showChatFilter(index);
            else this.chatFilterWnd.setVisible(false);
            this.playChatFilterSound(isOpen);
        };
        this.chatWnd.onTabChanged = index => { if (this.chatFilterWnd.isVisible()) this.showChatFilter(index); };
        this.chatWnd.onHideOptions = () => this.chatFilterWnd.setVisible(false);
        this.chatFilterWnd.onApply = (index, filter) => this.chatWnd.setFilter(index, filter);
        this.olympiadPlayerWnds = [this.skin.createOlympiadPlayerWnd(this.layer, GamePackets.OlympiadSide_T.PlayerOne), this.skin.createOlympiadPlayerWnd(this.layer, GamePackets.OlympiadSide_T.PlayerTwo)];
        this.olympiadAbnormalWnds = [this.skin.createAbnormalStatusWnd(this.layer), this.skin.createAbnormalStatusWnd(this.layer)];
        this.olympiadTargetWnd = this.skin.createOlympiadTargetWnd(this.layer);
        this.setOlympiadStyles();
        for (let i = 0; i < 2; i++) {
            const player = this.olympiadPlayerWnds[i], abnormal = this.olympiadAbnormalWnds[i].element;

            this.layer.place(abnormal, i === 0 ? 0 : this.getOlympiadEffectsX(this.nwindow.canvas.width), 47);
            player.onExpand = delta => this.layer.place(abnormal, parseFloat(abnormal.style.left), parseFloat(abnormal.style.top) + delta);
        }
        this.targetStatusWnd.onClose = () => { // NCTargetStatusWnd C4 0x1010d6f0
            network.cancelTarget(true);
            this.nwindow.playWindowCloseSound();
        };
        this.restartMenuWnd.onRestart = type => network.requestRestartPoint(type);
        this.shortCutWnd.onUse = (page, slot) => network.useShortCut(page, slot, this.inputCtrl, this.inputShift);
        this.shortCutWnd.onMove = (page, slot, targetPage, targetSlot) => network.moveShortCut(page, slot, targetPage, targetSlot);
        this.shortCutWnd.onDelete = (page, slot) => network.deleteShortCut(page, slot);
        this.shortCutWnd.onDrop = (page, slot, x, y) => this.macroWnd.dropCommand(`/${this.getStrings().commands[27]} ${page + 1} ${slot + 1}`, x * this.nwindow.canvas.cssScale, y * this.nwindow.canvas.cssScale);
        this.shortCutWnd.onDragMove = (x, y) => this.macroWnd.highlightCommand(x * this.nwindow.canvas.cssScale, y * this.nwindow.canvas.cssScale);
        this.shortCutWnd.onDrag = entry => {
            this.nwindow.setCursor(entry ? `url(${this.layer.getWrapUrl(entry.icon)}) 16 16, default` : "");
            document.documentElement.classList.toggle("ndom-item-drag", !!entry);
        };
        this.shortCutWnd.onAutoSoulShot = (page, slot) => network.toggleShortCut(page, slot);

        const joypad = this.manGame.getComponent("input").joypad;

        joypad.onActive = isActive => this.shortCutWnd.setJoypadOn(isActive);
        joypad.onExtend = (index, isPressed) => this.shortCutWnd.setJoypadSide(index, isPressed);
        this.shortCutWnd.setJoypadOn(joypad.getActive());

        this.playerStatusWnd.onClick = () => network.requestAction(render.player, this.inputShift);
        this.chatWnd.onSend = (text, type, target) => network.say(text, type, target);
        this.chatWnd.onBuildCommand = command => network.sendBypassBuildCmd(command);
        this.chatWnd.onCommand = (command, isShift) => network.execCommand(command, isShift, this.inputCtrl, this.inputShift);
        this.chatWnd.onExpandText = text => network.expandChatText(text);
        this.chatWnd.isEnterChatting = () => this.options.game.enterChatting;
        this.chatWnd.setSystemMsgWnd(this.options.game.systemMsgWnd);
        this.chatWnd.setOldChatting(this.options.game.oldChatting);
        this.chatWnd.setSystemMessageFilters(this.options.game.systemMsgWndDamage, this.options.game.systemMsgWndExpendableItem);

        await network.getParent().getComponent("ui").createStatsWindow(this.layer);

        const consoleWindows = new Set(this.layer.root.children);

        this.loginWnd = this.skin.createLoginWnd(this.layer);
        this.loginWnd.onExit = () => { if (loginExitUrl) location.assign(loginExitUrl); };
        this.loginWnd.onLogin = (account, password) => void network.connectLogin(account, password);
        this.loginWnd.auth.onError = text => this.showMessage(text);
        this.loginWnd.loginFunction.onOption = index => { // NCLoginFunctionWnd C4 0x1009d394
            if (index === 0) this.showMessage(this.nwindow.getSystemMessage(SystemMessage_T.NewAccountInformation));
            else if (index === 1) this.showMessage(this.nwindow.getSystemMessage(SystemMessage_T.LostAccountInformation));
            else if (index === 2) this.optionWnd.toggle();
            else if (index === 3) void this.showCredits();
            else if (index === 4) void this.showReplayList();
        };

        this.createCreditWnd();

        this.replayLogoWnd = this.skin.createReplayLogoWnd(this.layer);
        this.replayWnd = this.skin.createReplayWnd(this.layer);
        this.replayWnd.onCancel = () => { this.replayRequest++; this.showLogin(); };
        this.replayWnd.onPlay = (name, lockCamera, showChat) => void this.playReplayFile(name, lockCamera, showChat);
        this.replayWnd.onDelete = name => void this.removeReplayFile(name);
        this.replayWnd.onDownload = name => void this.downloadReplayFile(name);
        this.replayWnd.onImport = files => void this.importReplayFiles(files);

        this.loginServerWnd = this.skin.createLoginServerWnd(this.layer);
        this.loginServerWnd.onSelect = serverId => void network.connectGame(serverId);
        this.loginServerWnd.onCancel = () => network.cancelLogin();
        const serverInfo = this.loginServerWnd.serverInfo;

        if (serverInfo) {
            serverInfo.viewer.onLink = path => void this.showServerHelp(path.split("\\").pop());
            serverInfo.viewer.onFile = path => void this.showServerHelp(path.split("\\").pop());
            void this.showServerHelp("server_help.htm");
        }

        this.lobbyWnd = this.skin.createLobbyWnd(this.layer);
        this.lobbyDialogBox = this.skin.createDialogBox(this.layer, 52);
        this.lobbyWnd.element.appendChild(this.lobbyDialogBox.element);
        this.lobbyDialogBox.element.style.pointerEvents = "auto";
        this.lobbyWnd.onSelect = index => network.previewCharacter(index);
        this.lobbyWnd.onStart = index => network.selectCharacter(index);
        this.lobbyWnd.onCreate = () => network.requestNewCharacter();
        this.lobbyWnd.onDelete = index => this.confirm(this.formatSystemMessage(SystemMessage_T.ConfirmDeleteCharacter, this.characterNames[index]), () => network.deleteCharacter(index), SystemMessage_T.ConfirmDeleteCharacter);
        this.lobbyWnd.onRestore = index => this.confirm(this.nwindow.getSystemMessage(SystemMessage_T.ConfirmCancelCharacterDeletion), () => network.restoreCharacter(index), SystemMessage_T.ConfirmCancelCharacterDeletion);
        this.lobbyWnd.onRelogin = () => network.relogin();
        this.lobbyWnd.onSystemMessage = id => this.showMessage(this.nwindow.getSystemMessage(id));

        this.pawnCreateWnd = this.skin.createPawnCreateWnd(this.layer);
        this.pawnCreateWnd.onCreate = (name, selection) => this.createCharacter(name, selection);
        this.pawnCreateWnd.onBack = () => network.cancelCreate();
        this.pawnCreateWnd.onSystemMessage = id => this.showMessage(this.nwindow.getSystemMessage(id));
        this.pawnCreateWnd.onChange = selection => network.previewCreate(selection);
        this.pawnCreateWnd.onRotate = direction => network.rotateCreatePreview(direction);
        this.pawnCreateWnd.onZoom = isIn => network.zoomCreatePreview(isIn);

        const status = this.characterLoadingStatus;

        status.className = "character-loading-status ndom-opaque";
        status.setAttribute("role", "status");
        status.hidden = true;
        status.style.width = "140px";
        status.style.height = "49px";
        this.layer.setTile(status, 140, 49, 0, 0, 140, 49, TEX_START_BACK);
        this.layer.text(status, "Loading models…", NWindowStyle.LABEL_COLOR);
        this.layer.root.appendChild(status);

        this.loadingWnd = this.skin.createLoadingWnd(this.layer);
        for (const wnd of [this.loginWnd, this.loginServerWnd, this.lobbyWnd, this.pawnCreateWnd, this.loadingWnd]) this.layer.setBackground(wnd.element);

        this.messageWnd = this.skin.createMessageWnd(this.layer);
        this.warningDialogBox = this.skin.createWarningDialogBox(this.layer);
        this.godDialogBox = this.skin.createDialogBox(this.layer);
        const godWindows = new Set(Array.from(this.layer.root.children).filter(wnd => !consoleWindows.has(wnd)));

        this.dialogBox = this.skin.createDialogBox(this.layer);
        this.yesNoDialogBox = this.skin.createDialogBox(this.layer);

        this.npcHtmlViewer = this.skin.createNPCHtmlViewer(this.layer);
        this.npcHtmlViewer.onBypass = command => network.bypass(command);
        this.npcHtmlViewer.onLink = path => network.link(path);
        this.npcHtmlViewer.onFile = path => { void this.loadHtmlFile(this.npcHtmlViewer, path); };
        this.npcHtmlViewer.onConfirm = (text, onOk) => this.confirmLink(text, onOk);
        this.tutorialViewerWnd = this.skin.createTutorialViewerWnd(this.layer);
        this.tutorialViewerWnd.onLink = link => network.tutorialLink(link);
        this.tutorialViewerWnd.onPassCmd = command => network.tutorialPassCmd(command);
        this.tutorialViewerWnd.onFile = path => { void this.loadHtmlFile(this.tutorialViewerWnd, path); };
        this.tutorialBtn = this.skin.createTutorialBtn(this.layer);
        this.tutorialBtn.onPress = id => network.tutorialQuestionMark(id);
        this.questBtn = this.skin.createQuestBtn(this.layer);
        this.questBtn.onPress = id => this.openQuest(id);
        this.mailBtn = this.skin.createMailBtn(this.layer);
        this.mailBtn.onPress = () => this.communityWnd.openMail();
        this.npcItemHtmlViewer = this.skin.createNPCHtmlViewer(this.layer);
        this.npcItemHtmlViewer.onBypass = command => network.bypass(command);
        this.npcItemHtmlViewer.onLink = path => network.link(path);
        this.npcItemHtmlViewer.onFile = path => { void this.loadHtmlFile(this.npcItemHtmlViewer, path); };
        this.npcItemHtmlViewer.onConfirm = (text, onOk) => this.confirmLink(text, onOk);
        this.communityWnd = this.skin.createCommunityWnd(this.layer);
        this.communityWnd.onRequest = () => network.showBoard();
        this.communityWnd.onAction = target => this.communityWnd.viewer.dispatchCommand(target);
        this.communityWnd.viewer.onBypass = command => network.bypass(command);
        this.communityWnd.viewer.onWrite = (kind, arg1, arg2, arg3, arg4, arg5) => network.writeBoard(kind, arg1, arg2, arg3, arg4, arg5);
        this.communityWnd.viewer.onVariableError = id => this.clanError(id);
        this.communityWnd.viewer.isInvalidVariableName = value => !this.nwindow.canvas.hasGlyphs(value);
        this.communityWnd.viewer.onLink = path => network.link(path);
        this.communityWnd.viewer.onConfirm = (text, onOk) => this.confirmLink(text, onOk);
        this.communityWnd.viewer.onFile = async path => {
            const html = await this.manNetwork.getParent().getComponent("asset").getL2Text(path.replace(/^\.\.[\\/]L2text[\\/]/i, ""));

            if (this.screen === "world" && this.communityWnd.isVisible()) await this.communityWnd.viewer.setHtml(html);
        };
        this.helpWnd = this.skin.createNPCHtmlViewer(this.layer, 311, this.helpTitleId, TEX_HELP_BACK);
        this.helpWnd.onLink = path => network.link(path);
        this.helpWnd.onFile = path => { void this.loadHtmlFile(this.helpWnd, path); };
        this.inventoryWnd = this.skin.createInventoryWnd(this.layer);
        this.petWnd = this.skin.createPetWnd(this.layer, this.inventoryWnd);
        this.summonedWnd = this.skin.createSummonedWnd(this.layer, this.inventoryWnd);
        this.summonedWnd.onAction = id => network.useAction(id, this.inputCtrl, this.inputShift);
        this.petWnd.onUseItem = objectId => network.usePetItem(objectId);
        this.petWnd.onAction = id => network.useAction(id, this.inputCtrl, this.inputShift);
        this.petWnd.onGetItem = item => this.transferPetItem(item, false);
        this.petWnd.onRename = () => this.renamePet();
        this.petWnd.onHideBag = owner => {
            for (const dialog of [this.dialogBox, this.yesNoDialogBox])
                if (dialog.owner === owner || dialog.owner === this.petWnd.element && !this.petWnd.isVisible()) dialog.hide();
        };
        this.petWnd.onDropItem = (objectId, clientX, clientY, item) => {
            if (this.registerSkillDrop("petItem", objectId, clientX, clientY)) return true;
            const target = document.elementFromPoint(clientX, clientY);
            if (target && target.closest(".ndom-window")) return false;
            if (this.screen !== "world" || !network.getParent().getComponent("input").traceScreenPoint(clientX, clientY, tmpDropPoint)) return false;

            this.dropInventoryItem(item, tmpDropPoint, true);
            return true;
        };
        this.inventoryWnd.onUse = (item, isRight) => this.useInventoryItem(item, isRight);
        this.inventoryWnd.onDestroy = item => this.destroyInventoryItem(item);
        this.inventoryWnd.onCrystallize = item => this.crystallizeInventoryItem(item);
        this.inventoryWnd.onHideBag = owner => {
            for (const dialog of [this.dialogBox, this.yesNoDialogBox])
                if (dialog.owner === owner) dialog.hide();
        };
        this.inventoryWnd.onUnequip = item => this.unequipInventoryItem(item);
        this.inventoryWnd.onEquip = objectId => network.useItem(objectId);
        this.inventoryWnd.onChoose = objectId => network.chooseInventoryItem(objectId);
        this.inventoryWnd.onDropItem = (objectId, clientX, clientY, item) => {
            const target = document.elementFromPoint(clientX, clientY);

            if (target && item.slot < 0 && this.petWnd.element.contains(target)) {
                this.transferPetItem(item, true);
                return false;
            }
            if (this.registerSkillDrop("item", objectId, clientX, clientY)) return true;
            if (target && target.closest(".ndom-window")) return false;
            if (this.screen !== "world" || this.isPlayerAt(clientX, clientY) || !network.getParent().getComponent("input").traceScreenPoint(clientX, clientY, tmpDropPoint)) return false;

            this.dropInventoryItem(item, tmpDropPoint);
            return true;
        };
        this.recipeBookWnd = this.skin.createRecipeBookWnd(this.layer);
        this.recipeBookWnd.onOpen = id => network.requestRecipeItemMakeInfo(id);
        this.recipeBookWnd.onDelete = recipe => {
            this.dialogBox.show(
                this.formatSystemMessage(SystemMessage_T.ConfirmDestroyItem, this.strings.itemNames[recipe.itemId]),
                DialogType_T.OK_CANCEL,
                accepted => { if (accepted) network.destroyRecipe(recipe.id); },
                true,
                0,
                SystemMessage_T.ConfirmDestroyItem
            );
            this.dialogBox.owner = this.recipeBookWnd.getGrid();
        };
        this.recipeBookWnd.onDrop = (id, x, y) => {
            this.registerSkillDrop("recipe", id, x, y);
        };
        this.recipeBookWnd.onHide = () => { if (this.dialogBox.owner === this.recipeBookWnd.getGrid()) this.dialogBox.hide(); };
        this.recipeBookWnd.onHideTooltip = () => this.inventoryWnd.hideTooltip();
        this.recipeBookWnd.onTooltip = (recipe, button, isDetailed) => this.inventoryWnd.showTooltip(
            { objectId: recipe.id, itemId: recipe.itemId, name: this.strings.itemNames[recipe.itemId], icon: this.strings.itemIcons[recipe.productId], count: 0, enchant: 0, customType1: 0, customType2: 0, itemClass: -1, bodyPart: 0, info: this.strings.itemInfos[recipe.itemId], slot: -1, isQuest: false, isMoney: false },
            button,
            isDetailed,
            ItemTooltipContext_T.HideCount // C4 0x100307b1
        );
        this.recipeManufactureWnd = this.skin.createRecipeManufactureWnd(this.layer);
        this.recipeManufactureWnd.onCreate = id => network.makeRecipeItem(id);
        this.recipeManufactureWnd.onBack = isDwarven => network.openRecipeBook(isDwarven);
        this.recipeTreeWnd = this.skin.createRecipeTreeWnd(this.layer);
        this.recipeManufactureWnd.onTree = recipe => {
            if (this.recipeTreeWnd.isVisible()) this.recipeTreeWnd.setVisible(false);
            else void this.recipeTreeWnd.show(recipe, this.inventory);
        };
        this.recipeManufactureWnd.onHideTooltip = () => this.inventoryWnd.hideTooltip();
        this.recipeManufactureWnd.onTooltip = (material, button) => this.inventoryWnd.showTooltip(
            { objectId: material.itemId, itemId: material.itemId, name: this.strings.itemNames[material.itemId], icon: this.strings.itemIcons[material.itemId], count: material.count, maxCount: material.required, enchant: 0, customType1: 0, customType2: 0, itemClass: -1, bodyPart: 0, info: this.strings.itemInfos[material.itemId], slot: -1, isQuest: false, isMoney: false },
            button,
            true,
            ItemTooltipContext_T.Materials
        );
        this.recipeShopWnd = this.skin.createRecipeShopWnd(this.layer);
        this.recipeShopWnd.onStart = entries => network.setRecipeShopList(entries);
        this.recipeShopWnd.onQuit = () => network.quitRecipeShopManage();
        this.recipeShopWnd.onCancel = () => network.cancelRecipeShopManage();
        this.recipeShopWnd.onMessage = () => {
            this.dialogBox.showText(this.nwindow.getSystemMessage(SystemMessage_T.EnterStoreMessage), message => {
                if (message) network.setRecipeShopMessage(message);
                return true;
            }, network.getOwnRecipeShopMessage(), 294, SystemMessage_T.EnterStoreMessage);
        };
        this.recipeShopWnd.onPrice = row => {
            this.dialogBox.showQuantity(this.formatSystemMessage(SystemMessage_T.EnterManufacturingPrice, this.strings.itemNames[row.recipe.itemId]), 0, this.strings.itemInfos[row.recipe.itemId].consumeType, (price, value) => {
                if (value) this.recipeShopWnd.transfer(row, price);
            }, id => this.dialogBox.show(this.nwindow.getSystemMessage(id), DialogType_T.OK, null, true, 0, id), true, SystemMessage_T.EnterManufacturingPrice);
            this.dialogBox.owner = this.recipeShopWnd.getGrid(0);
        };
        this.recipeShopWnd.onHide = () => { if (this.dialogBox.owner === this.recipeShopWnd.getGrid(0)) this.dialogBox.hide(); };
        this.recipeShopWnd.onHideTooltip = () => this.inventoryWnd.hideTooltip();
        this.recipeShopWnd.onTooltip = (row, button, context, isDetailed) => {
            const recipe = row.recipe;

            this.inventoryWnd.showTooltip(
                { objectId: recipe.id, itemId: recipe.itemId, name: this.strings.itemNames[recipe.itemId], icon: this.strings.itemIcons[recipe.productId], count: 0, enchant: 0, customType1: 0, customType2: 0, itemClass: -1, bodyPart: 0, info: this.strings.itemInfos[recipe.itemId], slot: -1, isQuest: false, isMoney: false },
                button,
                isDetailed,
                context | ItemTooltipContext_T.HideCount,
                row.price,
                ItemTooltipFlags_T.WeightOnly
            );
        };
        this.recipeBuyListWnd = this.skin.createRecipeBuyListWnd(this.layer);
        this.recipeBuyListWnd.onOpen = (objectId, recipeId) => network.requestRecipeShopMakeInfo(objectId, recipeId);
        this.recipeBuyManufactureWnd = this.skin.createRecipeBuyManufactureWnd(this.layer);
        this.recipeBuyManufactureWnd.onShopCreate = (objectId, recipeId, price) => network.makeRecipeShopItem(objectId, recipeId, price);
        this.recipeBuyManufactureWnd.onShopBack = objectId => network.recipeShopManagePrev(objectId);
        this.recipeBuyManufactureWnd.onTree = this.recipeManufactureWnd.onTree;
        this.recipeBuyManufactureWnd.onTooltip = this.recipeManufactureWnd.onTooltip;
        this.recipeBuyManufactureWnd.onHideTooltip = this.recipeManufactureWnd.onHideTooltip;
        for (const wnd of [this.recipeManufactureWnd, this.recipeBuyManufactureWnd]) {
            wnd.onSelect = () => { if (this.dialogBox.isOpen() && !this.dialogBox.isYesNo()) this.dialogBox.hide(); };
            wnd.onFocusDialog = () => { if (this.dialogBox.isOpen()) this.dialogBox.focus(); };
            wnd.onHide = () => { if (this.dialogBox.owner === wnd.getGrid()) this.dialogBox.hide(); };
        }
        this.hennaListWnd = this.skin.createHennaListWnd(this.layer);
        this.hennaListWnd.onOpen = (symbolId, isRemove) => {
            if (isRemove) network.requestHennaUnequipInfo(symbolId);
            else network.requestHennaItemInfo(symbolId);
        };
        this.itemEnchantWnd = this.skin.createItemEnchantWnd(this.layer);
        this.itemEnchantWnd.onConfirm = objectId => network.chooseInventoryItem(objectId);
        this.itemEnchantWnd.onTooltip = (item, button, isDetailed) => this.inventoryWnd.showTooltip(item, button, isDetailed);
        this.itemEnchantWnd.onHideTooltip = () => this.inventoryWnd.hideTooltip();
        this.ssqMainBoard = this.skin.createSSQMainBoard(this.layer);
        this.ssqMainBoard.onRequest = page => network.requestSSQStatus(page);
        this.hennaInfoWnd = this.skin.createHennaInfoWnd(this.layer);
        this.hennaInfoWnd.onBack = isRemove => {
            if (isRemove) network.requestHennaUnequipList();
            else network.requestHennaList();
        };
        this.hennaInfoWnd.onConfirm = (symbolId, isRemove) => {
            if (isRemove) network.unequipHenna(symbolId);
            else network.equipHenna(symbolId);
        };
        this.matchWnd = this.skin.createMatchWnd(this.layer);
        this.matchWnd.onConfig = (page, location, level) => network.requestPartyMatchConfig(page, location, level);
        this.matchWnd.onJoin = (roomId, location) => network.requestPartyMatchDetail(roomId, location);
        this.matchWnd.onCreate = () => this.partyRoomMakingWnd.showCreate(this.statusInfo.level, this.options.game.partyLooting);
        this.partyRoomMakingWnd = this.skin.createPartyRoomMakingWnd(this.layer);
        this.partyRoomMakingWnd.getLootType = () => this.options.game.partyLooting;
        this.partyRoomMakingWnd.onSubmit = settings => network.requestPartyMatchList(settings.roomId, settings.maxMembers, settings.minLevel, settings.maxLevel, settings.lootType, settings.title);
        this.partyRoomWnd = this.skin.createPartyRoomWnd(this.layer);
        this.partyRoomWnd.onSettings = detail => this.partyRoomMakingWnd.showEdit(detail, this.options.game.partyLooting);
        this.partyRoomWnd.onKick = objectId => network.oustFromPartyRoom(objectId);
        this.partyRoomWnd.onInvite = (name, lootType) => network.inviteToParty(name, lootType);
        this.partyRoomWnd.onTerminate = mode => {
            const detail = network.getPartyMatchDetail();

            if (mode === GamePackets.PartyRoomRole_T.Owner) network.dismissPartyRoom(detail.roomId);
            else network.withdrawPartyRoom(detail.roomId);
        };
        this.partyRoomWnd.onChat = text => { if (!this.chatWnd.dispatchCommand(text, this.inputShift)) network.say(text, GamePackets.Say2_T.PARTYROOM_ALL); };
        this.trainWnd = this.skin.createTrainWnd(this.layer);
        this.trainWnd.onInfo = (id, level) => network.requestEnchantSkillInfo(id, level);
        this.trainWnd.onEnchant = (id, level) => network.enchantSkill(id, level);
        this.trainWnd.onAquireInfo = (id, level, mode) => network.requestAquireSkillInfo(id, level, mode);
        this.trainWnd.onAquire = (id, level, mode) => network.aquireSkill(id, level, mode);
        this.manorShopWnd = this.skin.createManorShopWnd(this.layer);
        this.manorShopWnd.onQuantity = (side, item, allCount) => {
            this.dialogBox.showQuantity(this.formatSystemMessage(SystemMessage_T.MoveItemQuantity, this.strings.itemNames[item.itemId]), allCount, this.strings.itemInfos[item.itemId].consumeType, count => {
                const current = this.manorShopWnd.getPressedItem(side);

                if (current && count > 0) this.manorShopWnd.transfer(side, current, Math.min(count, current.count));
            }, id => this.dialogBox.show(this.nwindow.getSystemMessage(id), DialogType_T.OK, null, true, 0, id), false, SystemMessage_T.MoveItemQuantity);
            this.dialogBox.owner = this.manorShopWnd.getGrid(side);
        };
        this.manorShopWnd.onSubmit = (isSell, listId, items) => {
            if (isSell) network.sellCrops(items.map(item => ({ objectId: item.objectId, itemId: item.itemId, count: item.count })), listId);
            else network.buySeeds(items.map(item => ({ itemId: item.itemId, count: item.count })), listId);
        };
        this.shopWnd = this.skin.createShopWnd(this.layer);
        this.privateShopWnd = this.skin.createPrivateShopWnd(this.layer);
        this.privateShopWnd.onQuit = () => network.quitPrivateStoreSell();
        this.privateShopWnd.onClose = () => {
            if (!this.privateShopWnd.isOwnMode()) return;
            network.quitPrivateStoreSell();
            this.privateShopWnd.setVisible(false);
        };
        this.privateShopWnd.onMessage = () => {
            this.dialogBox.showText(this.nwindow.getSystemMessage(SystemMessage_T.EnterStoreMessage), message => {
                if (message) network.setPrivateStoreMsgSell(message);
                return true;
            }, network.getPrivateStoreMsgSell(), 294, SystemMessage_T.EnterStoreMessage);
            this.dialogBox.owner = this.privateShopWnd.getGrid(0);
        };
        this.privateBuyWnd = this.skin.createPrivateBuyWnd(this.layer);
        this.privateBuyWnd.onQuit = () => network.quitPrivateStoreBuy(); // NWindow 0x100e3490, no close sound.
        this.privateBuyWnd.onClose = () => {
            if (!this.privateBuyWnd.isOwnMode()) return;
            network.quitPrivateStoreBuy();
            this.privateBuyWnd.setVisible(false);
        };
        this.privateBuyWnd.onMessage = () => {
            this.dialogBox.showText(this.nwindow.getSystemMessage(SystemMessage_T.EnterStoreMessage), message => {
                if (message) network.setPrivateStoreMsgBuy(message);
                return true;
            }, network.getPrivateStoreMsgBuy(), 294, SystemMessage_T.EnterStoreMessage);
            this.dialogBox.owner = this.privateBuyWnd.getGrid(0);
        };
        this.vipShopWnd = this.skin.createVIPShopWnd(this.layer, this.inventoryWnd);
        this.vipShopWnd.onHide = () => network.clearMultiSell();
        this.vipShopWnd.onSelect = () => { if (this.dialogBox.isOpen() && this.dialogBox.owner === this.vipShopWnd.element) this.dialogBox.hide(); };
        this.vipShopWnd.onConfirm = (listId, entryId, amount) => {
            this.dialogBox.show(
                this.nwindow.getSystemMessage(SystemMessage_T.ConfirmExchange),
                DialogType_T.OK_CANCEL,
                isOk => { if (isOk) network.chooseMultiSell(listId, entryId, amount); },
                true,
                0,
                SystemMessage_T.ConfirmExchange
            );
            this.dialogBox.owner = this.vipShopWnd.element;
        };
        this.previewShopWnd = this.skin.createShopWnd(this.layer, true);
        this.storeWnd = this.skin.createStoreWnd(this.layer);
        this.gmSkillWnd = this.skin.createGMMagicSkillWnd(this.layer);
        this.gmInventoryWnd = this.skin.createGMInventoryWnd(this.layer);
        this.gmStoreWnd = this.skin.createGMStoreWnd(this.layer);
        this.gmQuestWnd = this.skin.createGMQuestWnd(this.layer);
        this.fishViewportWnd = this.skin.createFishViewportWnd(this.layer, (id, ...params) => this.formatSystemMessage(id, ...params));
        godWindows.add(this.fishViewportWnd.element);
        this.manRender.setViewportSceneCanvas(this.fishViewportWnd.getViewportCanvas());
        this.heroTowerWnd = this.skin.createHeroTowerWnd(this.layer);
        this.heroTowerWnd.onWriteWords = words => network.writeHeroWords(words);
        this.heroTowerWnd.onDiary = classId => network.bypass(`_diary?class=${classId}&page=1`);
        this.heroTowerWnd.setCrestGetter((crestId, isAlly) => network.getHeroCrest(crestId, isAlly));
        this.commandInfoWnd = this.skin.createCommandInfoWnd(this.layer);
        this.commandInfoWnd.onUpdate = () => network.userCommand(CommandType_T.channelinfo);
        this.commandInfoWnd.onLeave = () => network.userCommand(CommandType_T.channelleave);
        this.commandInfoWnd.onOust = name => network.oustFromCommandChannel(name);
        this.commandInfoWnd.onSay = (text, type) => network.say(text, type);
        this.gmDetailWnd = this.skin.createGMDetailStatusWnd(this.layer);
        this.gmWnd = this.skin.createGMWnd(this.layer);
        this.gmWnd.onView = (target, kind) => [this.gmDetailWnd, this.gmClanWnd, this.gmSkillWnd, this.gmQuestWnd, this.gmInventoryWnd, this.gmStoreWnd][kind - 1].toggle(target);
        this.gmWnd.onCommand = command => network.sendBypassBuildCmd(command);
        this.gmWnd.onMessage = id => this.addSystemMessage(this.nwindow.getSystemMessage(id), this.strings.systemMessageColors[id]);
        this.gmWnd.onInfo = text => this.dialogBox.show(text, DialogType_T.OK, null);
        this.gmWnd.onConfirm = (id, target, onReply) => this.dialogBox.show(this.formatSystemMessage(id, target), DialogType_T.OK_CANCEL, onReply, true, 0, id);
        this.gmWnd.onServerTransfer = id => network.startGMServerTransfer(id);
        this.gmClanWnd = this.skin.createGMClanWnd(this.layer);
        this.gmClanWnd.onAction = (action, member) => this.clanAction(action, member);
        this.olympiadControlWnd = this.skin.createOlympiadControlWnd(this.layer);
        this.olympiadControlWnd.onStopObserving = () => network.endOlympiadObserver();
        this.olympiadControlWnd.onOtherGame = () => network.requestOlympiadMatchList();
        this.gmQuestWnd.onShowQuestList = () => network.requestQuestList();
        for (const wnd of [this.gmSkillWnd, this.gmInventoryWnd, this.gmStoreWnd, this.gmQuestWnd, this.gmDetailWnd, this.gmClanWnd]) wnd.onRequest = (target, kind) => network.gmCommand(target, kind);
        this.gmSkillWnd.skillWnd.onDragMove = event => this.macroWnd.highlightCommand(event.clientX, event.clientY);
        this.gmSkillWnd.skillWnd.onDragEnd = () => this.macroWnd.highlightCommand(-1, -1);
        this.gmStoreWnd.onQuantity = (side, item, maxCount) => {
            this.dialogBox.showQuantity(
                this.formatSystemMessage(SystemMessage_T.MoveItemQuantity, this.strings.itemNames[item.itemId]),
                maxCount,
                this.strings.itemInfos[item.itemId].consumeType,
                count => this.gmStoreWnd.transferQuantity(side, count),
                id => this.dialogBox.show(this.nwindow.getSystemMessage(id), DialogType_T.OK, null, true, 0, id),
                false,
                SystemMessage_T.MoveItemQuantity
            );
            this.dialogBox.owner = this.gmStoreWnd.getGrid(side);
        };
        for (const wnd of [this.storeWnd, this.gmStoreWnd]) {
            wnd.onDrop = (side, target) => {
                for (const destination of [this.storeWnd, this.gmStoreWnd]) {
                    for (let targetSide = 0; targetSide < 2; targetSide++) {
                        const list = destination.getGrid(targetSide);

                        if (!(list.content.contains(target) || target === list)) continue;

                        wnd.setDestination(side, destination, targetSide);
                        return true;
                    }
                }
                return false;
            };
            wnd.onTransfer = () => this.storeWnd.updateFee();
        }
        this.deliverWnd = this.skin.createDeliverWnd(this.layer);
        this.selectDeliverWnd = this.skin.createSelectDeliverWnd(this.layer);
        this.selectDeliverWnd.onConfirm = objectId => network.requestPackageSendableItemList(objectId);
        for (const wnd of [this.shopWnd, this.previewShopWnd, this.storeWnd, this.deliverWnd, this.privateShopWnd, this.privateBuyWnd, this.manorShopWnd, this.gmStoreWnd]) {
            wnd.onHideTooltip = () => this.inventoryWnd.hideTooltip();
            wnd.onTooltip = (item, button, isDetailed, context) => this.inventoryWnd.showTooltip(
                { maxCount: wnd === this.privateBuyWnd ? this.privateBuyWnd.getMaxCount(item) : 0, objectId: item.objectId, itemId: item.itemId, name: this.strings.itemNames[item.itemId], icon: this.strings.itemIcons[item.itemId], count: wnd === this.privateBuyWnd ? this.privateBuyWnd.getTooltipCount(item) : item.count, enchant: item.enchantLevel, customType1: "customType1" in item ? item.customType1 as number : 0, customType2: item.customType2, itemClass: item.type2, bodyPart: item.bodyPart, info: this.strings.itemInfos[item.itemId], slot: -1, isQuest: item.type2 === GamePackets.ItemType2_T.TYPE2_QUEST, isMoney: item.type2 === GamePackets.ItemType2_T.TYPE2_MONEY },
                button,
                isDetailed,
                context,
                item.price
            );
            wnd.onSelect = () => { if (this.dialogBox.isOpen() && !this.dialogBox.isYesNo()) this.dialogBox.hide(); };
            wnd.onFocusDialog = () => { if (this.dialogBox.isOpen()) this.dialogBox.focus(); };
            wnd.onHide = () => { if (this.dialogBox.owner === wnd.getGrid(0) || this.dialogBox.owner === wnd.getGrid(1)) this.dialogBox.hide(); }; // C4 0x1001e980
            if (wnd === this.manorShopWnd || wnd === this.gmStoreWnd) continue;
            wnd.onMove = (side, item, isPointer, isDrag) => {
                if (wnd === this.privateBuyWnd && this.privateBuyWnd.isOwnMode()) {
                    let chosenPrice = 0;
                    const quantity = () => {
                        const selected = wnd.getPressedItem(side);

                        if (!selected) return;
                        const consumeType = this.strings.itemInfos[selected.itemId].consumeType;
                        const isStackable = consumeType >= ItemConsumeType_T.Charge && consumeType <= ItemConsumeType_T.Asset;
                        const needsQuantity = side === 0 || isStackable && (isDrag ? this.privateBuyWnd.getOwnedCount(selected) > 1 : isPointer || selected.count > 1);

                        if (!needsQuantity) { wnd.transfer(side, selected, 1); return; }
                        const messageId = side === 0 ? SystemMessage_T.PurchaseItemQuantity : SystemMessage_T.PurchaseItemQuantityAlternate;
                        const allCount = side === 0 ? this.privateBuyWnd.getOwnedCount(selected) : selected.count | 0;

                        this.dialogBox.showQuantity(this.formatSystemMessage(messageId, this.strings.itemNames[selected.itemId]), allCount, consumeType, count => {
                            const current = wnd.getPressedItem(side);

                            if (!current || count <= 0) return;
                            if (side === 0) current.price = chosenPrice;
                            wnd.transfer(side, current, Math.min(count, 1e8));
                        }, id => { this.dialogBox.show(this.nwindow.getSystemMessage(id), DialogType_T.OK, null, true, 0, id); }, false, messageId);
                        this.dialogBox.owner = wnd.getGrid(side);
                    };

                    if (side === 1) { quantity(); return; }
                    this.dialogBox.showQuantity(this.nwindow.getSystemMessage(SystemMessage_T.EnterPrice), 0, this.strings.itemInfos[item.itemId].consumeType, price => {
                        const selected = wnd.getPressedItem(0);

                        if (!selected || price <= 0) return;
                        selected.price = chosenPrice = price;
                        const reference = (selected as GamePackets.ShopItem_T & { referencePrice: number }).referencePrice;

                        if (reference > 0 && (price <= Math.trunc(reference / 5) || price >= (reference * 5 | 0))) {
                            this.dialogBox.show(this.nwindow.getSystemMessage(SystemMessage_T.ConfirmUnusualItemPrice), DialogType_T.OK_CANCEL, isOk => { if (isOk) quantity(); }, true, 0, SystemMessage_T.ConfirmUnusualItemPrice);
                            this.dialogBox.owner = wnd.getGrid(0);
                        } else quantity();
                    }, id => { this.dialogBox.show(this.nwindow.getSystemMessage(id), DialogType_T.OK, null, true, 0, id); }, true, SystemMessage_T.EnterPrice);
                    this.dialogBox.owner = wnd.getGrid(0);
                    return;
                }
                if (wnd === this.privateShopWnd && this.privateShopWnd.isOwnMode()) {
                    let chosenPrice = 0;
                    const quantity = (isConfirmed = false) => {
                        const selected = wnd.getPressedItem(side);

                        if (!selected) return;
                        const consumeType = this.strings.itemInfos[selected.itemId].consumeType;
                        const needsQuantity = consumeType >= ItemConsumeType_T.Charge && consumeType <= ItemConsumeType_T.Asset && (side === 1 && isDrag ? this.privateShopWnd.getOriginalCount(selected) > 1 : selected.count > 1 || side === 0 && !isConfirmed && this.asksSingleSale);

                        if (!needsQuantity) { wnd.transfer(side, selected, 1); return; }
                        this.dialogBox.showQuantity(this.formatSystemMessage(SystemMessage_T.MoveItemQuantity, this.strings.itemNames[selected.itemId]), selected.count, consumeType, count => {
                            const current = wnd.getPressedItem(side);

                            if (!current || count <= 0) return;
                            if (side === 0) current.price = chosenPrice;
                            if (count > current.count) {
                                this.onQuantityExceeded();
                                return;
                            }
                            wnd.transfer(side, current, count);
                        }, id => { this.dialogBox.show(this.nwindow.getSystemMessage(id), DialogType_T.OK, null, true, 0, id); }, true, SystemMessage_T.MoveItemQuantity);
                        this.dialogBox.owner = wnd.getGrid(side);
                    };

                    if (side === 1) { quantity(); return; }
                    this.dialogBox.showQuantity(this.formatSystemMessage(SystemMessage_T.EnterSalesPrice, this.strings.itemNames[item.itemId]), 0, this.strings.itemInfos[item.itemId].consumeType, price => {
                        const selected = wnd.getPressedItem(0);

                        if (!selected || price <= 0) return;
                        selected.price = chosenPrice = price;
                        const reference = (selected as GamePackets.ShopItem_T & { referencePrice: number }).referencePrice;

                        if (reference > 0 && (price <= Math.trunc(reference / 5) || price >= (reference * 5 | 0))) {
                            this.dialogBox.show(this.nwindow.getSystemMessage(SystemMessage_T.ConfirmUnusualItemPrice), DialogType_T.OK_CANCEL, isOk => { if (isOk) quantity(true); }, true, 0, SystemMessage_T.ConfirmUnusualItemPrice);
                            this.dialogBox.owner = wnd.getGrid(0);
                        } else quantity();
                    }, id => { this.dialogBox.show(this.nwindow.getSystemMessage(id), DialogType_T.OK, null, true, 0, id); }, true, SystemMessage_T.EnterSalesPrice);
                    this.dialogBox.owner = wnd.getGrid(0);
                    return;
                }
                if (wnd === this.privateBuyWnd && !this.privateBuyWnd.canMove(item)) return;
                if (wnd === this.privateShopWnd && this.privateShopWnd.isPackageMode()) { wnd.transfer(side, item, 1); return; }
                const consumeType = this.strings.itemInfos[item.itemId].consumeType;
                const isStackable = consumeType >= ItemConsumeType_T.Charge && consumeType <= ItemConsumeType_T.Asset;
                const needsQuantity = isStackable && (wnd === this.privateShopWnd || wnd === this.privateBuyWnd ? isPointer || side === 0 || item.count > 1 : side === 0 && !wnd.isSellMode() && !wnd.isStoreMode() || item.count > 1);

                if (needsQuantity) this.askMoveQuantity(wnd, side, item);
                else wnd.transfer(side, item, 1);
            };
            wnd.onConfirm = (isSell, items) => {
                if (wnd === this.privateBuyWnd) {
                    if (this.privateBuyWnd.isOwnMode()) {
                        network.setPrivateStoreListBuy(items.filter(item => item.count > 0).map(item => ({ itemId: item.itemId, enchantLevel: item.enchantLevel, type2: item.type2, count: item.count, price: item.price })));
                        wnd.setVisible(false);
                        return;
                    }
                    const send = () => {
                        network.sellToPrivateStore(this.privateBuyWnd.getOwnerId(), wnd.getItems(1).filter(item => item.count > 0).map(item => ({ objectId: item.objectId, itemId: item.itemId, enchantLevel: item.enchantLevel, type2: item.type2, count: item.count, price: item.price })));
                        wnd.setVisible(false);
                    };

                    if (!this.privateBuyWnd.needsPriceConfirmation()) { send(); return; }

                    this.dialogBox.show(this.nwindow.getSystemMessage(SystemMessage_T.ConfirmUnusualItemPrice), DialogType_T.OK_CANCEL, isOk => { if (isOk) this.answerStorePrice(wnd, send); }, true, 0, SystemMessage_T.ConfirmUnusualItemPrice);
                    this.dialogBox.owner = wnd.element;
                    return;
                }
                if (wnd === this.privateShopWnd) {
                    if (this.privateShopWnd.isOwnMode()) {
                        network.setPrivateStoreListSell(this.privateShopWnd.getPackageChecked(), items.filter(item => item.count > 0).map(item => ({ objectId: item.objectId, count: item.count, price: item.price })));
                        wnd.setVisible(false);
                        return;
                    }
                    const send = () => {
                        network.buyFromPrivateStore(this.privateShopWnd.getOwnerId(), wnd.getItems(1).filter(item => item.count > 0).map(item => ({ objectId: item.objectId, count: item.count, price: item.price })));
                        wnd.setVisible(false);
                    };

                    if (!this.privateShopWnd.needsPriceConfirmation()) { send(); return; }

                    this.dialogBox.show(
                        this.nwindow.getSystemMessage(SystemMessage_T.ConfirmUnusualItemPrice),
                        DialogType_T.OK_CANCEL,
                        isOk => {
                            if (isOk) this.answerStorePrice(wnd, send);
                            else if (this.closesStoreOnCancel) wnd.setVisible(false);
                        },
                        true,
                        0,
                        SystemMessage_T.ConfirmUnusualItemPrice
                    );
                    this.dialogBox.owner = wnd.element;
                    return;
                }
                if (wnd === this.deliverWnd) {
                    network.sendPackage(this.deliverWnd.getTargetId(), items.filter(item => item.count > 0).map(item => ({ objectId: item.objectId, count: item.count })));
                    wnd.setVisible(false);
                    return;
                }
                if (wnd.isStoreMode()) {
                    const selected = items.filter(item => item.count > 0).map(item => ({ objectId: item.objectId, count: item.count }));

                    if (isSell) network.withdrawWarehouse(selected);
                    else network.depositWarehouse(selected);
                    wnd.setVisible(false);
                    return;
                }
                if (wnd.isPreviewMode()) {
                    if (!items.length) return;

                    this.dialogBox.show(this.nwindow.getSystemMessage(SystemMessage_T.TryingOnDuration), DialogType_T.OK_CANCEL, isOk => {
                        if (!isOk) return;

                        const selected = wnd.getItems(1).filter(item => item.count > 0);

                        if (!selected.length) return;

                        network.requestPreviewItems(selected.map(item => item.itemId));
                        wnd.setVisible(false);
                    }, true, 0, SystemMessage_T.TryingOnDuration);
                    this.dialogBox.owner = wnd.element;
                    return;
                }
                if (!isSell && this.shopStockMessage && wnd.getItems(0).some(stock => stock.count > 0 && items.filter(item => item.itemId === stock.itemId).reduce((sum, item) => sum + item.count, 0) > stock.count)) {
                    this.dialogBox.show(this.nwindow.getSystemMessage(this.shopStockMessage), DialogType_T.OK, null, true, 0, this.shopStockMessage);
                    this.dialogBox.owner = wnd.element;
                    return;
                }
                if (isSell) network.sellItems(items.filter(item => item.count > 0).map(item => ({ objectId: item.objectId, itemId: item.itemId, count: item.count })));
                else network.buyItems(items.filter(item => item.count > 0).map(item => ({ itemId: item.itemId, count: item.count })));
                wnd.setVisible(false);
            };
        }
        this.tradeWnd = this.skin.createTradeWnd(this.layer);
        this.tradeWnd.onConfirm = isConfirmed => network.confirmTrade(isConfirmed);
        let tradeTooltip: HTMLDivElement = null;
        this.tradeWnd.onHideTooltip = () => {
            this.inventoryWnd.hideTooltip();
            tradeTooltip?.remove();
            tradeTooltip = null;
        };
        this.tradeWnd.onTooltip = (item, button, isDetailed) => {
            if (!button || button.dataset.objectId !== String(item.objectId)) { // setItems refreshes the hover once textures finish loading.
                this.tradeWnd.onHideTooltip();
                return;
            }
            if (tradeTooltip) this.tradeWnd.onHideTooltip();
            if (!this.strings.itemInfos[item.itemId]) {
                this.inventoryWnd.hideTooltip();
                const rect = button.getBoundingClientRect();

                tradeTooltip = new NCTooltip().createDOM(this.layer, this.tradeWnd.element, this.layer.toUI(rect.left), this.layer.toUI(rect.top), button.getAttribute("aria-label"));
                return;
            }
            this.inventoryWnd.showTooltip(
                { objectId: item.objectId, itemId: item.itemId, name: this.strings.itemNames[item.itemId], icon: this.strings.itemIcons[item.itemId], count: item.count, enchant: item.enchantLevel, customType1: "customType1" in item ? item.customType1 as number : 0, customType2: item.customType2, itemClass: item.type2, bodyPart: item.bodyPart, info: this.strings.itemInfos[item.itemId], slot: -1, isQuest: item.type2 === GamePackets.ItemType2_T.TYPE2_QUEST, isMoney: item.type2 === GamePackets.ItemType2_T.TYPE2_MONEY },
                button,
                isDetailed
            );
        };
        this.tradeWnd.onSelect = () => { if (this.dialogBox.isOpen() && !this.dialogBox.isYesNo()) this.dialogBox.hide(); };
        this.tradeWnd.onFocusDialog = () => { if (this.dialogBox.isOpen()) this.dialogBox.focus(); };
        this.tradeWnd.onHide = () => { if (this.dialogBox.owner === this.tradeWnd.element) this.dialogBox.hide(); }; // C4 0x1001e980
        this.tradeWnd.onOffer = (item, isDrop) => {
            if (!network.canAddTradeItem(item.objectId)) return;

            const consumeType = this.strings.itemInfos[item.itemId].consumeType;

            if (consumeType >= ItemConsumeType_T.Charge && consumeType <= ItemConsumeType_T.Asset && item.count > 1) {
                this.dialogBox.showQuantity(this.formatSystemMessage(SystemMessage_T.MoveItemQuantity, this.strings.itemNames[item.itemId]), item.initialCount, consumeType, count => {
                    const pressed = this.tradeWnd.getPressedItem();

                    if (!pressed || count === 0) return;

                    if (count > pressed.count) return this.onQuantityExceeded();
                    network.addTradeItem(pressed.objectId, count);
                    this.tradeWnd.clearSelection();
                }, id => this.dialogBox.show(this.nwindow.getSystemMessage(id), DialogType_T.OK, null, true, 0, id), false, SystemMessage_T.MoveItemQuantity);
                this.dialogBox.owner = this.tradeWnd.element;
                return;
            }

            network.addTradeItem(item.objectId, 1);
            if (isDrop) this.tradeWnd.clearSelection();
        };
        this.menuWnd = this.skin.createMenuWnd(this.layer);
        this.menuWnd.onSelect = (button: MenuButton_T) => {
            switch (button) {
                case "characterStatus": this.toggleCharacterStatus(); break;
                case "inventory": this.toggleInventory(); break;
                case "map": this.toggleMap(); break;
                case "community": this.communityWnd.toggle(); break;
                case "system": this.toggleSystemMenu(); break;
                default: throw new Error(`Unknown menu button '${button}'.`);
            }
        };
        this.mainWnd = this.skin.createMainWnd(this.layer, this.skillCoolTimes, this.skin);
        this.mainWnd.detailStatusWnd.getPledge = clanId => network.community.pledgeInfos.get(clanId);
        this.pledgePowerWnd = this.skin.createPledgePowerWnd(this.layer);
        this.pledgePowerWnd.onSave = (objectId, power) => network.setMemberPledgePower(objectId, power);
        this.mainWnd.questWnd.onShow = () => network.requestQuestList();
        this.mainWnd.clanWnd.onAction = (action, member) => this.clanAction(action, member);
        this.mainWnd.questWnd.onAbort = id => this.showQuestAbort(id);
        this.skillWnd = this.mainWnd.skillWnd;
        this.skillWnd.onShow = () => network.requestSkillList();
        this.skillWnd.onUse = id => network.useSkill(id, this.inputCtrl, this.inputShift);
        this.mainWnd.actionWnd.onUse = id => network.useAction(id, this.inputCtrl, this.inputShift);
        void this.mainWnd.actionWnd.setActions(this.strings);
        void this.mainWnd.questWnd.setStrings(this.strings);
        void this.petWnd.setActions(this.strings);
        void this.summonedWnd.setActions(this.strings);
        this.mapWnd = this.skin.createMapWnd(this.layer);
        this.mapWnd.onShow = () => {
            const position = this.manRender.player.position;

            this.mapWnd.openPosition(position.x, position.y, position.z);
        };
        this.townMapWnd = this.skin.createTownMapWnd(this.layer);
        this.mainWnd.questWnd.onLocationChange = location => { // NWindow Quest paint 0x100ec51c..57f raises the arrow only for an npc target; clear 0x100ec100.
            this.mapWnd.setQuestLocation(location);
            if (!location) network.community.isQuestArrowOn = false;
            else {
                network.community.questArrowDestination = location;
                if (!location.isHuntingTarget) network.community.isQuestArrowOn = true;
            }
        };
        this.macroWnd = this.skin.createMacroWnd(this.layer);
        this.macroWnd.shortcuts = network.items.shortcuts;
        this.macroWnd.onSave = macro => network.makeMacro(macro);
        this.macroWnd.onUse = id => network.activateMacro(id);
        this.macroWnd.onDelete = (macro, onConfirmed) => {
            this.dialogBox.show(this.formatSystemMessage(SystemMessage_T.ConfirmDeleteMacro, macro.name), DialogType_T.OK_CANCEL, isOk => {
                if (!isOk) return;

                network.deleteMacro(macro.id);
                onConfirmed();
            }, true, 0, SystemMessage_T.ConfirmDeleteMacro);
            this.dialogBox.owner = this.macroWnd.element;
        };
        this.macroWnd.onHide = () => { if (this.dialogBox.owner === this.macroWnd.element) this.dialogBox.hide(); }; // C4 0x1001e980
        this.macroWnd.onError = id => this.showMacroError(id);
        this.macroWnd.onHelp = () => {
            this.helpWnd.setVisible(!this.helpWnd.isVisible());
            if (this.helpWnd.isVisible()) void this.loadHtmlFile(this.helpWnd, "help_macro.htm");
        };
        this.macroWnd.onDrop = (id, x, y) => this.registerSkillDrop("macro", id, x, y);
        this.zoneTitleWnd = this.skin.createZoneTitleWnd(this.layer);
        this.radarBoardWnd = new NCRadarWnd(this.layer, this.manRender);
        this.recordMark = this.skin.createRecordMark(this.layer);
        godWindows.add(this.recordMark.element);
        const beforeOptions = new Set(this.layer.root.children);

        this.optionWnd = this.skin.createOptionWnd(this.layer);
        this.optionWnd.element.classList.add("ndom-priority");
        for (const wnd of this.layer.root.children)
            if (!beforeOptions.has(wnd)) godWindows.add(wnd);
        this.optionWnd.getOptions = () => this.getGameOptions();
        this.optionWnd.hasJoystick = () => this.manGame.getComponent("input").joypad.isConnected();
        this.optionWnd.onApply = options => this.setGameOptions(options);
        this.optionWnd.getAudioOptions = () => this.getAudioOptions();
        this.optionWnd.onApplyAudio = options => this.setAudioOptions(options);
        this.optionWnd.getGamma = () => this.manRender.getDisplayGamma();
        this.optionWnd.onApplyGamma = gamma => this.setGamma(gamma);
        this.optionWnd.getFogPreset = () => Number(this.manNetwork.getParent().getComponent("ui").fogPreset);
        this.optionWnd.onApplyFogPreset = preset => this.manNetwork.getParent().getComponent("ui").setFogPreset(String(preset));
        this.optionWnd.getPawnRange = () => this.manRender.getConfiguredPawnRange();
        this.optionWnd.getMinimumFrameRate = () => this.manRender.isMinimumFrameRateEnabled();
        this.optionWnd.onApplyMinimumFrameRate = enabled => this.manRender.setMinimumFrameRate(enabled);
        this.optionWnd.onApplyPawnRange = range => this.setPawnRange(range);
        this.optionWnd.canChangePartyLoot = () => !network.isInParty() && !this.partyRoomWnd.isVisible();
        this.optionWnd.canUseGMControls = () => this.screen === "world" && !!this.statusInfo && this.statusInfo.gmLevel > 0 && this.statusInfo.gmLevel < 7;
        this.optionWnd.getAntiAliasingLevels = () => this.manRender.getAntiAliasingLevels();
        this.optionWnd.hasWaterReflection = () => this.manRender.hasWaterReflection();
        this.optionWnd.getUIScale = () => this.nwindow.canvas.uiScale;
        this.optionWnd.getUIScales = () => UI_SCALES.filter(scale => scale === this.nwindow.canvas.uiScale || this.nwindow.canvas.fitsScreen(scale));
        this.optionWnd.onApplyUIScale = scale => this.setUIScale(scale);
        this.optionWnd.onInitialize = () => this.resetWindows();
        this.gmPetitionWnd = this.skin.createGMPetitionWnd(this.layer);
        this.gmPetitionWnd.onSay = text => {
            // GetCommandType 0x1044c490: /// has a separate dispatch class only when followed by text.
            if (text.length > 2 && text.startsWith("//") && (text.length === 3 || !text.startsWith("///"))) network.execCommand(text);
            else if (!text.startsWith("/") && !text.startsWith("／")) network.say(text, GamePackets.Say2_T.PETITION_GM);
        };
        this.gmPetitionWnd.onBegin = () => network.sendBypassBuildCmd("startpet");
        this.gmPetitionWnd.onEnd = () => network.sendBypassBuildCmd("endpet");
        this.gmSnoopWnds = Array.from({ length: 4 }, () => {
            const window = this.skin.createGMSnoopWnd(this.layer);

            window.onQuit = objectId => network.snoopQuit(objectId);
            return window;
        });
        this.gmSnoopManager = this.skin.createGMSnoopManager(this.layer, this.gmSnoopWnds);
        this.petitionFeedBackWnd = this.skin.createPetitionFeedBackWnd(this.layer);
        godWindows.add(this.petitionFeedBackWnd.element);
        this.petitionFeedBackWnd.onSubmit = (rating, text) => network.votePetition(rating, text);
        this.petitionFeedBackWnd.onClose = () => this.petitionWnd.setEvaluationEnabled(false);
        this.petitionFeedBackWnd.onValidation = id => this.dialogBox.show(this.nwindow.getSystemMessage(id), DialogType_T.OK, null, true, 0, id);
        this.petitionWnd = this.skin.createPetitionWnd(this.layer);
        godWindows.add(this.petitionWnd.element);
        if (this.petitionWnd.minimizedElement) godWindows.add(this.petitionWnd.minimizedElement);
        this.petitionWnd.onEvaluate = () => this.petitionFeedBackWnd.setVisible(true);
        this.petitionWnd.onSay = text => network.say(text, GamePackets.Say2_T.PETITION_PLAYER);
        this.petitionWnd.onCancel = () => network.cancelPetition();
        this.petitionBeginWnd = this.skin.createPetitionBeginWnd(this.layer, this.strings.petitionCategories);
        this.petitionBeginWnd.getHtml = path => network.getParent().getComponent("asset").getL2Text(path);
        this.petitionBeginWnd.onSubmit = (text, category) => this.submitPetition(text, category);
        this.petitionBeginWnd.onCancel = () => network.cancelPetition();
        this.petitionBeginWnd.onValidation = id => this.dialogBox.show(this.nwindow.getSystemMessage(id), DialogType_T.OK, null, true, 0, id);
        this.pluginsWnd = new NCPluginsWnd(this.layer, network.plugins, text => this.reportPluginError(text));
        network.plugins.onChange = () => this.pluginsWnd.refresh();
        network.plugins.onError = text => this.reportPluginError(text);
        network.plugins.onShortcutsChange = () => {
            for (const shortcut of network.items.shortcuts.values()) network.items.setShortCut(shortcut);
        };
        this.systemMenuWnd = this.skin.createSystemMenuWnd(this.layer);
        this.systemMenuWnd.onSelect = item => {
            switch (item) {
                case "community": this.communityWnd.toggle(); break;
                case "macro": this.macroWnd.toggle(); break;
                case "help": void this.toggleHelp(); break;
                case "petition":
                    if (this.petitionBeginWnd.isVisible()) this.petitionBeginWnd.setVisible(false);
                    else this.openPetitionBegin();
                    break;
                case "options": this.optionWnd.toggle(); break;
                case "restart": this.dialogBox.show(this.nwindow.getSystemMessage(SystemMessage_T.ConfirmRestartGame), DialogType_T.OK_CANCEL, isOk => {
                    if (!isOk) return;
                    this.systemMenuWnd.setVisible(false); // C4 0x100b6807
                    network.requestRestart();
                }, true, 0, SystemMessage_T.ConfirmRestartGame); break;
                case "exit": this.dialogBox.show(this.nwindow.getSystemMessage(SystemMessage_T.ConfirmQuitGame), DialogType_T.OK_CANCEL, isOk => { if (isOk) network.logout(); }, true, 0, SystemMessage_T.ConfirmQuitGame); break;
            }
        };

        godWindows.add(network.getParent().getComponent("ui").getStatsWindow());
        this.setRootWindows(godWindows);
        this.placeScreens();
        this.show(null);
    }

    protected openPetitionBegin() {
        this.petitionBeginWnd.reset(); // C4 0x100b68dc
        this.petitionBeginWnd.setVisible(true);
        this.petitionBeginWnd.focus();
    }

    @minChronicle("C2")
    protected createCreditWnd() {
        if (!this.strings.credits.length) {
            this.loginWnd.loginFunction.setOptionEnabled(3, false);
            return;
        }

        this.creditWnd = new NCCreditWnd(this.layer, this.manNetwork.getParent().getComponent("asset"), this.manRender.audioManager, this.strings.credits);
        this.layer.setBackground(this.creditWnd.element);
        this.creditWnd.onExit = () => this.showLogin();
    }

    @maxChronicle("C4")
    protected setOlympiadStyles() { this.olympiadAbnormalWnds.forEach(wnd => wnd.element.classList.remove("ndom-opaque")); } // C4 style 0x5002

    protected setRootWindows(godWindows: Set<Element>) {
        const minimizedPetition = this.petitionWnd.minimizedElement;

        this.layer.setConsoleWindows(Array.from(this.layer.root.children).filter(wnd => !godWindows.has(wnd)) as HTMLElement[]);
        this.layer.setRootWindows([this.lobbyWnd.element, this.pawnCreateWnd.element, this.characterLoadingStatus, this.loadingWnd.element, this.petitionWnd.element, ...(minimizedPetition ? [minimizedPetition] : []), this.petitionFeedBackWnd.element, this.layer.consoleRoot, this.layer.root, this.fishViewportWnd.element, this.replayLogoWnd.element]);
        for (const wnd of this.getUnstuckableWindows()) wnd.classList.add("ndom-unstuckable");
    }

    protected getUnstuckableWindows(): HTMLElement[] { // created without style 0x1000
        const wnds = [this.gmPetitionWnd, this.petitionBeginWnd, this.petitionWnd, this.petitionFeedBackWnd, this.partyRoomMakingWnd, this.manorInfoWnd, this.manorSeedSettingWnd, this.manorSeedSettingWnd.changeWnd, this.manorCropSettingWnd, this.manorCropSettingWnd.changeWnd, this.manorCropSellWnd, this.manorCropSellWnd.changeWnd, this.commandInfoWnd, this.heroTowerWnd, this.fishViewportWnd, this.gmWnd, this.gmInventoryWnd, this.gmSkillWnd, this.gmDetailWnd, this.gmQuestWnd, this.gmStoreWnd, this.gmClanWnd, ...(this.broadcastGMWnd ? [this.broadcastGMWnd, this.broadcastGMWnd.fenceWnd] : [])];

        return [this.macroWnd.info, ...wnds.map(wnd => wnd.element)];
    }

    @minChronicle("C4")
    protected createBroadcastGMWnd(network: NetworkManager) {
        this.broadcastGMWnd = new NCBroadcastGMWnd(this.layer);
        this.broadcastGMWnd.onCommand = command => network.sendBypassBuildCmd(command);
        this.broadcastGMWnd.onAlert = (messageId, value) => this.dialogBox.show(value === undefined ? this.nwindow.getSystemMessage(messageId) : this.formatSystemMessage(messageId, value), DialogType_T.OK, null, true, 0, messageId);
        this.broadcastGMWnd.onGetTargetName = () => this.manNetwork.actors.objects.get(this.manNetwork.getTargetId())?.name ?? null;
        this.broadcastGMWnd.onGetConfig = () => this.manNetwork.getParent().getComponent("asset").getScriptConfig();
        this.broadcastGMWnd.fenceWnd.onGetLocation = () => this.manNetwork.getPlayerLocation().toArray();
        this.broadcastCommandWnd = this.skin.createNPCHtmlViewer(this.layer);
        this.broadcastCommandWnd.onBypass = command => network.execCommand(command);
        this.broadcastGMWnd.onShowCommands = commands => {
            this.broadcastCommandWnd.setVisible(true);
            void this.broadcastCommandWnd.show(`<html><body>${commands.map(command => `<a action="bypass ${command}">${command}</a><br1>`).join("")}</body></html>`);
        };
    }

    protected askMoveQuantity(wnd: ShopWndView_T | StoreWndView_T | DeliverWndView_T | ManorShopWndView_T | GMStoreWndView_T | PrivateBuyWndView_T | PrivateShopWndView_T, side: number, item: GamePackets.ShopItem_T) {
        this.dialogBox.showQuantity(this.formatSystemMessage(SystemMessage_T.MoveItemQuantity, this.strings.itemNames[item.itemId]), item.count, this.strings.itemInfos[item.itemId].consumeType, count => {
            const selected = wnd.getPressedItem(side); // C4 0x101194b0, 0x10104fe0 clear the selection on a new list.

            if (selected && (wnd === this.privateShopWnd && count > selected.count || wnd === this.privateBuyWnd && count > this.privateBuyWnd.getMaxCount(selected))) {
                this.onQuantityExceeded();
                return;
            }
            if (selected) wnd.transfer(side, selected, count);
        }, id => { this.dialogBox.show(this.nwindow.getSystemMessage(id), DialogType_T.OK, null, true, 0, id); }, false, SystemMessage_T.MoveItemQuantity);
        this.dialogBox.owner = wnd.getGrid(side);
    }

    protected answerStorePrice(wnd: PrivateBuyWndView_T | PrivateShopWndView_T, send: () => void) { // C4 0x100e4a00, 0x100e7d00 use the list shown when the player confirms.
        if (!wnd.isOwnMode() && wnd.getItems(1).length) send();
        else wnd.setVisible(false);
    }

    protected onQuantityExceeded() {
        this.addSystemMessage(this.nwindow.getSystemMessage(SystemMessage_T.InputQuantityExceeded), this.strings.systemMessageColors[SystemMessage_T.InputQuantityExceeded]);
        this.manNetwork.playSystemMessageSound(SystemMessage_T.InputQuantityExceeded);
    }

    protected getDOMWindows() { return [this.loginWnd, this.replayWnd, this.replayLogoWnd, this.loginServerWnd, this.lobbyWnd, this.pawnCreateWnd, this.loadingWnd, this.npcHtmlViewer, this.tutorialViewerWnd, this.tutorialBtn, this.questBtn, this.mailBtn, this.npcItemHtmlViewer, this.communityWnd, this.helpWnd, this.inventoryWnd, this.tradeWnd, this.shopWnd, this.manorShopWnd, this.pledgePowerWnd, this.recipeBookWnd, this.recipeManufactureWnd, this.recipeTreeWnd, this.recipeShopWnd, this.recipeBuyListWnd, this.recipeBuyManufactureWnd, this.hennaListWnd, this.hennaInfoWnd, this.ssqMainBoard, this.itemEnchantWnd, this.matchWnd, this.partyRoomMakingWnd, this.partyRoomWnd, this.heroTowerWnd, this.fishViewportWnd, this.commandInfoWnd, this.trainWnd, this.gmSkillWnd, this.gmInventoryWnd, this.gmStoreWnd, this.gmQuestWnd, this.gmDetailWnd, this.gmClanWnd, this.gmWnd, this.olympiadControlWnd, this.broadcastObserverWnd, ...(this.broadcastGMWnd ? [this.broadcastGMWnd, this.broadcastGMWnd.fenceWnd, this.broadcastCommandWnd] : []), this.observerWnd, this.previewShopWnd, this.storeWnd, this.deliverWnd, this.privateShopWnd, this.privateBuyWnd, this.vipShopWnd, this.selectDeliverWnd, this.menuWnd, this.mainWnd, this.mapWnd, this.townMapWnd, this.macroWnd, this.pluginsWnd, this.systemMenuWnd, this.optionWnd, this.zoneTitleWnd, this.radarBoardWnd, this.recordMark, this.messageWnd, this.warningDialogBox, this.godDialogBox, this.lobbyDialogBox, this.dialogBox, this.yesNoDialogBox, this.playerStatusWnd, this.petStatusWnd, this.partyWnd, this.calcWnd, this.questListInfoWnd, this.siegeInfoWnd, this.manorInfoWnd, this.manorSeedSettingWnd, this.manorCropSettingWnd, this.manorCropSellWnd, this.manorCropSellWnd.changeWnd, this.xmasSealWnd, this.summonedStatusWnd, this.abnormalStatusWnd, this.targetStatusWnd, this.restartMenuWnd, this.shortCutWnd, this.chatWnd, this.messengerWnd, this.chatFilterWnd, this.petitionBeginWnd, this.petitionWnd, this.petitionFeedBackWnd, this.gmPetitionWnd, this.gmSnoopManager, ...this.gmSnoopWnds, ...this.olympiadPlayerWnds, ...this.olympiadAbnormalWnds, this.olympiadTargetWnd]; }

    protected getSavedWindows(): [string, HTMLElement][] { return [["DebugStatsWnd", this.manNetwork.getParent().getComponent("ui").getStatsWindow()], ["InventoryWnd", this.inventoryWnd.element], ["MainWnd", this.mainWnd.element], ["MenuWnd", this.menuWnd.element], ["SystemMenuWnd", this.systemMenuWnd.element], ["OptionWnd", this.optionWnd.element], ["MapWnd", this.mapWnd.element], ["TownMapWnd", this.townMapWnd.element], ["MacroWnd", this.macroWnd.element], ["CommunityWnd", this.communityWnd.element], ["PetWnd", this.petWnd.element], ["SummonedWnd", this.summonedWnd.element], ["PledgePowerWnd", this.pledgePowerWnd.element], ["NPCHtmlViewer", this.npcHtmlViewer.element], ["NPCItemHtmlViewer", this.npcItemHtmlViewer.element], ["HelpHtmlViewer", this.helpWnd.element], ["TradeWnd", this.tradeWnd.element], ["ShopWnd", this.shopWnd.element], ["PreviewShopWnd", this.previewShopWnd.element], ["ManorShopWnd", this.manorShopWnd.element], ["StoreWnd", this.storeWnd.element], ["DeliverWnd", this.deliverWnd.element], ["SelectDeliverWnd", this.selectDeliverWnd.element], ["PrivateShopWnd", this.privateShopWnd.element], ["PrivateBuyWnd", this.privateBuyWnd.element], ["VIPShopWnd", this.vipShopWnd.element], ["RecipeBookWnd", this.recipeBookWnd.element], ["RecipeManufactureWnd", this.recipeManufactureWnd.element], ["RecipeBuyManufactureWnd", this.recipeBuyManufactureWnd.element], ["RecipeTreeWnd", this.recipeTreeWnd.element], ["RecipeShopWnd", this.recipeShopWnd.element], ["RecipeBuyListWnd", this.recipeBuyListWnd.element], ["HennaListWnd", this.hennaListWnd.element], ["HennaInfoWnd", this.hennaInfoWnd.element], ["SSQMainBoard", this.ssqMainBoard.element], ["ItemEnchantWnd", this.itemEnchantWnd.element], ["MatchWnd", this.matchWnd.element], ["PartyRoomWnd", this.partyRoomWnd.element], ["HeroTowerWnd", this.heroTowerWnd.element], ["TrainWnd", this.trainWnd.element], ["FishViewportWnd", this.fishViewportWnd.element], ["CommandInfoWnd", this.commandInfoWnd.element], ["OlympiadControlWnd", this.olympiadControlWnd.element], ["GMWnd", this.gmWnd.element], ["GMMagicSkillWnd", this.gmSkillWnd.element], ["GMInventoryWnd", this.gmInventoryWnd.element], ["GMStoreWnd", this.gmStoreWnd.element], ["GMQuestWnd", this.gmQuestWnd.element], ["GMDetailStatusWnd", this.gmDetailWnd.element], ["GMClanWnd", this.gmClanWnd.element], ["PlayerStatusWnd", this.playerStatusWnd.element], ["PetStatusWnd", this.petStatusWnd.element], ["PartyWnd", this.partyWnd.element], ["CalcWnd", this.calcWnd.element], ["QuestListInfoWnd", this.questListInfoWnd.element], ["SiegeInfoMainWnd", this.siegeInfoWnd.element], ["ManorInfoWnd", this.manorInfoWnd.element], ["ManorSeedInfoSettingWnd", this.manorSeedSettingWnd.element], ["ManorCropInfoSettingWnd", this.manorCropSettingWnd.element], ["ManorCropSellWnd", this.manorCropSellWnd.element], ["ManorCropSellChangeWnd", this.manorCropSellWnd.changeWnd.element], ["XMasSealWnd", this.xmasSealWnd.element], ["SummonedStatusWnd", this.summonedStatusWnd.element], ["AbnormalStatusWnd", this.abnormalStatusWnd.element], ["TargetStatusWnd", this.targetStatusWnd.element], ["ShortCutWnd", this.shortCutWnd.element], ["ChatWnd", this.chatWnd.element], ["OlympiadPlayerWnd1", this.olympiadPlayerWnds[0].element], ["OlympiadPlayerWnd2", this.olympiadPlayerWnds[1].element], ["OlympiadAbnormalWnd1", this.olympiadAbnormalWnds[0].element], ["OlympiadAbnormalWnd2", this.olympiadAbnormalWnds[1].element], ["OlympiadTargetWnd", this.olympiadTargetWnd.element]]; }

    protected restoreWindows() {
        for (const [name, element] of this.getSavedWindows()) this.layer.restoreWindow(element, name);
    }

    protected resetWindows() {
        this.layer.cancelDrag();
        this.shortCutWnd.resetLayout();
        this.chatWnd.resetLayout();
        this.nwindow.resetWindowPositions();
        this.layer.resetWindowPositions();
        this.placeScreens(true);
    }

    protected placeScreens(isReset: boolean = false) {
        if (!this.loginWnd) return;

        const width = this.nwindow.canvas.width, height = this.nwindow.canvas.height;

        if (this.creditWnd) this.creditWnd.placeOnScreen(width, height);
        for (const wnd of this.getDOMWindows()) wnd.placeOnScreen(width, height);
        this.eventMatchMessageWnd.placeOnScreen(width, height);
        this.olympiadAbnormalWnds[1].element.style.left = `${this.getOlympiadEffectsX(width)}px`;
        this.restoreWindows();
        this.layer.keepMinimizedOnScreen(isReset);
        this.inventoryWnd.placeFoldedOnScreen?.(isReset);
        this.manRender.radar.uiScale = this.nwindow.canvas.cssScale;
    }

    protected show(screen: Screen_T) {
        if (this.creditWnd) this.creditWnd.close();
        if (screen && screen !== "loading") hideLoadingProgress();
        this.screen = screen;
        if (screen === "world")
            for (const text of this.pluginErrors.splice(0)) this.reportPluginError(text);
        this.optionWnd.updateGMControls();
        this.dialogBox.isInGame = this.yesNoDialogBox.isInGame = screen === "world";
        this.loginWnd.setVisible(screen === "login" || screen === "servers", screen === "login");
        this.loginServerWnd.setVisible(screen === "servers");
        this.replayWnd.setVisible(screen === "replay");
        this.replayLogoWnd.setVisible(screen === "world" && !!this.manNetwork.getGameClient()?.isPlayingReplay());
        this.lobbyWnd.setVisible(screen === "lobby");
        if (screen !== "lobby") this.lobbyDialogBox.hide();
        this.pawnCreateWnd.setVisible(screen === "create");
        this.setCharacterLoading(false);
        this.loadingWnd.setVisible(screen === "loading");
        this.radarBoardWnd.setVisible(screen === "world" && this.windowGroup === WindowGroup_T.Game);
        this.layer.setTransparencyMode(screen === "world" && this.options.game.transparencyMode); // 0x10038e93: only children of the game console root take the flag.

        if (screen === "loading") {
            this.layer.consoleRoot.hidden = true;
            this.messageWnd.hide(); // C4 NWindow 0x100651a9
            this.dialogBox.hide();
            this.yesNoDialogBox.hide();
            this.optionWnd.setVisible(false);
            this.petitionWnd.setVisible(false);
            this.petitionFeedBackWnd.setVisible(false);
            this.fishViewportWnd.setVisible(false);
        } else if (screen !== "world") this.hideWorld();
        this.updateTitle();
    }

    protected showChatFilter(index: number) { this.chatFilterWnd.show(index, this.chatWnd.getFilter(index)); }

    @minChronicle("C3")
    protected playChatFilterSound(isOpen: boolean) { // C4 0x10057602
        if (isOpen) this.nwindow.playWindowSound();
        else this.nwindow.playWindowCloseSound();
    }

    protected reportPluginError(text: string) {
        if (this.screen === "world") this.addSystemMessage(`Plugins: ${text}`, NWindowStyle.VALUE_COLOR);
        else this.pluginErrors.push(text);
    }

    public showMessage(text: string) { // NCGodWnd::ShowMessage 0x10090bd0 fills the bottom NCMessageWnd bar; in the world, messages go to chat.
        if (this.screen === "world") this.chatWnd.addSystemMessage(text, NWindowStyle.VALUE_COLOR);
        else this.messageWnd.show(text);
    }

    protected siegeConfirm(id: SystemMessage_T, name: string, onOk: () => void) { this.dialogBox.show(this.formatSystemMessage(id, name), DialogType_T.OK_CANCEL, isOk => { if (isOk) onOk(); }, true, 0, id); }
    protected confirmLink(text: string, onOk: () => void) { this.dialogBox.show(text, DialogType_T.OK_CANCEL, isOk => { if (isOk) onOk(); }); }
    protected confirm(text: string, onYes: () => void, messageId?: SystemMessage_T) { this.lobbyDialogBox.show(text, DialogType_T.YES_NO, isYes => { if (isYes) onYes(); }, true, 0, messageId); }
    public showNotice(messageId: SystemMessage_T) { this.dialogBox.show(this.nwindow.getSystemMessage(messageId), DialogType_T.OK, null, true, 0, messageId); }

    public playSystemMessageSound(id: SystemMessage_T) { this.nwindow.playSystemMessageSound(id); }

    public showConfirm(messageId: SystemMessage_T, text: string, onAnswer: (isOk: boolean) => void, timeout = 0) {
        if (!messageId) this.dialogBox.hide();
        else this.dialogBox.show(text, DialogType_T.OK_CANCEL, onAnswer, messageId !== SystemMessage_T.ResurrectionInvitation, timeout, messageId); // NCGaraDialogBox::SetDialog, NWindow RVA 0x8b90: replacement does not decline resurrection.
    }

    public showAllyDismiss() {
        this.dialogBox.showText(this.nwindow.getSystemMessage(SystemMessage_T.EnterClanToExpel), name => {
            if (!name) return true;

            this.dialogBox.hide();
            this.showConfirm(SystemMessage_T.ConfirmDismissAlliance, this.formatSystemMessage(SystemMessage_T.ConfirmDismissAlliance, name), isOk => { if (isOk) this.manNetwork.dismissAllyClan(name); });
            return false;
        }, "", 0, SystemMessage_T.EnterClanToExpel);
    }

    public showPartyInvite(name: string, onAnswer: (isAccepted: boolean) => void, itemDistribution = 0) {
        const message = PARTY_INVITATIONS[itemDistribution];

        this.yesNoDialogBox.show(this.formatSystemMessage(message, name), DialogType_T.YES_NO, onAnswer, true, 10000, message);
    }
    public showTradeInvite(name: string, onAnswer: (isAccepted: boolean) => void) {
        this.yesNoDialogBox.show(this.formatSystemMessage(SystemMessage_T.TradeInvitation, name), DialogType_T.YES_NO, onAnswer, true, 10000, SystemMessage_T.TradeInvitation);
        return true;
    }
    public showAllyInvite(requestor: string, allyName: string, onAnswer: (isAccepted: boolean) => void) { this.yesNoDialogBox.show(this.formatSystemMessage(SystemMessage_T.AllianceInvitation, requestor, allyName), DialogType_T.YES_NO, onAnswer, true, 10000, SystemMessage_T.AllianceInvitation); }
    public showPledgeInvite(requestor: string, invite: GamePackets.PledgeInvite_T, onAnswer: (isAccepted: boolean) => void) { this.yesNoDialogBox.show(this.formatSystemMessage(SystemMessage_T.ClanInvitation, requestor, invite.pledgeName), DialogType_T.YES_NO, onAnswer, true, 10000, SystemMessage_T.ClanInvitation); }
    public showWarRequest(messageId: number, names: string[], duration: number, onAnswer: (isAccepted: boolean) => void) { this.yesNoDialogBox.show(this.formatSystemMessage(messageId, ...names), DialogType_T.YES_NO, onAnswer, true, duration, messageId); }
    public toggleFriends() {
        const visible = !this.messengerWnd.isVisible();

        this.messengerWnd.setVisible(visible);
        if (visible) this.manNetwork.requestFriendList();
    }

    public setFriends(friends: GamePackets.FriendEntry_T[], isReset = false) { this.messengerWnd.setFriends(friends, isReset); }
    public receiveFriendMessage(result: number, peer: string, message: string) { this.messengerWnd.receiveMessage(result, peer, message); }

    public showFriendInvite(name: string, onAnswer: (isAccepted: boolean) => void) { this.yesNoDialogBox.show(this.formatSystemMessage(SystemMessage_T.FriendInvitation, name), DialogType_T.YES_NO, onAnswer, true, 10000, SystemMessage_T.FriendInvitation); }
    public showCommandChannelInvite(name: string, onAnswer: (isAccepted: boolean) => void) { this.yesNoDialogBox.show(this.formatSystemMessage(SystemMessage_T.CommandChannelInvitation, name), DialogType_T.YES_NO, onAnswer, true, 10000, SystemMessage_T.CommandChannelInvitation); }

    protected formatSystemMessage(id: SystemMessage_T, ...params: string[]): string {
        let template = this.nwindow.getSystemMessage(id);

        // NWindow 0x1006a414..0x1006a53a consumes all three characters of the siege date placeholder.
        if (id === SystemMessage_T.ConfirmSetSiegeTime && params.length === 1) template = template.replace(" $s. ", " $s1 ");
        return template.replace(/\$[sc](\d)/g, (_match, index) => params[Number(index) - 1] ?? "");
    }

    protected async showServerHelp(name: string) {
        const serverInfo = this.loginServerWnd.serverInfo;

        if (serverInfo) await serverInfo.viewer.setHtml(await this.manNetwork.getParent().getComponent("asset").getL2Text(name));
    }
    protected async loadHtmlFile(wnd: Pick<NPCHtmlViewerView_T, "isVisible" | "show">, path: string) {
        const name = path.replace(/^\.\.[\\/]L2text[\\/]/i, ""), isHelp = wnd === this.helpWnd;

        if (isHelp) this.helpPath = name;

        let html = await this.manNetwork.getParent().getComponent("asset").getL2Text(name);

        if (isHelp) {
            if (this.helpPath !== name) return;

            const { forceAttackKey, fixedAttackKey } = this.options.game;
            const modifiers = { ctrl: "Ctrl", alt: "Alt", shift: "Shift" };

            html = html.replace(/\b(Ctrl|Shift)\b/g, key => modifiers[key === "Ctrl" ? forceAttackKey : fixedAttackKey]);
            html = this.nwindow.formatWindowKeyText(html);
            html = html.replace(/(>Fixed Attack:?<\/font>(?:<br1?>:)?[^.\r\n]*\.)/i, "$1 Attacks from your current position. You can also use /attackstand.");
        }

        if (this.screen === "world" && wnd.isVisible()) await wnd.show(html);
    }
    public async toggleHelp() {
        this.helpWnd.setVisible(!this.helpWnd.isVisible());
        if (this.helpWnd.isVisible()) await this.loadHtmlFile(this.helpWnd, "help.htm");
    }

    public showLogin() {
        this.loginWnd.setBusy(false);
        this.dialogBox.hide();
        this.yesNoDialogBox.hide();
        this.messageWnd.show(`${this.nwindow.getSystemMessage(SystemMessage_T.Copyright)} | Lineage2JS by Ratchet`, "https://github.com/realratchet/Lineage2JS");
        this.show("login");
    }

    protected async showCredits() {
        if (this.screen !== "login" && this.screen !== "servers") return;

        this.manNetwork.cancelLogin();
        this.messageWnd.hide();
        this.optionWnd.setVisible(false);
        this.show(null);
        await this.creditWnd.open(this.manNetwork.session.lobby.getLoginMusic());
    }

    protected async refreshReplayList() {
        const files = await listReplayFiles();

        if (this.screen === "replay") this.replayWnd.setFiles(files);
    }

    protected async showReplayList() {
        if (this.screen !== "login" && this.screen !== "servers") return;
        this.replayRequest++;
        this.manNetwork.cancelLogin();
        await this.openReplayList();
    }

    protected async openReplayList() {
        this.messageWnd.hide();
        this.show("replay");
        this.replayWnd.focus();
        try { await this.refreshReplayList(); }
        catch (error) { this.showMessage((error as Error).message); }
    }

    protected async playReplayFile(name: string, lockCamera: boolean, showChat: boolean) {
        if (this.screen !== "replay") return;
        const request = ++this.replayRequest;
        try {
            const bytes = new Uint8Array(await (await readReplayFile(name)).arrayBuffer());

            if (this.screen === "replay" && request === this.replayRequest) await this.manNetwork.playReplay(bytes, lockCamera, showChat);
        } catch (error) { if (request === this.replayRequest) this.showMessage((error as Error).message); }
    }

    protected async removeReplayFile(name: string) {
        try { await deleteReplayFile(name); await this.refreshReplayList(); }
        catch (error) { this.showMessage((error as Error).message); }
    }

    protected async downloadReplayFile(name: string) {
        try {
            const file = await readReplayFile(name), link = document.createElement("a");
            const url = URL.createObjectURL(file);

            link.href = url;
            link.download = name;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (error) { this.showMessage((error as Error).message); }
    }

    protected async importReplayFiles(files: File[]) {
        try {
            for (const file of files) {
                const bytes = new Uint8Array(await file.arrayBuffer());

                new L2ReplayFile(bytes);
                await saveReplayFile(bytes, file.name);
            }
        } catch (error) { this.showMessage((error as Error).message); }
        await this.refreshReplayList();
    }

    public getSystemMessage(id: SystemMessage_T) { return this.nwindow.getSystemMessage(id); }
    public getZoneName(x: number, y: number, z: number) { return this.nwindow.getZoneName(x, y, z); }

    public setLoginBusy(isBusy: boolean) { this.loginWnd.setBusy(isBusy); }

    public showServers(servers: GameServerInfo_T[], lastServerId: number) {
        this.loginWnd.auth.clearPassword();
        this.loginServerWnd.setServers(servers, lastServerId);
        this.messageWnd.show("");
        this.show("servers");
    }

    public setServerPing(serverId: number, ping: number) { this.loginServerWnd.serverSelect.setServerPing(serverId, ping); }

    public hideCharacters() {
        if (this.screen !== "lobby") return;
        this.lobbyDialogBox.hide();
        this.lobbyWnd.setVisible(false);
    }

    @minChronicle("C4")
    protected hideLobbyMessage() { this.messageWnd.hide(); }

    public showCharacters(characters: GamePackets.CharSelectEntry_T[]) {
        this.characterNames = characters.map(character => character.name);
        this.hideLobbyMessage();
        this.lobbyWnd.setCharacters(characters.map(character => ({ name: character.name, level: character.level, className: this.nwindow.getClassName(character.activeClassId), curHp: character.curHp, maxHp: character.maxHp, curMp: character.curMp, maxMp: character.maxMp, sp: character.sp, exp: character.exp, karma: character.karma, deleteSeconds: character.deleteSeconds, isDeletionMarked: character.isDeletionMarked })));
        this.show("lobby");
    }

    public setSelectedCharacter(index: number) { this.lobbyWnd.setSelected(index); }
    public pickCharacter(index: number) {
        this.lobbyWnd.pick(index);
        if (!this.messageWnd.element.hidden) this.messageWnd.show(""); // C4 NWindow 0x1007f868
    }
    public setPawnLabels(labels: LobbyPawnLabel_T[]) { this.lobbyWnd.setPawnLabels(labels); }
    public setCharacterLoading(isLoading: boolean) {
        const status = this.characterLoadingStatus;
        const hasMessage = isLoading && !this.messageWnd.element.hidden;

        status.toggleAttribute("hidden", !isLoading);
        status.classList.toggle("above-message", hasMessage);
        status.classList.toggle("above-start", hasMessage && this.screen === "lobby");
    }
    public isLobbyVisible() { return this.screen === "lobby" && !this.lobbyWnd.element.hidden; }
    public getScreen() { return this.screen; }
    public getScreenCanvas() { return this.nwindow.canvas; }
    public async createPluginPanel(title: string, width: number, icon: string, iconSize: number, onCommand: (command: string) => void) {
        await this.layer.loadTextures([icon]);
        return this.skin.createPluginPanel(this.layer, title, width, icon, iconSize, onCommand);
    }
    public isMouseOver(x: number, y: number) { return !!document.elementFromPoint(x, y)?.closest(".ndom-layer") || document.documentElement.classList.contains("nwindow-cursor"); }

    public showCreateCharacter(templates: GamePackets.CharTemplate_T[]) {
        this.pawnCreateWnd.setTemplates(templates);
        this.show("create");
    }

    public showCharacterCreationFailure(reason: number) { this.pawnCreateWnd.showCreationFailure(reason); }

    protected createCharacter(name: string, selection: PawnCreateSelection_T) {
        const { race, classId, INT, STR, CON, MEN, DEX, WIT } = this.pawnCreateWnd.getTemplate(selection);

        this.manNetwork.createCharacter({ name, race, sex: selection.sex, classId, INT, STR, CON, MEN, DEX, WIT, hairStyle: selection.hairStyle, hairColor: selection.hairColor, face: selection.face });
    }

    public showLoading(isTeleport = false) {
        setLoadingProgress(0, isTeleport ? loadingTexts.destination() : loadingTexts.worldData());
        this.prepareWorld();
        this.loadingWnd.setBlack(isTeleport);
        this.show("loading");
    }

    protected prepareWorld() { // World packets reach the HUD windows while the loading screen is still up.
        if (this.areHudWindowsAdded) return;

        this.areHudWindowsAdded = true;
        this.petStatusWnd.onTargetAction = this.summonedStatusWnd.onTargetAction = objectId => this.manNetwork.requestPetAction(objectId, this.inputShift);
        this.partyWnd.onAction = objectId => this.onPartyAction(objectId);
        this.partyWnd.onAssist = objectId => this.manNetwork.requestPartyMemberTarget(objectId, this.inputShift); // KeyDown(Shift) in C4 0x10071ac9.
        this.loadHudTextures([TEX_TARGET_BRACKET, TEX_MOUSE_TARGET_BRACKET]);
    }

    protected onPartyAction(objectId: number) { this.manNetwork.requestPartyMemberAction(objectId, this.inputShift, this.inputCtrl); }

    protected loadHudTextures(targetTextures: string[]) { void this.nwindow.canvas.loadTextures([...targetTextures, ...arrGaugeTextures, ...arrGaugeBack, ...CHAT_BALLOON_TEXTURES, ...RELATION_TEXTURES]); }
    protected isNameFlagged(plate: Nameplate_T): boolean { return plate.pvpFlag === GamePackets.PvpFlag_T.Flagged || plate.pvpFlag === GamePackets.PvpFlag_T.Expiring && plate.actor.getGuiltyNamePhase(); }

    protected getRecommendationShade(recommendations: number): number { return Math.trunc(recommendations / 2); } // C4 0x1046671b
    protected getNameColor(plate: Nameplate_T): number { // User::GetNameColor 0x10466690. The alpha byte is forced opaque.
        if (plate.karma > 0) {
            const k = Math.min(255, Math.max(plate.karma, Math.trunc(plate.karma / 16) + 100));

            return (NWindowStyle.RED_COLOR | (255 - k) << 8 | (255 - k)) >>> 0;
        }

        if (this.isNameFlagged(plate)) return NWindowStyle.MAGENTA_COLOR;
        if (!plate.isNpc && plate.nameColor !== 0xffffffff) return (0xff000000 | plate.nameColor) >>> 0;
        if (plate.recommendations >= 1 && plate.recommendations <= 255) return (NWindowStyle.BLUE_COLOR | (255 - plate.recommendations) << 16 | (255 - this.getRecommendationShade(plate.recommendations)) << 8) >>> 0;

        return NWindowStyle.WHITE_COLOR;
    }

    public showWorld() {
        const game = this.manNetwork.getGameClient(), isReplay = !!game?.isPlayingReplay();
        const showConsole = !isReplay || game.useChatData();

        this.layer.consoleRoot.hidden = !showConsole;
        void this.layer.loadTextures(NCCoolTimeIcon.getTextures(), NCCoolTimeIcon.getFinishTextures().map(path => [path, NCCoolTimeIcon.FINISH_COLOR]), true, 1024);
        void this.manNetwork.getParent().getComponent("asset").loadSound("ItemSound.cooltime_end");
        this.show("world");
        this.messageWnd.hide();
        this.dialogBox.hide();
        this.yesNoDialogBox.hide();

        this.prepareWorld();
        this.radarBoardWnd.setVisible(showConsole && this.windowGroup === WindowGroup_T.Game);
        if (!showConsole || this.windowGroup !== WindowGroup_T.Game) return;

        this.gmSnoopManager.setVisible(true);
        this.menuWnd.setVisible(!isReplay);
        this.playerStatusWnd.setVisible(!isReplay);
        this.abnormalStatusWnd.setVisible(true);
        this.shortCutWnd.setVisible(!isReplay);
        this.chatWnd.setVisible(true);
        if (isReplay) this.targetStatusWnd.setVisible(false);
    }

    public setHUDVisible(isVisible: boolean) { // NCConsole HUD wrapper 0x1006d9d0.
        this.requestHUDVisible(isVisible);
        if (isVisible) return;

        this.loginWnd.setVisible(false);
        this.messageWnd.hide();
        this.optionWnd.setVisible(false);
        this.warningDialogBox.hide();
        this.godDialogBox.hide();
    }

    public requestHUDVisible(isVisible: boolean) { // NCConsole HUD request 0x1005b640.
        if (this.privateShopWnd.isVisible()) {
            if (this.privateShopWnd.isOwnMode()) this.manNetwork.quitPrivateStoreSell();
            this.privateShopWnd.reset();
        }
        if (this.privateBuyWnd.isVisible()) {
            if (this.privateBuyWnd.isOwnMode()) this.manNetwork.quitPrivateStoreBuy();
            this.privateBuyWnd.reset();
        }
        if (this.recipeShopWnd.isVisible()) {
            this.manNetwork.quitRecipeShopManage();
            this.recipeShopWnd.reset();
        }
        if (this.tradeWnd.isVisible()) this.manNetwork.confirmTrade(false);
        this.leaveHUDPartyRoom();
        this.optionWnd.setVisible(false);
        this.petitionWnd.setVisible(false);

        if (this.layer.consoleRoot.hidden === !isVisible) return;
        if (isVisible) this.showHUD();
        else this.hide();
    }

    protected leaveHUDPartyRoom() { if (this.partyRoomWnd.isVisible()) this.partyRoomWnd.terminate(); }

    protected resetHUDTarget() { this.targetStatusWnd.setVisible(false); }

    protected resetHUDDialogs() {
        const modals = this.layer.getModalWindows();

        for (const dialog of [this.dialogBox, this.yesNoDialogBox])
            if (!modals.includes(dialog.element)) dialog.hide();
    }

    protected showConsoleWindows() {
        let wnd = this.layer.getNextWindow(this.layer.consoleRoot);

        while (wnd) {
            if (wnd === this.messengerWnd.element || wnd === this.messengerWnd.folded) this.setGroupWindowVisible(wnd, false);
            else if (!this.messengerWnd.setChildVisible(wnd, false)) this.setGroupWindowVisible(wnd, true);
            wnd = this.layer.getNextWindow(this.layer.consoleRoot, wnd);
        }
    }

    public showHUD() { // NCConsole::Show 0x1005c530.
        this.layer.consoleRoot.hidden = false;
        this.showConsoleWindows();
        for (const owner of [this.siegeInfoWnd, this.deliverWnd, this.selectDeliverWnd, this.gmPetitionWnd, this.petitionWnd, this.mainWnd, this.ssqMainBoard, this.communityWnd, this.macroWnd, this.pluginsWnd]) this.setGroupWindowVisible(owner.element, false);
        this.macroWnd.setInfoVisible(false);
        this.macroWnd.setEditorVisible(false);
        this.helpWnd.setVisible(false);
        this.shortCutWnd.setVisible(true);
        this.chatWnd.setVisible(true);
        this.inventoryWnd.setVisible(false);
        this.resetHUDTarget();
        this.playerStatusWnd.setVisible(true);
        this.resetHUDDialogs();
        this.menuWnd.setVisible(true);

        for (const owner of [this.systemMenuWnd, this.storeWnd, this.shopWnd, this.previewShopWnd, this.vipShopWnd, this.tradeWnd, this.npcHtmlViewer, this.npcItemHtmlViewer, this.trainWnd, this.matchWnd, this.partyRoomMakingWnd, this.partyRoomWnd, this.mapWnd, this.tutorialViewerWnd]) this.setGroupWindowVisible(owner.element, false);
        this.radarBoardWnd.setVisible(true);
        this.petWnd.setVisible(false);
        this.summonedWnd.setVisible(false);
        for (const owner of [this.recipeBookWnd, this.recipeTreeWnd, this.recipeManufactureWnd, this.recipeShopWnd, this.recipeBuyListWnd, this.recipeBuyManufactureWnd, this.hennaListWnd, this.hennaInfoWnd, this.gmWnd, this.gmInventoryWnd, this.gmSkillWnd, this.gmDetailWnd, this.gmQuestWnd, this.gmStoreWnd, this.gmClanWnd, this.privateShopWnd, this.privateBuyWnd, this.optionWnd, this.petitionBeginWnd, this.calcWnd, this.pledgePowerWnd, this.townMapWnd, this.manorShopWnd, this.zoneTitleWnd, this.xmasSealWnd, this.manorInfoWnd, this.manorSeedSettingWnd, this.manorCropSettingWnd, this.manorCropSellWnd, this.manorCropSellWnd.changeWnd, this.manorSeedSettingWnd.changeWnd, this.manorCropSettingWnd.changeWnd, this.questListInfoWnd, this.commandInfoWnd, this.heroTowerWnd, this.olympiadTargetWnd, this.olympiadControlWnd, this.tutorialBtn, this.questBtn, this.mailBtn, this.itemEnchantWnd, ...(this.broadcastGMWnd ? [this.broadcastGMWnd] : []), this.broadcastObserverWnd]) this.setGroupWindowVisible(owner.element, false);
        for (let i = 0; i < 2; i++) {
            this.olympiadPlayerWnds[i].setVisible(false);
            this.olympiadAbnormalWnds[i].setVisible(false);
        }

        this.abnormalStatusWnd.setVisible(this.abnormalStatusWnd.hasEffects());
        if (!this.partyWnd.getCount()) this.partyWnd.setVisible(false);
        const controller = this.manNetwork.getParent().getComponent("asset").playerController;

        if (controller && !this.manNetwork.movement.isObserving()) this.observerWnd.setVisible(false);
        this.restartMenuWnd.setVisible(this.restartMenuWnd.getIsActive());
        if (this.commandInfoWnd.getIsInChannel()) this.commandInfoWnd.setVisible(true);
    }

    public hide() { // NCConsole::Hide 0x100471a0 -> CWnd::Hide 0x10035ab0.
        this.layer.consoleRoot.hidden = true;
        let wnd = this.layer.getNextWindow(this.layer.consoleRoot);

        while (wnd) {
            this.setGroupWindowVisible(wnd, false);
            wnd = this.layer.getNextWindow(this.layer.consoleRoot, wnd);
        }
        this.radarBoardWnd.setVisible(false);
    }

    protected getItemHtmlViewer() { return this.npcItemHtmlViewer; }

    public showNpcHtml(html: string, type: number) {
        if (type === 0) {
            for (const wnd of [this.shopWnd, this.vipShopWnd, this.manorShopWnd, this.previewShopWnd, this.storeWnd, this.deliverWnd, this.selectDeliverWnd]) wnd.setVisible(false);
        }
        this.nwindow.playWindowSound();
        if (type === 0) void this.npcHtmlViewer.showPacket(html, this.nwindow.getSysString(SysString_T.Chat));
        else if (type > 0) {
            void this.getItemHtmlViewer().showPacket(html, this.strings.itemNames[type]);
        }
    }

    public showTutorialHtml(html: string) { void this.tutorialViewerWnd.show(html); }
    public hideTutorialHtml() { this.tutorialViewerWnd.hide(); }
    public showTutorialQuestionMark(id: number) { this.tutorialBtn.show(id, ...this.getEffectButtonAnchor()); }
    protected getEffectButtonAnchor(): [number, number] { return [parseInt(this.chatWnd.element.style.top) - (this.options.game.systemMsgWnd ? 130 : 0), 0]; } // C4 0x1005cf40
    public showQuestArrived(id: number) { this.questBtn.show(id, ...this.getEffectButtonAnchor()); } // C4 0x10067870
    public showMailArrived() { this.mailBtn.show(0, ...this.getEffectButtonAnchor()); } // C4 0x1006a0f0

    protected openQuest(id: number) { // C4 0x100028c4: the tab toggles like Alt+U.
        this.toggleSkillTab("quest");
        (this.mainWnd.questWnd as NCQuestWnd).selectQuest(id);
    }

    public setReplayRecording(visible: boolean) { this.recordMark.setVisible(visible && this.screen === "world"); }

    public tick(deltaTime: number) {
        if (!this.communityWnd) return;

        this.abnormalStatusWnd.tick(deltaTime / 1000);
        for (const wnd of this.olympiadAbnormalWnds) wnd.tick(deltaTime / 1000);

        const deltaSeconds = deltaTime / 1000;

        this.chatWnd.setLoadingAssets(this.screen === "world" ? this.manNetwork.getParent().getComponent("asset").getPendingAssetCount() : 0);
        if (this.screen === "world") {
            this.zoneTitleWnd.updateZone(deltaSeconds, this.manRender.player.position, this.options.game.showZoneTitle);
            this.zoneTitleWnd.tick(deltaSeconds);
        }

        this.summonedStatusWnd.tick(deltaTime);
        this.matchWnd.tick(deltaTime);
        this.petitionWnd.tick(deltaTime);
        this.broadcastObserverWnd.tick();
        this.eventMatchMessageWnd.tick();
        this.partyRoomWnd.tick(deltaTime);
        this.optionWnd.updatePartyLootControl();
        this.commandInfoWnd.tick(deltaTime);
        this.fishViewportWnd.tick(deltaTime / 1000);

        this.recordMark.update(performance.now() / 1000, this.manNetwork.getReplayRecordingTime());
        this.communityWnd.viewer.tick(deltaSeconds);
        this.npcHtmlViewer.tick(deltaSeconds);
        this.tutorialViewerWnd.tick(deltaSeconds);
        for (const button of [this.tutorialBtn, this.questBtn, this.mailBtn]) {
            if (!button.isVisible()) continue;
            button.setAnchor(...this.getEffectButtonAnchor());
            button.tick(deltaTime);
        }
        this.npcItemHtmlViewer.tick(deltaSeconds);
        this.helpWnd.tick(deltaSeconds);
        this.petitionBeginWnd.tick(deltaSeconds);
        this.petitionFeedBackWnd.tick(deltaSeconds);
        this.loginServerWnd.serverInfo?.viewer.tick(deltaSeconds);
    }
    public setBoard(part: GamePackets.ShowBoardPart_T) {
        if (part.show) void this.communityWnd.setBoard(part.actions, part.content);
        else this.communityWnd.hide();
    }

    public hasNameplate(actor: BaseActor): boolean { return this.nameplates.get(actor)?.visible === true; }

    protected formatPickupCount(count: number) { return count.toLocaleString("en-US"); }

    protected getRideNameOffset(type: number): number { return type === GamePackets.MountType_T.STRIDER ? 8 : type === GamePackets.MountType_T.WYVERN ? 28 : 0; }

    protected getTitleColor(plate: Nameplate_T): number { // DrawTargetName 0x1051e746: nonzero NPC colour overrides green; summons blue, players cyan.
        if (plate.isNpc) return plate.isSummon ? NWindowStyle.SUMMON_TITLE_COLOR : plate.titleColor || NWindowStyle.NPC_TITLE_COLOR;

        return NWindowStyle.CHARACTER_TITLE_COLOR;
    }

    protected getPlateText(plate: Nameplate_T): PlateText_T { // C4 0x1051e82d
        if (plate.isLookingForParty) return { title: this.nwindow.getSysString(SysString_T.LookingForParty), titleColor: NWindowStyle.YELLOW_COLOR, notice: "" };

        return { title: plate.title, titleColor: this.getTitleColor(plate), notice: "" };
    }

    protected getBalloonRise(hasTitle: boolean): number { return hasTitle ? 35 : 25; } // FDynamicActor::DrawChat 0x106183c6..0x10618516

    protected getBalloonStoreType(type: GamePackets.PrivateStoreType_T): GamePackets.PrivateStoreType_T { return type; }

    public isMatchNameHidden(objectId: number) { return this.broadcastObserverWnd.isNameHidden(objectId); }

    protected placeTeamIcons() {
        const { camera, renderer } = this.manRender, pixels = Math.max(1, Math.floor(renderer.getPixelRatio()));
        const width = renderer.domElement.width / pixels, height = renderer.domElement.height / pixels;

        this.broadcastObserverWnd.placeTeamIcons(objectId => {
            const nameplate = this.nameplates.get(this.manNetwork.actors.objects.get(objectId)?.actor);

            if (!nameplate?.visible) return null;

            tmpNameplateAnchor.copy(nameplate.position).project(camera);

            return { x: Math.round((tmpNameplateAnchor.x + 1) * 0.5 * width), y: Math.round((1 - tmpNameplateAnchor.y) * 0.5 * height) };
        });
    }

    public updateNameplates() {
        this.drawNameplates();
        if (this.broadcastObserverWnd) this.placeTeamIcons();
    }

    protected drawNameplates() { // FDynamicActor::Render anchor (cylinder top) and DrawTargetName 0x1051d780 layout, LargeFont.
        if (this.pickupLabel) {
            this.pickupLabel.visible = false;
            if (this.screen !== "world") {
                this.pickupLabel.dispose();
                this.pickupLabel = null;
            }
        }
        for (const [actor, nameplate] of this.nameplates) {
            nameplate.visible = false;
            if (actor.parent && this.screen === "world") continue;

            nameplate.dispose();
            this.nameplates.delete(actor);
        }
        for (const [actor, balloon] of this.balloons) {
            balloon.visible = false;
            if (actor.parent && this.screen === "world") continue;

            balloon.dispose();
            this.balloons.delete(actor);
        }
        if (this.screen !== "world") return;

        const camera = this.manRender.camera, canvas = this.nwindow.canvas, renderer = this.manRender.renderer;
        const pixels = Math.max(1, Math.floor(renderer.getPixelRatio()));
        const width = renderer.domElement.width / pixels, height = renderer.domElement.height / pixels;
        const scale = 2 / (height * camera.projectionMatrix.elements[5]);

        this.manRender.overHeadAlarm.setSize(width, height);

        const pickup = this.manRender.getParent().getComponent("input").getMousePickup();
        const itemName = pickup && this.strings.itemNames[pickup.itemId];

        if (pickup && pickup.parent && pickup.visible && itemName) {
            pickup.getNamePosition(tmpNameplateAnchor).project(camera);
            if (tmpNameplateAnchor.z >= -1 && tmpNameplateAnchor.z < 1 && Math.abs(tmpNameplateAnchor.x) <= 1 && Math.abs(tmpNameplateAnchor.y) <= 1) {
                if (!this.pickupLabel) {
                    this.pickupLabel = new GroundItemLabel();
                    this.manRender.nameplateScene.add(this.pickupLabel);
                }
                const label = this.pickupLabel;

                label.setLabel(canvas, pickup.stackable ? `${itemName}(${this.formatPickupCount(pickup.count)})` : itemName, this.pickupLabelColor);
                tmpNameplateAnchor.x = Math.trunc((tmpNameplateAnchor.x + 1) * 0.5 * width) / width * 2 - 1;
                tmpNameplateAnchor.y = 1 - Math.trunc((1 - tmpNameplateAnchor.y) * 0.5 * height) / height * 2;
                label.position.copy(tmpNameplateAnchor.unproject(camera));
                label.scale.set(label.width * scale, label.height * scale, 1);
                label.visible = true;
            }
        }

        if (this.manRender.getParent().getComponent("input").isNameHidden()) return; // FDynamicActor::Render 0x8f10ef, DrawChat 0x8e838f

        const plates = this.manNetwork.getNameplates(), player = this.manRender.player;
        if (plates.length > 24) plates.sort((a, b) => a.actor.position.distanceToSquared(player.position) - b.actor.position.distanceToSquared(player.position));
        let nameCount = 0;

        for (const plate of plates) {
            const collisionHeight = plate.actor.getCollisionHeight();
            const mesh = plate.actor.getComponent<any>("animation").getMeshes()[0];
            const meshScale = mesh ? mesh.meshScale.x : 1;

            plate.actor.getWorldPosition(tmpNameplateAnchor);
            const prePivot = plate.actor.getUnrealScriptProperty("PrePivot") as number[];

            if (prePivot) {
                tmpNameplateAnchor.x += prePivot[0];
                tmpNameplateAnchor.y += prePivot[1];
                tmpNameplateAnchor.z += prePivot[2];
            }
            tmpNameplateAnchor.z += collisionHeight * 2 * meshScale - (plate.isDead ? 2 * collisionHeight * 0.65 : plate.isSitting ? 2 * collisionHeight * (plate.isChairSitting ? 0.2 : 0.6) : 0); // FDynamicActor::Render 0x10620f34..0x1062109c.
            if (plate.abnormalState & GamePackets.AbnormalEffect_T.ABNORMAL_EFFECT_BIG_HEAD && plate.actor.getUnrealScriptProperty("DrawType") !== EDrawType_T.DT_Custom && mesh && mesh.skeleton && mesh.skeleton.matchRefBone(plate.actor.getUnrealScriptProperty("HeadBone")) >= 0) {
                const bigHeadMesh = plate.actor.ridePawn ? plate.actor.ridePawn.getComponent<any>("animation").getMeshes()[0] : mesh;
                const box = bigHeadMesh.geometry.boundingBox;

                tmpNameplateAnchor.z += (box.max.z - box.min.z) * 0.5; // FDynamicActor::Render 0x10620f61..0x10621025; USkeletalMesh::GetRenderBoundingBox 0x1066f950.
            }
            if (plate.actor.ridePawn) tmpNameplateAnchor.z += this.getRideNameOffset(plate.actor.rideType); // 0x1062109f..0x106210cb.
            tmpNameplateAnchor.z += Number(plate.actor.getUnrealScriptProperty("NameOffset")) + (plate.isDead ? Number(plate.actor.getUnrealScriptProperty("DeadNameOffset")) : 0); // FDynamicActor::Render 0x10621096 / 0x106210ce.
            tmpBalloonAnchor.copy(tmpNameplateAnchor);
            tmpNameplateAnchor.project(camera);

            if (tmpNameplateAnchor.z < -1 || tmpNameplateAnchor.z >= 1 || Math.abs(tmpNameplateAnchor.x) > 1 || Math.abs(tmpNameplateAnchor.y) > 1) continue;

            const sx = Math.trunc((tmpNameplateAnchor.x + 1) * 0.5 * width), sy = Math.trunc((1 - tmpNameplateAnchor.y) * 0.5 * height);
            const game = this.options.game;
            const priority = plate.isTarget || plate.isMouseTarget || plate.isSelf;
            const showName = plate.isTarget || plate.isMouseTarget || (plate.isNpc ? !plate.isAttackable || game.npcName : plate.isSelf ? game.myName : game.groupName && (plate.isPartyMember && game.partyMemberName || plate.isPledgeMember && game.pledgeMemberName || !plate.isPartyMember && !plate.isPledgeMember && game.otherPCName)); // UCanvas::DrawTargetName 0x7eda0f..0x7edac6, 0x7ee49b..0x7ee4b2.

            if (showName && (priority || nameCount < 24)) {
                if (!priority) nameCount++;
                let nameplate = this.nameplates.get(plate.actor);

                if (!nameplate) {
                    nameplate = new Nameplate();
                    nameplate.material.depthWrite = true; // L2.elf_hair.trace 6001532/7000816: alpha > 0, ZWrite on.
                    nameplate.material.alphaTest = 1 / 255;
                    this.nameplates.set(plate.actor, nameplate);
                    this.manRender.nameplateScene.add(nameplate);
                }
                const marks = getRelationMarks(plate), text = this.getPlateText(plate);
                const bracket = plate.isTarget ? TEX_TARGET_BRACKET : plate.isMouseTarget ? TEX_MOUSE_TARGET_BRACKET : null;

                nameplate.update(
                    canvas,
                    plate.name,
                    text.title,
                    this.getNameColor(plate),
                    text.titleColor,
                    bracket && canvas.hasTexture(bracket) ? bracket : null,
                    this.getCachedCrest(plate.clanCrestId),
                    this.getCachedCrest(plate.allyCrestId),
                    marks && marks.every(path => canvas.hasTexture(path)) ? marks : null,
                    text.notice
                );
                tmpNameplateAnchor.x = sx / width * 2 - 1;
                tmpNameplateAnchor.y = 1 - sy / height * 2;
                nameplate.position.copy(tmpNameplateAnchor.unproject(camera));
                nameplate.scale.set(nameplate.width * scale, nameplate.height * scale, 1);
                nameplate.visible = true;
                if (plate.questMarkType >= 0) {
                    tmpAlarmPosition.copy(plate.actor.position);
                    tmpAlarmPosition.z += 50;
                    tmpAlarmDelta.subVectors(tmpAlarmPosition, camera.position);
                    const hit = this.manRender.getPhysicsManager().singleLineCheck({ location: camera.position, delta: tmpAlarmDelta, extent: tmpAlarmExtent, sourceActor: player, sourceIsPlayer: true, sourceProfile: player.getCollisionProfile(), ignorePawns: true, traceWorld: true });

                    if (!hit) {
                        tmpAlarmPosition.project(camera);
                        tmpAlarmPosition.x = tmpAlarmPosition.x * 0.5 + 0.5;
                        tmpAlarmPosition.y = tmpAlarmPosition.y * 0.5 + 0.5;
                        if (!camera.reversedDepth) tmpAlarmPosition.z = tmpAlarmPosition.z * 0.5 + 0.5;
                        this.manRender.overHeadAlarm.add(sx, sy - canvas.getLineHeight(NAMEPLATE_FONT) * (plate.title ? 2 : 1) - 34, tmpAlarmDelta.length(), tmpAlarmPosition);
                    }
                }
            }

            const storeType = this.getBalloonStoreType(plate.privateStoreType), store = plate.isSitting ? storeBalloons[storeType] : null, isChat = arrChatStoreTypes.includes(storeType);
            const text = store ? (plate.storeMessage ? `${this.nwindow.getSysString(store[0])}\n${plate.storeMessage}` : this.nwindow.getSysString(store[0])) : isChat ? plate.chatMessage : null;

            if (!text || !plate.isChatRange || !CHAT_BALLOON_TEXTURES.every(path => canvas.hasTexture(path))) continue;

            tmpBalloonUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
            tmpBalloonAnchor.addScaledVector(tmpBalloonUp, Math.trunc(tmpBalloonAnchor.distanceTo(camera.position)) / 1000 * this.getBalloonRise(!!plate.title)).project(camera);

            if (tmpBalloonAnchor.z < -1 || tmpBalloonAnchor.z >= 1 || Math.abs(tmpBalloonAnchor.x) > 1 || Math.abs(tmpBalloonAnchor.y) > 1) continue;

            let balloon = this.balloons.get(plate.actor);

            if (!balloon) {
                balloon = new ChatBalloon();
                this.balloons.set(plate.actor, balloon);
                this.manRender.nameplateScene.add(balloon);
            }

            const matchColors = !isChat && plate.matchedStoreType === plate.privateStoreType ? storeMatchColors[plate.privateStoreType] : null;

            balloon.setText(canvas, text, isChat ? NWindowStyle.WHITE_COLOR : matchColors ? matchColors[1] : store[1], isChat, matchColors ? matchColors[0] : 0);
            tmpBalloonAnchor.x = Math.trunc((tmpBalloonAnchor.x + 1) * 0.5 * width) / width * 2 - 1;
            tmpBalloonAnchor.y = 1 - Math.trunc((1 - tmpBalloonAnchor.y) * 0.5 * height) / height * 2;
            balloon.position.copy(tmpBalloonAnchor.unproject(camera)).lerp(camera.position, 1e-4); // FDynamicActor::Render 0x106215e6 draws it after the name of the same actor
            balloon.scale.set(balloon.width * scale, balloon.height * scale, 1);
            balloon.visible = true;
        }
    }

    public setRegenStatus(count: number, period: number, tick: number) { this.playerStatusWnd.setRegenStatus(count, period, tick); }

    public setupGauge(color: GamePackets.GaugeColor_T, remaining: number, maximum: number) {
        if (!arrGaugeTextures[color]) throw new Error(`Unknown gauge color '${color}'.`);

        if (remaining <= 0 || maximum <= 0) this.gauges.delete(color);
        else this.gauges.set(color, { remaining, maximum, startedAt: this.manNetwork.getParent().getCurrentTime() });

        this.updateGaugeOverlay();
    }

    protected updateGaugeOverlay() { // the overlay repaints every window each frame, so it is only installed while a gauge runs
        this.nwindow.overlayPaint = this.gauges.size > 0 ? canvas => { if (this.screen === "world") this.paintGauges(canvas); } : null;
        this.nwindow.invalidate();
    }

    protected hasGaugeTextures(canvas: NWindowCanvas): boolean { return arrGaugeBack.every(path => canvas.getTexture(path)); }

    protected drawGauge(canvas: NWindowCanvas, color: GamePackets.GaugeColor_T, x: number, y: number, fill: number): boolean {
        const [left, middle, right] = arrGaugeBack.map(path => canvas.getTexture(path)), texture = canvas.getTexture(arrGaugeTextures[color]);

        if (!texture) return false;

        // UCanvas::DrawDepthBar 0x7f9f26..0x7fa23d: 96x2 fill and three background pieces.
        canvas.drawTile(x - 1, y - 1, left.width, 4, 0, 0, left.width, left.height, arrGaugeBack[0], 128);
        canvas.drawTile(x - 1 + left.width, y - 1, 98 - left.width - right.width, 4, 0, 0, middle.width, middle.height, arrGaugeBack[1], 128);
        canvas.drawTile(x + 97 - right.width, y - 1, right.width, 4, 0, 0, right.width, right.height, arrGaugeBack[2], 128);
        canvas.drawTile(x, y, fill, 2, 0, 0, texture.width, texture.height, arrGaugeTextures[color], 128);

        return true;
    }

    protected stepGauge(anchor: Vector3, down: Vector3, distance: number) { anchor.add(down.multiplyScalar(distance)); }

    protected paintGauges(canvas: NWindowCanvas) {
        if (this.gauges.size === 0) return;

        const camera = this.manRender.camera, player = this.manRender.player;
        const now = this.manNetwork.getParent().getCurrentTime();

        if (!this.hasGaugeTextures(canvas)) return;

        tmpGaugeAnchor.copy(player.position);
        tmpGaugeAnchor.z += player.getCollisionHeight() * 2;
        const distance = Math.trunc(tmpGaugeAnchor.distanceTo(camera.position)) / 1000;

        tmpGaugeDown.set(0, -1, 0).applyQuaternion(camera.quaternion);
        tmpGaugeAnchor.addScaledVector(tmpGaugeDown, distance * 6); // FDynamicActor::Render 0x8f1329..0x8f138b.

        for (const color of arrGaugeOrder) {
            const gauge = this.gauges.get(color);

            if (!gauge) continue;
            const remaining = gauge.remaining - (now - gauge.startedAt);

            if (remaining <= 0) {
                this.gauges.delete(color);
                continue;
            }

            tmpGaugePosition.copy(tmpGaugeAnchor).project(camera);

            if (tmpGaugePosition.z >= 1 || Math.abs(tmpGaugePosition.x) > 1 || Math.abs(tmpGaugePosition.y) > 1) continue;

            const x = (tmpGaugePosition.x + 1) * 0.5 * canvas.width - 44, y = (1 - tmpGaugePosition.y) * 0.5 * canvas.height;
            const fill = Math.trunc(96 * remaining / gauge.maximum);

            if (this.drawGauge(canvas, color, x, y, fill) && (color === GamePackets.GaugeColor_T.CYAN || color === GamePackets.GaugeColor_T.RED)) this.stepGauge(tmpGaugeAnchor, tmpGaugeDown, distance * 3);
        }

        if (this.gauges.size === 0) this.updateGaugeOverlay();
    }

    public hideWorld() {
        this.radarBoardWnd.setVisible(false);
        this.replayLogoWnd.setVisible(false);
        this.recordMark.setVisible(false);
        this.zoneTitleWnd.clear();
        this.dialogBox.hide();
        this.yesNoDialogBox.hide();
        this.gauges.clear();
        this.updateGaugeOverlay();
        this.skillCoolTimes.clear();
        this.setAbnormalStatus([]);
        this.abnormalStatusWnd.setSecondaryEffects([]);
        this.abnormalStatusWnd.setShortEffect(null);
        this.abnormalStatusWnd.setVisible(false);
        this.npcHtmlViewer.hide();
        this.tutorialViewerWnd.hide();
        for (const button of [this.tutorialBtn, this.questBtn, this.mailBtn]) button.hide();
        this.npcItemHtmlViewer.hide();
        this.communityWnd.hide();
        this.helpWnd.hide();
        this.petitionBeginWnd.reset();
        this.petitionBeginWnd.setVisible(false);
        this.petitionWnd.reset();
        this.petitionWnd.setVisible(false);
        this.petitionFeedBackWnd.setVisible(false);
        this.gmSnoopWnds.forEach(window => { window.setVisible(false); window.reset(); });
        this.gmPetitionWnd.setVisible(false);
        this.gmPetitionWnd.reset();
        this.inventoryWnd.setVisible(false);
        this.petWnd.setVisible(false);
        this.summonedWnd.setVisible(false);
        this.petStatusWnd.setVisible(false);
        this.summonedStatusWnd.setVisible(false);
        this.summonedStatusWnd.resetGauge();
        this.pledgePowerWnd.setVisible(false);
        this.tradeWnd.reset();
        this.tradeWnd.setVisible(false);
        this.shopWnd.setVisible(false);
        this.manorShopWnd.setVisible(false);
        this.recipeBookWnd.setVisible(false);
        this.recipeManufactureWnd.setVisible(false);
        this.recipeTreeWnd.setVisible(false);
        this.recipeShopWnd.setVisible(false);
        this.recipeBuyListWnd.setVisible(false);
        this.recipeBuyManufactureWnd.setVisible(false);
        this.hennaListWnd.setVisible(false);
        this.hennaInfoWnd.setVisible(false);
        this.ssqMainBoard.setVisible(false);
        this.itemEnchantWnd.setVisible(false);
        this.matchWnd.setVisible(false);
        this.partyRoomMakingWnd.setVisible(false);
        this.partyRoomWnd.setVisible(false);
        this.trainWnd.setVisible(false);
        this.privateShopWnd.setVisible(false);
        this.privateBuyWnd.setVisible(false);
        this.vipShopWnd.setVisible(false);
        this.previewShopWnd.setVisible(false);
        this.storeWnd.setVisible(false);
        this.gmSkillWnd.setVisible(false);
        this.gmInventoryWnd.setVisible(false);
        this.gmStoreWnd.setVisible(false);
        this.gmQuestWnd.setVisible(false);
        this.gmDetailWnd.setVisible(false);
        this.heroTowerWnd.setVisible(false);
        this.fishViewportWnd.setVisible(false);
        this.commandInfoWnd.setVisible(false);
        this.gmClanWnd.setVisible(false);
        this.gmWnd.setVisible(false);
        this.gmDetailClan = null;
        this.olympiadControlWnd.setVisible(false);
        this.broadcastObserverWnd.setVisible(false);
        this.eventMatchMessageWnd.hide();
        this.broadcastGMWnd?.setVisible(false);
        this.broadcastCommandWnd?.setVisible(false);
        this.observerWnd.setVisible(false);
        this.isOlympiadObserver = false;
        this.windowGroup = WindowGroup_T.Game;
        if (this.savedLandmarkEnabled !== null) this.manRender.player.getComponent<LandmarkComponent>("landmark").isEnabled = this.savedLandmarkEnabled;
        this.savedLandmarkEnabled = null;
        for (const saved of this.savedWindowGroups) saved.length = 0;
        this.resetOlympiadMatch();
        for (const wnd of [...this.olympiadPlayerWnds, ...this.olympiadAbnormalWnds, this.olympiadTargetWnd]) wnd.setVisible(false);
        this.deliverWnd.setVisible(false);
        this.selectDeliverWnd.setVisible(false);
        this.menuWnd.setVisible(false);
        this.mainWnd.setVisible(false);
        this.mapWnd.setVisible(false);
        this.townMapWnd.setVisible(false);
        this.systemMenuWnd.setVisible(false);
        this.optionWnd.setVisible(false);
        this.macroWnd.hide();
        this.pluginsWnd.setVisible(false);
        this.playerStatusWnd.setVisible(false);
        this.partyWnd.deleteAll();
        this.calcWnd.setVisible(false);
        this.questListInfoWnd.setVisible(false);
        this.siegeInfoWnd.setVisible(false);
        this.manorInfoWnd.setVisible(false);
        this.manorSeedSettingWnd.setVisible(false);
        this.manorCropSettingWnd.setVisible(false);
        this.manorCropSellWnd.setVisible(false);
        this.manorCropSellWnd.changeWnd.setVisible(false);
        this.manorSeedSettingWnd.changeWnd.setVisible(false);
        this.manorCropSettingWnd.changeWnd.setVisible(false);
        this.xmasSealWnd.setVisible(false);
        this.shortCutWnd.setVisible(false);
        this.chatWnd.setVisible(false);
        this.chatWnd.setPledgeChat(0, 0);
        this.chatWnd.clear();
        this.messengerWnd.reset();
        this.chatFilterWnd.setVisible(false);
        this.hideDeath();
        this.targetStatusWnd.setTarget(null);
    }

    public showSSQStatus(status: GamePackets.SSQStatus_T) { this.ssqMainBoard.show(status); }

    protected getActiveSkills(effects: GamePackets.AbnormalStatus_T[]) {
        return new Set(effects.filter(effect => this.strings.skillInfos[`${effect.id}:${effect.level}`]?.isToggle).map(effect => `${effect.id}:${effect.level}`));
    }

    protected getToggleKey(id: number, level: number, _isToggle: boolean) { return `${id}:${level}`; }

    protected getVisibleEffects(effects: GamePackets.AbnormalStatus_T[]) { return effects.slice(0, 31); }

    public setAbnormalStatus(effects: GamePackets.AbnormalStatus_T[]) {
        const visible = this.getVisibleEffects(effects);
        const active = this.getActiveSkills(effects);

        this.shortCutWnd.setActiveSkills(active);
        this.skillWnd.setActiveSkills(active);
        this.abnormalStatusWnd.setEffects(visible);
        this.showAbnormalStatus();
    }

    protected showAbnormalStatus() { // C4 0x10115af2, 0x10115cf8, 0x10117a9b show the window again with the first effect.
        if (this.windowGroup === WindowGroup_T.Game && this.abnormalStatusWnd.hasEffects()) this.abnormalStatusWnd.setVisible(true);
    }

    public setSecondaryAbnormalStatus(effects: GamePackets.AbnormalStatus_T[]) {
        this.abnormalStatusWnd.setSecondaryEffects(effects);
        this.showAbnormalStatus();
    }

    public setShortBuff(effect: GamePackets.AbnormalStatus_T) {
        const skill = this.strings.skillInfos[`${effect.id}:${effect.level}`];

        this.abnormalStatusWnd.setShortEffect(skill && skill.name && skill.name.charCodeAt(0) !== 0 ? effect : null);
        this.showAbnormalStatus();
    }

    public setSkillCoolTime(id: number, duration: number, remaining: number) {
        if (duration < 0 || remaining < 0 || remaining > duration) throw new Error(`Invalid skill reuse time ${duration}/${remaining}.`);

        if (remaining === 0) this.skillCoolTimes.delete(id);
        else this.skillCoolTimes.set(id, new NCCoolTimeIcon(duration, remaining, this.manNetwork.getParent().getCurrentTime()));
    }

    protected updateCoolTimes(now: number) {
        for (const [key, coolTime] of this.skillCoolTimes) {
            const wasFinishing = coolTime.isFinishing;

            coolTime.update(now);
            if (coolTime.isExpired) this.skillCoolTimes.delete(key);
            if (wasFinishing || !coolTime.isFinishing || !coolTime.texture) continue;

            if (this.shortCutWnd.hasCoolTime(key) || this.skillWnd && this.skillWnd.hasCoolTime(coolTime))
                void this.manNetwork.getParent().getComponent("audio").playInterfaceSound("ItemSound.cooltime_end"); // NCShortCutWnd 0x10106d2d, NCSkillItemWnd 0x100adb4d.
        }
    }

    public render() {
        const now = this.manNetwork.getParent().getCurrentTime();

        this.updateCoolTimes(now);
        if (this.skillWnd) this.skillWnd.renderCoolTimes();
        if (this.shortCutWnd) this.shortCutWnd.renderCoolTimes();

        if (this.mapWnd && this.mapWnd.isVisible()) {
            const position = this.manRender.player.position;

            if (this.manNetwork.community.partyMembers.size)
                this.setMapPartyMembers(this.manNetwork.community.partyMembers, this.manNetwork.community.partyPositions, this.manNetwork.actors.userId);
            this.mapWnd.setPosition(position.x, position.y, false, position.z);
            this.manRender.camera.getWorldDirection(tmpMapDirection);
            this.mapWnd.setFacing(Math.atan2(tmpMapDirection.y, tmpMapDirection.x));
            this.mapWnd.setTime(this.manRender.getEnvironment().getTimeOfDay());
        }
        this.nwindow.render();
    }

    public setStatus(info: GamePackets.UserInfo_T) {
        const previous = this.statusInfo;

        this.statusInfo = info;
        this.chatWnd.setPledgeChat(info.clanId, info.allyId);
        this.messengerWnd.setPlayerName(info.name);
        this.mapWnd.setPlayerName(info.name);
        this.optionWnd.updateGMControls();
        this.trainWnd.setStatus(info);
        this.mainWnd.actionWnd.setClass(info.classId);
        this.playerStatusWnd.setStatus(info);
        if (this.recipeManufactureWnd.isVisible()) this.recipeManufactureWnd.setMp(info.curMp, info.maxMp);
        this.mainWnd.detailStatusWnd.setStatus(info);
        this.mainWnd.clanWnd.setStatus(info);
        this.gmClanWnd.setStatus(info);
        this.gmWnd.setPlayerName(info.name);
        this.inventoryWnd.setWeight(info.curLoad, info.maxLoad);
        this.inventoryWnd.setClass(info.classId);
        this.inventoryWnd.setDwarvenCraft(info.hasDwarvenCraft);
        if (previous?.objectId !== info.objectId || previous.paperdollObjects.length !== info.paperdollObjects.length ||
            info.paperdollObjects.some((objectId, slot) => objectId !== previous.paperdollObjects[slot]))
            this.setInventory(this.inventory);
        this.updateTitle();
    }

    protected updateTitle() {
        if (this.screen === "loading") return;

        const info = this.statusInfo, game = this.options.game, arrParts = ["L2"];
        let title = this.pageTitle;

        if (this.screen === "world" && info) {
            if (game.titleStatus && (document.hidden || !document.hasFocus())) {
                if (game.titleStatusCp && info.curCp < info.maxCp) arrParts.push(`${Math.trunc(info.curCp * 100 / info.maxCp)}% 🟨`);
                if (game.titleStatusHp && info.curHp < info.maxHp) arrParts.push(`${Math.trunc(info.curHp * 100 / info.maxHp)}% 🟥`);
                if (game.titleStatusMp && info.curMp < info.maxMp) arrParts.push(`${Math.trunc(info.curMp * 100 / info.maxMp)}% 🟦`);
            }
            title = arrParts.length > 1 ? arrParts.join(" · ") : `${this.pageTitle} · ${info.name}`;
        }

        if (document.title !== title) document.title = title;
    }

    public toggleCharacterStatus() {
        this.mainWnd.setVisible(!this.mainWnd.isVisible());
        this.nwindow.playPanelSound("charstat", this.mainWnd.isVisible());
    }
    public toggleSkills() { this.toggleSkillTab("skills"); }
    public setHenna(henna: GamePackets.HennaStatus_T) { this.mainWnd.detailStatusWnd.setHenna(henna); void this.inventoryWnd.setHenna(henna); }
    public setClan(clan: GamePackets.ClanInfo_T) { this.mainWnd.detailStatusWnd.setClan(clan); this.mainWnd.clanWnd.setClan(clan); }
    public clearClanMembers() { this.mainWnd.clanWnd.clearMembers(); }
    public addClanMember(member: GamePackets.ClanMember_T) { this.mainWnd.clanWnd.addMember(member); }
    public updateClanMember(member: GamePackets.ClanMember_T) { this.mainWnd.clanWnd.updateMember(member); }
    public deleteClanMember(name: string) { this.mainWnd.clanWnd.deleteMember(name); }
    public setPledgePower(power: Uint8Array) { this.pledgePowerWnd.setPower(power); }
    public setPledgeStatus(objectId: number, clanId: number, allyId: number) {
        if (!this.statusInfo || this.statusInfo.objectId !== objectId) return;

        this.statusInfo.clanId = clanId;
        this.statusInfo.allyId = allyId;
        this.chatWnd.setPledgeChat(clanId, allyId);
        this.updatePledge(clanId);
    }

    public updatePledge(clanId: number) {
        if (this.statusInfo?.clanId === clanId) this.mainWnd.detailStatusWnd.setStatus(this.statusInfo);
    }

    public setRunning(isRunning: boolean, environment?: number) {
        if (!this.statusInfo) return;

        this.statusInfo.isRunning = isRunning;
        this.statusInfo.environment = environment;
        this.mainWnd.detailStatusWnd.setStatus(this.statusInfo);
    }

    public toggleSkillTab(tab: MainTab_T) {
        if (this.mainWnd.isVisible() && this.mainWnd.getSelectedTab() === tab) {
            this.mainWnd.setVisible(false);
            this.nwindow.playPanelSound("charstat", false);
            return;
        }

        this.mainWnd.selectTab(tab);
        this.mainWnd.setVisible(true);
        this.nwindow.playPanelSound("charstat", true);
    }

    public setMacros(macros: GamePackets.Macro_T[]) { this.macroWnd.setMacros(macros); }

    protected showMacroError(id: SystemMessage_T) { this.showLocalMessage(id); }

    protected showLocalMessage(id: SystemMessage_T) { // C4 0x1007d380
        const isPopup = this.strings.systemMessageGroups[id] === SystemMessageGroup_T.Popup;

        this.addSystemMessage(this.nwindow.getSystemMessage(id), this.strings.systemMessageColors[id], isPopup ? SystemMessageGroup_T.Popup : SystemMessageGroup_T.Default);
        this.manNetwork.playSystemMessageSound(id);
    }

    protected setGroupWindowVisible(wnd: HTMLElement, isVisible: boolean) {
        if (wnd === this.macroWnd.editor) {
            this.macroWnd.setEditorVisible(isVisible);
            return;
        }
        if (wnd === this.macroWnd.info) {
            this.macroWnd.setInfoVisible(isVisible);
            return;
        }
        if (wnd === this.messengerWnd.folded) {
            this.messengerWnd.setFoldedVisible(isVisible);
            return;
        }
        if (this.messengerWnd.setChildVisible(wnd, isVisible)) return;
        const owner = [...this.getDOMWindows(), this.petWnd, this.summonedWnd, this.manorSeedSettingWnd.changeWnd, this.manorCropSettingWnd.changeWnd].find(owner => owner.element === wnd);

        if (owner && "setVisible" in owner) owner.setVisible(isVisible);
        else if (owner && !isVisible && "hide" in owner) owner.hide();
        else wnd.hidden = !isVisible;
    }

    protected setWindowGroup(group: WindowGroup_T) {
        if (group === this.windowGroup) return;

        const landmark = this.manRender.player.getComponent<LandmarkComponent>("landmark");

        if (group !== WindowGroup_T.Game && this.savedLandmarkEnabled === null) { this.savedLandmarkEnabled = landmark.isEnabled; landmark.isEnabled = false; }
        if (group === WindowGroup_T.Game && this.savedLandmarkEnabled !== null) { landmark.isEnabled = this.savedLandmarkEnabled; this.savedLandmarkEnabled = null; }

        const saved = this.savedWindowGroups[this.windowGroup], modals = this.layer.getModalWindows();

        saved.length = 0;
        for (const wnd of this.layer.getWindows())
            if (!wnd.hidden && !wnd.classList.contains("ndom-modal-blocker")) saved.push({ element: wnd, modalIndex: modals.indexOf(wnd) });
        saved.sort((a, b) => a.modalIndex - b.modalIndex);
        for (const entry of saved) {
            this.setGroupWindowVisible(entry.element, false);
            if (entry.modalIndex !== -1) this.layer.setModal(entry.element, false);
        }
        for (const entry of this.savedWindowGroups[group]) {
            this.setGroupWindowVisible(entry.element, true);
            if (entry.modalIndex !== -1) this.layer.setModal(entry.element, true);
        }
        this.windowGroup = group;
        this.radarBoardWnd.setVisible(this.screen === "world" && !this.layer.consoleRoot.hidden && group === WindowGroup_T.Game); // NCRadarWnd, 0x1007e5e0
        if (group === WindowGroup_T.OlympiadObserver) {
            this.olympiadControlWnd.setVisible(true);
            for (let i = 0; i < 2; i++) {
                this.olympiadPlayerWnds[i].setVisible(true);
                this.olympiadAbnormalWnds[i].setVisible(this.olympiadAbnormalWnds[i].getEffects().length > 0);
            }
            this.chatWnd.setVisible(true);
        }
    }

    public setObservationMode(isObserving: boolean) { // UL2Console 0x1006c188 / 0x1006c19c: Show, then SetFocus.
        this.observerWnd.setVisible(isObserving);
        if (isObserving) this.observerWnd.focus();
    }

    public setEventMatch(state: EventMatchState_T): void {
        if (!this.broadcastObserverWnd) return;
        if (state.observing && this.windowGroup !== WindowGroup_T.BroadcastObserver) this.setWindowGroup(WindowGroup_T.BroadcastObserver);
        else if (!state.observing && this.windowGroup === WindowGroup_T.BroadcastObserver) this.setWindowGroup(WindowGroup_T.Game);
        this.broadcastObserverWnd.setState(state);
        this.broadcastGMWnd?.setState(state.management, state.gmVisible);
    }

    public showEventMatchMessage(type: GamePackets.EventMatchMessage_T, message: string): void { this.eventMatchMessageWnd?.show(type, message); }

    public setOlympiadMode(mode: GamePackets.OlympiadMode_T) {
        if (mode === GamePackets.OlympiadMode_T.Observer) {
            this.setWindowGroup(WindowGroup_T.OlympiadObserver);
            this.isOlympiadObserver = true;
        } else if (mode === GamePackets.OlympiadMode_T.None) {
            if (this.windowGroup === WindowGroup_T.OlympiadObserver) this.setWindowGroup(WindowGroup_T.Game);
            else this.olympiadTargetWnd.setVisible(false);
            this.isOlympiadObserver = false;
        } else {
            this.olympiadTargetWnd.initialize(mode === GamePackets.OlympiadMode_T.PlayerOne ? GamePackets.OlympiadSide_T.PlayerTwo : GamePackets.OlympiadSide_T.PlayerOne);
            this.olympiadTargetWnd.setVisible(true);
        }
    }

    public setOlympiadUserInfo(info: GamePackets.OlympiadUserInfo_T) {
        const side = (info.side << 24 >> 24) as GamePackets.OlympiadSide_T;

        if (this.windowGroup === WindowGroup_T.OlympiadObserver) {
            if (side === GamePackets.OlympiadSide_T.PlayerOne || side === GamePackets.OlympiadSide_T.PlayerTwo) this.olympiadPlayerWnds[side - GamePackets.OlympiadSide_T.PlayerOne].setInfo(info);
        } else if (side === this.olympiadTargetWnd.getSide()) this.olympiadTargetWnd.setInfo(info);
    }

    public setOlympiadEffects(objectId: number, effects: GamePackets.AbnormalStatus_T[]) {
        const index = this.olympiadPlayerWnds.findIndex(wnd => wnd.getObjectId() === objectId);

        if (index < 0) return;
        this.olympiadAbnormalWnds[index].setEffects(this.getVisibleEffects(effects));
        this.olympiadAbnormalWnds[index].setVisible(effects.length > 0);
    }

    public resetOlympiadMatch() {
        for (const wnd of this.olympiadPlayerWnds) wnd.reset();
        for (const wnd of this.olympiadAbnormalWnds) { wnd.setEffects([]); wnd.setVisible(false); }
        this.olympiadTargetWnd.reset();
    }

    public notifyOlympiadSkill(objectId: number, skillId: number, targetId = 0) {
        if (skillId < 0 || skillId >= 2000) return; // C4 0x1012e930
        const skill = this.strings.skillInfos[`${skillId}:1`];

        if (skill) this.broadcastObserverWnd?.addSkillMessage(objectId, targetId, skill.name);
        const message = this.formatSystemMessage(SystemMessage_T.UseSkill, skill ? skill.name : "");

        for (const wnd of this.olympiadPlayerWnds)
            if (wnd.getObjectId() === objectId) wnd.appendMessage(message);
    }

    public notifyOlympiadAttack(attackerId: number, defenderId: number, attackerName: string, isMiss: boolean, isCritical: boolean, isShieldDefense = false) {
        for (const wnd of this.olympiadPlayerWnds) {
            if (wnd.getObjectId() === attackerId) {
                if (isCritical) wnd.appendMessage(this.nwindow.getSystemMessage(SystemMessage_T.CriticalHit));
            } else if (wnd.getObjectId() === defenderId) {
                if (isMiss) wnd.appendMessage(this.formatSystemMessage(SystemMessage_T.AttackAvoided, attackerName));
                else if (isShieldDefense) wnd.appendMessage(this.nwindow.getSystemMessage(SystemMessage_T.ShieldDefenseSucceeded)); // C4 0x1013d542
            }
        }
    }
    public setGMPledgeInfo(info: GamePackets.GMViewPledgeInfo_T) { this.gmClanWnd.setInfo(info); }

    @minChronicle("C2")
    public setGMHenna(name: string, henna: GamePackets.HennaStatus_T) {
        this.gmDetailWnd.setGMHenna(name, henna);
        this.gmInventoryWnd.setGMHenna(name, henna);
    }

    public setGMCharacterInfo(info: GamePackets.GMViewCharacterInfo_T, clan: GMClanInfo_T, crest: CanvasImageSource) {
        this.gmDetailClan = clan;
        this.gmDetailWnd.setClan(clan, crest);
        this.gmDetailWnd.setCharacterInfo(info);
    }
    public setCrestServer(serverId: number) {
        let cache = this.cacheServerCrests.get(serverId);

        if (!cache) { cache = new Map(); this.cacheServerCrests.set(serverId, cache); }
        this.cacheCrests = cache;
    }
    public getCachedCrest(crestId: number) { return this.cacheCrests.get(crestId) || null; }
    public setPledgeCrest(crestId: number, data: Uint8Array): HTMLCanvasElement {
        if (crestId <= 0 || !data.length || this.cacheCrests.has(crestId)) return null;

        if (data.length < 128) throw new Error(`Invalid crest DDS length ${data.length}`);
        const header = new DataView(data.buffer, data.byteOffset, data.byteLength);
        const height = header.getUint32(12, true), width = header.getUint32(16, true), fourCC = header.getUint32(84, true);
        const blockSize = fourCC === 0x31545844 ? 8 : fourCC === 0x33545844 || fourCC === 0x35545844 ? 16 : 0;

        if (header.getUint32(0, true) !== 0x20534444 || !(header.getUint32(8, true) & 0x80000) || !width || !height || width & (width - 1) || height & (height - 1) || !blockSize)
            throw new Error(`Invalid crest DDS ${crestId}`);
        const mipCount = header.getUint32(28, true) || 1;
        let mipWidth = width, mipHeight = height, remaining = data.length - 128;

        if (mipCount > remaining / blockSize) throw new Error(`Invalid crest DDS mip count ${crestId}`);
        for (let index = 0; index < mipCount; index++) {
            const size = Math.max(4, mipWidth) * Math.max(4, mipHeight) * blockSize / 16;

            if (size > remaining) throw new Error(`Truncated crest DDS mip ${crestId}`);
            remaining -= size;
            mipWidth = Math.ceil(mipWidth / 2);
            mipHeight = Math.ceil(mipHeight / 2);
        }
        const info = { textureType: "dds", buffer: data.slice().buffer } as any;

        if (!convertDDSTextureInfo(info)) throw new Error(`Unsupported crest DDS ${crestId}`);
        const canvas = document.createElement("canvas");

        canvas.width = info.width;
        canvas.height = info.height;
        canvas.getContext("2d", { willReadFrequently: true }).putImageData(new ImageData(new Uint8ClampedArray(info.buffer), info.width, info.height), 0, 0);
        this.cacheCrests.set(crestId, canvas);
        return canvas;
    }
    public setGMQuestList(info: GamePackets.GMViewQuestList_T) { void this.gmQuestWnd.setQuestList(info); }
    public setGMSkillInfo(info: GamePackets.GMViewSkillInfo_T) { void this.gmSkillWnd.setSkillInfo(info); }
    public setGMWarehouseInfo(info: GamePackets.GMViewWarehouseWithdrawList_T) {
        void this.gmStoreWnd.setWarehouseInfo({ ...info, items: info.items.filter(item => !!this.strings.itemInfos[item.itemId]) });
    }
    public setGMInventoryInfo(info: GamePackets.GMViewItemList_T) {
        let hasEar = false, hasRing = false;
        const entries = info.items.filter(item => !!this.strings.itemInfos[item.itemId]).map(item => {
            let slot = -1;

            if (item.isEquipped) {
                if (item.bodyPart & 0x6) { slot = hasEar ? InventoryEquipmentSlot_T.RightEar : InventoryEquipmentSlot_T.LeftEar; hasEar = true; }
                else if (item.bodyPart & 0x30) { slot = hasRing ? InventoryEquipmentSlot_T.RightFinger : InventoryEquipmentSlot_T.LeftFinger; hasRing = true; }
                else if (item.bodyPart !== 131072) slot = equipmentSlots[item.bodyPart] ?? -1;
            }
            return this.createInventoryEntry(item, slot);
        });

        void this.gmInventoryWnd.setInventoryInfo(info, entries);
    }
    public setSkills(skills: GamePackets.SkillEntry_T[]) {
        void this.skillWnd.setSkills(skills);
    }
    public setQuestStates(states: GamePackets.QuestState_T[]) { void this.mainWnd.questWnd.setStates(states); }
    public clearQuestLocation() { this.mainWnd.questWnd.clearLocation(); }

    public toggleMap(isServer: boolean = false) {
        this.mapWnd.setVisible(!this.mapWnd.isVisible());
        this.nwindow.playPanelSound("map", !isServer && this.mapWnd.isVisible());
    }

    public setMapPartyMembers(members: ReadonlyMap<number, GamePackets.PartyMember_T>, positions: ReadonlyMap<number, GamePackets.Location_T>, selfId: number) {
        const arrMembers: MapPartyMember_T[] = [];

        for (const member of members.values()) {
            if (member.objectId === selfId) continue;

            const object = this.manNetwork.actors.objects.get(member.objectId);
            const position = object && object.actor ? object.actor.position : positions.get(member.objectId);

            arrMembers.push({ objectId: member.objectId, name: member.name, x: position ? position.x : -1, y: position ? position.y : -1, z: position ? position.z : -1 });
        }
        this.mapWnd.setPartyMembers(arrMembers);
    }

    public setMapMarkers(markers: readonly GamePackets.Location_T[]) { this.mapWnd.setTargetLocations(markers); }

    public showTownMap(info: GamePackets.TownMap_T) { void this.townMapWnd.show(info); }

    public showMap(status: number) { this.mapWnd.setSSQStatus?.(status); this.toggleMap(true); } // NWindow 0x1005bcf0..0x1005bd66: both packet branches play sound16.

    public chooseInventoryItem(itemId: number) { void this.itemEnchantWnd.show(itemId, this.inventoryWnd.getEnchantItems()); }
    public clearInventoryChoice() { this.inventoryWnd.clearChoice(); this.itemEnchantWnd.setVisible(false); }

    public startTrade(ownName: string, otherName: string) {
        this.inventoryWnd.setVisible(false);
        this.tradeWnd.reset();

        if (ownName === null || otherName === null) return;

        this.tradeWnd.setNames(ownName, otherName);
        this.tradeWnd.setVisible(true);
    }

    public clearMultiSell(listId: number) { this.vipShopWnd.clear(listId); }
    public showMultiSell(list: GamePackets.MultiSellList_T) { void this.vipShopWnd.show(list); }
    public showPrivateStoreBuy(list: GamePackets.PrivateStoreBuyList_T) { void this.privateBuyWnd.showBuyStore(list); }
    public showPrivateStoreSell(list: GamePackets.PrivateStoreSellList_T) { void this.privateShopWnd.showStore(list); }
    public showPrivateStoreManageSell(list: GamePackets.PrivateStoreManageSell_T) { void this.privateShopWnd.showManageStore(list); }
    public setPrivateSellLimit(limit: number) { this.privateShopWnd.setLimit(limit); }
    public showPrivateStoreManageBuy(list: GamePackets.PrivateStoreManageBuy_T) { void this.privateBuyWnd.showManageBuyStore(list); }
    public setPrivateBuyLimit(limit: number) { this.privateBuyWnd.setLimit(limit); }
    public showRecipeBook(book: GamePackets.RecipeBook_T) {
        this.layer.place(this.recipeBookWnd.element, parseFloat(this.recipeManufactureWnd.element.style.left), parseFloat(this.recipeManufactureWnd.element.style.top));
        void this.recipeBookWnd.show(book);
    }
    public showRecipeManufacture(state: GamePackets.RecipeItemMakeInfo_T) {
        const recipe = this.strings.recipes.find(recipe => recipe.id === state.recipeId);

        if (!recipe) return;
        this.recipeBookWnd.setVisible(false);
        if (!this.recipeManufactureWnd.isVisible())
            this.layer.place(this.recipeManufactureWnd.element, parseFloat(this.recipeBookWnd.element.style.left), parseFloat(this.recipeBookWnd.element.style.top));
        void this.recipeManufactureWnd.show(recipe, state, this.inventory);
    }
    public setRecipeLimits(dwarf: number, common: number) { this.recipeBookWnd.setLimits(dwarf, common); }
    public showRecipeShopManage(list: GamePackets.RecipeShopManageList_T) { void this.recipeShopWnd.show(list); }
    public showRecipeShopSellList(list: GamePackets.RecipeShopSellList_T) {
        this.layer.place(this.recipeBuyListWnd.element, parseFloat(this.recipeBuyManufactureWnd.element.style.left), parseFloat(this.recipeBuyManufactureWnd.element.style.top));
        void this.recipeBuyListWnd.show(list);
    }
    public showRecipeShopItemInfo(state: GamePackets.RecipeShopItemInfo_T) {
        const recipe = this.strings.recipes.find(recipe => recipe.id === state.recipeId);

        if (!recipe) return;
        this.recipeBuyListWnd.setVisible(false);
        this.layer.place(this.recipeBuyManufactureWnd.element, parseFloat(this.recipeBuyListWnd.element.style.left), parseFloat(this.recipeBuyListWnd.element.style.top));
        void this.recipeBuyManufactureWnd.showShop(recipe, state, this.inventory);
    }
    public openPartyMatch() {
        this.manNetwork.requestPartyMatchConfig(1, -1, 1);
        this.matchWnd.resetFilters();
        if (this.partyRoomWnd.minimized.isVisible()) this.partyRoomWnd.minimized.restore();
    }
    public showPartyMatchList(list: GamePackets.PartyMatchList_T) { this.matchWnd.show(list); }
    public showPartyMatchDetail(detail: GamePackets.PartyMatchDetail_T) {
        if (!this.partyRoomWnd.minimized.isVisible()) this.matchWnd.setVisible(false); // C4 0x100b1c10
        this.partyRoomWnd.show(detail);
    }
    public setPartyRoomMembers(mode: GamePackets.PartyRoomRole_T, members: GamePackets.PartyRoomMember_T[], isReset: boolean) {
        if (!isReset) {
            const remaining = new Map(members.map(member => [member.objectId, member]));
            const ordered: GamePackets.PartyRoomMember_T[] = [];

            this.partyRoomWnd.table.getRows().forEach(row => {
                const member = remaining.get(Number(row.id));

                if (member) { ordered.push(member); remaining.delete(member.objectId); }
            });
            members = ordered.concat(Array.from(remaining.values()));
        }
        this.partyRoomWnd.setMembers(mode, members, isReset);
    }
    public closePartyRoom() { this.partyRoomWnd.setVisible(false); this.partyRoomWnd.clearChat(); }
    public showAquireSkillList(skills: GamePackets.AquireSkillEntry_T[], mode: GamePackets.AquireSkillMode_T) { void this.trainWnd.showAquireList(skills, mode); }
    public showAquireSkillInfo(info: GamePackets.AquireSkillInfo_T) { void this.trainWnd.showAquireInfo(info); }
    public hideTrainWnd() { this.trainWnd.setVisible(false); }
    public showManorShop(list: GamePackets.BuyListSeed_T | GamePackets.SellListProcure_T, isSell: boolean) {
        this.prepareShop(isSell);
        void this.manorShopWnd.showManor(isSell, list.adena, "manorId" in list ? list.manorId : list.listId, list.items);
    }
    public showEnchantSkillList(skills: GamePackets.EnchantSkill_T[]) { void this.trainWnd.showEnchantList(skills); }
    public showEnchantSkillInfo(info: GamePackets.EnchantSkillInfo_T) { void this.trainWnd.showEnchantInfo(info); }
    public showHennaList(list: GamePackets.HennaEquipList_T, isRemove = false) {
        this.hennaInfoWnd.setVisible(false);
        this.layer.place(this.hennaListWnd.element, parseFloat(this.hennaInfoWnd.element.style.left), parseFloat(this.hennaInfoWnd.element.style.top));
        void this.hennaListWnd.show(list, isRemove);
    }
    public showHennaInfo(info: GamePackets.HennaItemInfo_T, isRemove = false) {
        this.hennaListWnd.setVisible(false);
        this.layer.place(this.hennaInfoWnd.element, parseFloat(this.hennaListWnd.element.style.left), parseFloat(this.hennaListWnd.element.style.top));
        this.hennaListWnd.clear();
        void this.hennaInfoWnd.show(info, isRemove);
    }

    protected prepareShop(isSell: boolean, otherWnd: ShopWndView_T = null) { // C4 0x10066d10, 0x10066f00
        this.npcHtmlViewer.setVisible(false);
        if (otherWnd) otherWnd.setVisible(false);
        if (isSell) this.inventoryWnd.setVisible(false);
    }
    public showShop(isSell: boolean, money: number, items: GamePackets.ShopItem_T[]) { // NConsoleWnd C4 0x100787d5 / 0x10078db5
        this.prepareShop(isSell, this.previewShopWnd);
        void this.shopWnd.show(isSell, money, items.filter(item => !!this.strings.itemInfos[item.itemId]));
    }
    public showWarehouse(isWithdraw: boolean, list: GamePackets.WarehouseList_T) {
        this.npcHtmlViewer.setVisible(false);
        if (!isWithdraw) this.inventoryWnd.setVisible(false);
        void this.storeWnd.showWarehouse(isWithdraw, list);
    }
    public showPackageTargets(targets: GamePackets.PackageTarget_T[]) { if (targets.length) this.selectDeliverWnd.show(targets); }
    public showPackage(list: GamePackets.PackageSendableList_T) { if (list.items.length) void this.deliverWnd.showPackage(list); }
    public showPreviewShop(list: GamePackets.ShopPreviewList_T) {
        const items = list.items.filter(item => !!this.strings.itemInfos[item.itemId]);

        this.prepareShop(false, this.shopWnd);
        void this.previewShopWnd.show(false, list.adena, items.map(item => ({ ...item, type1: item.type2, type2: -1, objectId: 0, count: 0, enchantLevel: 0, customType2: 0 })));
    }
    public setTradeItems(mode: TradePane_T, items: GamePackets.TradeItem_T[], recalculatedItemCount = items.length) {
        const visible = mode === TradePane_T.Available ? items.filter(item => !!this.strings.itemInfos[item.itemId]) : [...items];

        void this.tradeWnd.setItems(mode, visible, visible.length === items.length ? recalculatedItemCount : visible.length);
    }
    public recalculateTradeRows(mode: TradePane_T, itemCount: number) { this.tradeWnd.recalculateRows(mode, itemCount); }
    public finishTrade() {
        this.tradeWnd.reset();
        this.tradeWnd.setVisible(false);
    }

    public toggleSystemMenu() {
        this.systemMenuWnd.setVisible(!this.systemMenuWnd.isVisible());
        this.nwindow.playPanelSound("system", this.systemMenuWnd.isVisible());
    }

    protected getInventoryItemName(item: InventoryEntry_T) { // NWindow 0x1001e470.
        return `${item.enchant > 0 && item.info.canShowEnchant ? `+${item.enchant}` : ""}${item.name}${item.info.addName ? `-${item.info.addName}` : ""}`;
    }

    protected isPlayerAt(clientX: number, clientY: number) { // GetTargetedActor(1): C4 0x1006a7a0
        const actor = this.manNetwork.getParent().getComponent("input").traceScreenActor(clientX, clientY), object = actor ? this.manNetwork.actors.findObjectByActor(actor as any) : null;

        return !!object && (object.kind === "user" || object.kind === "player");
    }

    protected dropInventoryItem(item: InventoryEntry_T, point: Vector3, isPet: boolean = false) {
        const consumeType = item.info.consumeType;
        const location = { x: point.x, y: point.y, z: point.z };

        const isCastleGuard = item.info.templateClass === "etc" && item.info.etcType === ItemEtcType_T.CastleGuard;
        const isQuantity = !isCastleGuard && consumeType >= ItemConsumeType_T.Charge && consumeType <= ItemConsumeType_T.Asset && item.count > 1;
        const messageId = isCastleGuard ? SystemMessage_T.ConfirmPlaceItem : isQuantity ? SystemMessage_T.DiscardItemQuantity : SystemMessage_T.ConfirmDiscardItem;
        const text = this.formatSystemMessage(messageId, item.name);
        const drop = (count: number) => isPet ? this.manNetwork.dropItemFromPet(item.objectId, count, location) : this.manNetwork.dropItem(item.objectId, count, location);

        if (isQuantity) this.dialogBox.showQuantity(
            text,
            item.count,
            consumeType,
            drop,
            id => this.dialogBox.show(this.nwindow.getSystemMessage(id), DialogType_T.OK, null, true, 0, id),
            false,
            messageId
        );
        else this.dialogBox.show(text, DialogType_T.OK_CANCEL, isOk => { if (isOk) drop(1); }, true, 0, messageId);

        this.dialogBox.owner = isPet ? this.petWnd.getItemOwner() : this.inventoryWnd.getItemOwner(item);
    }

    protected destroyInventoryItem(item: InventoryEntry_T) { // NWindow 0x10097bb1 / 0x10009741.
        const consumeType = item.info.consumeType;
        const isQuantity = consumeType >= ItemConsumeType_T.Charge && consumeType <= ItemConsumeType_T.Asset && item.count > 1;
        const messageId = isQuantity ? SystemMessage_T.DestroyItemQuantity : SystemMessage_T.ConfirmDestroyItem;
        const text = this.formatSystemMessage(messageId, this.getInventoryItemName(item));
        const destroy = (count: number) => {
            this.manNetwork.destroyItem(item.objectId, count);
            this.nwindow.playTrashSound();
        };

        if (isQuantity) this.dialogBox.showQuantity(text, item.count, consumeType, destroy, id => this.dialogBox.show(this.nwindow.getSystemMessage(id), DialogType_T.OK, null, true, 0, id), false, messageId);
        else this.dialogBox.show(text, DialogType_T.OK_CANCEL, isOk => { if (isOk) destroy(1); }, true, 0, messageId);

        this.dialogBox.owner = this.inventoryWnd.getItemOwner(item);

    }

    protected crystallizeInventoryItem(item: InventoryEntry_T) { // NWindow 0x10097d5c / 0x10009795.
        if (!this.statusInfo || !this.statusInfo.hasDwarvenCraft || !item.info.crystallizable) return;

        this.dialogBox.show(this.formatSystemMessage(SystemMessage_T.ConfirmCrystallizeItem, this.getInventoryItemName(item)), DialogType_T.OK_CANCEL, isOk => {
            if (!isOk) return;

            this.manNetwork.crystallizeItem(item.objectId, 1);
            this.nwindow.playTrashSound();
        }, true, 0, SystemMessage_T.ConfirmCrystallizeItem);
        this.dialogBox.owner = this.inventoryWnd.getItemOwner(item);
    }

    protected unequipInventoryItem(item: InventoryEntry_T) { // NWindow 0x1009652d, equipped body-part request.
        const paperdoll = this.statusInfo ? this.statusInfo.paperdollObjects : [];

        if (getEquipmentSlot(item.bodyPart, item.objectId, paperdoll) !== item.slot) return false;

        let bodyPart = item.bodyPart;
        const pair = bodyPart & 0x6 ? [GamePackets.Paperdoll_T.PAPERDOLL_REAR, GamePackets.Paperdoll_T.PAPERDOLL_LEAR] : bodyPart & 0x30 ? [GamePackets.Paperdoll_T.PAPERDOLL_RFINGER, GamePackets.Paperdoll_T.PAPERDOLL_LFINGER] : null;

        if (pair) {
            const slot = pair.find(slot => paperdoll[slot] === item.objectId);

            bodyPart = 1 << slot;
        }

        this.manNetwork.unequipBodyPart(bodyPart);
        return true;
    }

    protected getItemUseMessage(item: InventoryEntry_T) { return item.info.isRecipe ? SystemMessage_T.ConfirmItemRegistration : item.info.popup; }

    public useShortCutItem(objectId: number) { // C4 0x100802f0
        const item = this.manNetwork.items.inventory.get(objectId), entry = item && this.strings.itemInfos[item.itemId] ? this.createInventoryEntry(item, -1) : null;
        const messageId = entry ? this.getItemUseMessage(entry) : 0;

        if (messageId > 0) {
            this.dialogBox.show(this.formatSystemMessage(messageId, entry.name), DialogType_T.OK_CANCEL, isOk => { if (isOk) this.manNetwork.useItem(objectId); }, true, 0, messageId);
            this.dialogBox.owner = this.shortCutWnd.element;
        } else this.manNetwork.useItem(objectId);
    }

    protected useInventoryItem(item: InventoryEntry_T, isRight: boolean) { // NWindow 0x10094be0 / 0x10094ed0 / 0x10096da0 / 0x10097240.
        const network = this.manNetwork;

        if (item.slot >= 0) {
            if (!this.unequipInventoryItem(item)) return;
        } else {
            const messageId = this.getItemUseMessage(item);

            if (messageId > 0) {
                this.dialogBox.show(this.formatSystemMessage(messageId, item.name), DialogType_T.OK_CANCEL, isOk => { if (isOk) network.useItem(item.objectId); }, true, 0, messageId);
                this.dialogBox.owner = this.inventoryWnd.getItemOwner(item);
            } else network.useItem(item.objectId);
        }

        if (isRight) network.resetMacros();
    }

    protected isInventoryLocked() { return this.shopWnd.isVisible() && this.shopWnd.isSellMode() || this.storeWnd.isVisible() && !this.storeWnd.isSellMode() || this.tradeWnd.isVisible() || this.deliverWnd.isVisible(); } // C4 0x1005bb50

    public toggleInventory() {
        if (this.isInventoryLocked()) return;

        this.nwindow.playPanelSound("inventory", !this.inventoryWnd.isVisible());

        if (this.inventoryWnd.isVisible()) this.inventoryWnd.setVisible(false);
        else this.manNetwork.requestItemList();
    }

    public updateInventoryOrder(change: GamePackets.InventoryChange_T, item: GamePackets.InventoryItem_T) {
        this.inventoryWnd.updateOrder(change, item.objectId, item.isEquipped, item.type2 === GamePackets.ItemType2_T.TYPE2_QUEST);
    }

    public setInventoryOrderOwner(name: string, namespace: number) { this.inventoryWnd.setOrderOwner(name, namespace); }
    public setWindowOwner(owner: string) {
        if (owner === this.nwindow.getWindowOwner()) return;

        this.layer.cancelDrag();
        this.nwindow.setWindowOwner(owner);
        this.zoneTitleWnd.reset();
        this.layer.resetWindowPositions();
        this.placeScreens(true);
        for (const prefix of ["option", "audio", "gamma", "pawnRange"]) {
            if (localStorage.getItem(`${prefix}:*`) !== null) continue;
            const value = localStorage.getItem(`${prefix}:${owner}`);
            if (value !== null) localStorage.setItem(`${prefix}:*`, value);
        }
        this.loadOptions();
    }

    protected loadOptions() {
        const game = localStorage.getItem("option:*"), audio = localStorage.getItem("audio:*"), gamma = localStorage.getItem("gamma:*");

        const options = game === null ? {} : JSON.parse(game);
        const reflection = localStorage.getItem(waterReflectionKey);
        const shader = getShaderOption(options);

        if (shader !== undefined) options.postProcessType = shader;
        if (reflection !== null) options.waterReflection = JSON.parse(reflection);
        delete options.screenshotQuality;
        delete options.screenShotQuality;
        if (typeof options.shadowRangeScale === "number") {
            options.extendedShadows = options.shadowRangeScale > 1;
            delete options.shadowRangeScale;
        }
        if (typeof options.skillEffectLighting === "boolean") options.skillEffectLighting = options.skillEffectLighting ? "all" : "none";
        this.applyGameOptions(options);
        this.applyAudioOptions(audio === null ? {} : JSON.parse(audio));
        this.applyGamma(gamma === null ? 0 : JSON.parse(gamma));
        const range = localStorage.getItem("pawnRange:*");

        this.manRender.setPawnRange(range === null ? this.manNetwork.getParent().getComponent("asset").userConfig.clippingRange.pawn : JSON.parse(range));
        const ui = this.manNetwork.getParent().getComponent("ui"), fogPreset = localStorage.getItem("fogPreset:*");

        ui.setFogPreset(fogPreset === null ? ui.fogPreset : fogPreset);
    }

    public setPawnRange(range: number) {
        this.manRender.setPawnRange(range);
        localStorage.setItem("pawnRange:*", String(range));
    }

    protected applyGamma(gamma: number) {
        if (gamma !== 0 && !GAMMA_STEPS.includes(gamma)) throw new Error(`Invalid gamma '${gamma}'.`);

        this.manRender.setDisplayGamma(this.options.display, gamma);
    }

    public setGamma(gamma: number) {
        this.applyGamma(gamma);
        localStorage.setItem("gamma:*", String(gamma));
    }

    protected applyGameOptions(options: Partial<GameOptions_T>) {
        if (!options || typeof options !== "object" || Array.isArray(options))
            throw new Error(`Invalid game options.`);

        for (const [key, value] of Object.entries(options)) {
            switch (key) {
                case "useTrilinear":
                case "renderDeco":
                case "pawnShadow":
                case "extendedShadows":
                case "extendedGroundDetail":
                case "staticMeshLod":
                case "lightShafts":
                case "enhancedFog":
                case "sortTransparent":
                case "useColorCursor":
                case "autoTrackingPawn":
                case "arrowMode":
                case "showZoneTitle":
                case "systemMsgWndDamage":
                case "systemMsgWndExpendableItem":
                case "systemMsgWnd":
                case "transparencyMode":
                case "oldChatting":
                case "enterChatting":
                case "invertMouseWheel":
                case "useJoystick":
                case "titleStatus":
                case "titleStatusCp":
                case "titleStatusHp":
                case "titleStatusMp":
                case "myName":
                case "npcName":
                case "groupName":
                case "pledgeMemberName":
                case "partyMemberName":
                case "otherPCName":
                    if (typeof value !== "boolean") throw new Error(`Invalid game option '${key}'.`);
                    break;
                case "antiAliasing":
                case "textureDetail":
                case "waterReflection":
                    if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > 2) throw new Error(`Invalid game option '${key}'.`);
                    break;
                case "renderActorLimitOpt":
                    if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 6) throw new Error(`Invalid game option '${key}'.`);
                    break;
                case "modelDetail":
                case "skipAnim":
                    if (value !== 0 && value !== 1) throw new Error(`Invalid game option '${key}'.`);
                    break;
                case "partyLooting":
                    if (!Number.isInteger(value) || (value as number) < GamePackets.PartyLootType_T.ITEM_LOOTER || (value as number) > GamePackets.PartyLootType_T.ITEM_ORDER_SPOIL) throw new Error(`Invalid game option '${key}'.`);
                    break;
                case "forceAttackKey":
                case "fixedAttackKey":
                case "corpseSelectKey":
                    if (value !== "ctrl" && value !== "alt" && value !== "shift") throw new Error(`Invalid game option '${key}'.`);
                    break;
                case "windowKeyBindings":
                    validateWindowKeyBindings(value as GameOptions_T["windowKeyBindings"]);
                    break;
                case "postProcessType":
                    if (!Object.values(SHADER_OPTIONS).some(mode => mode === value)) throw new Error(`Invalid game option '${key}'.`);
                    break;
                case "ambientOcclusion":
                    options.ambientOcclusion = getAmbientOcclusionMode(value);
                    break;
                case "skillEffectLighting":
                    if (value !== "all" && value !== "pawnOnly" && value !== "none") throw new Error(`Invalid game option '${key}'.`);
                    break;
                default: console.warn(`Unknown game option '${key}'.`);
            }
        }

        const asset = this.manNetwork.getParent().getComponent("asset");
        const waterReflection = this.manRender.hasWaterReflection() ? options.waterReflection ?? this.options.game.waterReflection ?? this.defaultWaterEffect : WaterEffect_T.None;

        this.options.game = { ...asset.userConfig.game, staticMeshLod: asset.userConfig.game.staticMeshLod ?? false, skillEffectLighting: "pawnOnly", extendedShadows: false, extendedGroundDetail: false, enhancedFog: false, invertMouseWheel: false, useJoystick: true, forceAttackKey: "ctrl", fixedAttackKey: options.forceAttackKey === "shift" ? "ctrl" : "shift", corpseSelectKey: "shift", titleStatus: true, titleStatusCp: false, titleStatusHp: true, titleStatusMp: true, modelDetail: 0, skipAnim: 0, ...options, waterReflection, windowKeyBindings: options.windowKeyBindings === undefined ? getDefaultWindowKeyBindings() : validateWindowKeyBindings(options.windowKeyBindings) };
        this.nwindow.setWindowKeyBindings(this.options.game.windowKeyBindings);

        for (const wnd of [this.inventoryWnd, this.menuWnd, this.mainWnd, this.systemMenuWnd]) {
            wnd?.updateKeyBindings();
        }

        asset.playerController.isEnterChatting = this.options.game.enterChatting;

        this.manGame.getComponent("input").setInvertMouseWheel(this.options.game.invertMouseWheel);
        this.manGame.getComponent("input").joypad.setUsed(this.options.game.useJoystick);
        this.manRender.setPawnLimit(PAWN_LIMITS[this.options.game.renderActorLimitOpt - 1]);
        this.manRender.setPawnShadow(this.options.game.pawnShadow, this.options.game.extendedShadows);
        this.manRender.setWaterReflection(this.options.game.waterReflection);
        this.manRender.setStaticMeshLod(this.options.game.staticMeshLod);
        this.manRender.setAmbientOcclusion(this.options.game.ambientOcclusion);
        this.manRender.setLightShafts(this.options.game.lightShafts);
        this.manRender.setEnhancedFog(this.options.game.enhancedFog);
        this.manRender.setSortTransparent(this.options.game.sortTransparent);

        this.manRender.skillLightProbe.mode = this.options.game.skillEffectLighting;

        this.manRender.setRenderDeco(this.options.game.renderDeco, this.options.game.extendedGroundDetail);
        this.manRender.setUseTrilinear(this.options.game.useTrilinear);
        this.manRender.setTextureDetail(this.options.game.textureDetail);
        this.manRender.setPawnDetail(this.options.game.modelDetail === 1, this.options.game.skipAnim === 1);
        this.manRender.setAntiAliasing(this.options.game.antiAliasing);
        this.manRender.setPostProcessType(this.options.game.postProcessType);

        document.documentElement.classList.toggle("nwindow-default-cursor", !this.options.game.useColorCursor);

        if (this.chatWnd) {
            this.chatWnd.setSystemMsgWnd(this.options.game.systemMsgWnd);
            this.chatWnd.setOldChatting(this.options.game.oldChatting);
            this.chatWnd.setSystemMessageFilters(this.options.game.systemMsgWndDamage, this.options.game.systemMsgWndExpendableItem);
        }

        this.layer.setTransparencyMode(this.screen === "world" && this.options.game.transparencyMode);
        this.nwindow.invalidate();
        this.updateTitle();
    }

    protected applyUIScale(scale: number) {
        if (!UI_SCALES.includes(scale))
            throw new Error(`Invalid UI scale '${scale}'.`);

        this.nwindow.setUIScale(scale);
        this.layer.resize();
    }

    public setUIScale(scale: number) {
        if (scale === this.nwindow.canvas.uiScale) return;

        this.applyUIScale(scale);
        this.placeScreens();
        localStorage.setItem("option:UIScale", String(scale));
    }

    protected saveGameOptions(options: Partial<GameOptions_T>) {
        const { waterReflection, ...common } = options;

        if (waterReflection !== undefined && this.manRender.hasWaterReflection()) localStorage.setItem(waterReflectionKey, String(waterReflection));
        setShaderOption(common, options.postProcessType);
        localStorage.setItem("option:*", JSON.stringify(common));
    }

    public setGameOptions(options: Partial<GameOptions_T>) {
        this.applyGameOptions(options);
        this.saveGameOptions(options);
        if (this.helpPath && this.helpWnd.isVisible()) void this.loadHtmlFile(this.helpWnd, this.helpPath);
    }

    public isAutoTrackingPawnEnabled() { return this.options.game.autoTrackingPawn; }

    public isQuestArrowEnabled() { return this.options.game.arrowMode && this.mainWnd.questWnd.getLocationChecked(); } // NWindow 0x100826e0

    public getGameOptions() { return { ...this.options.game, windowKeyBindings: { ...this.options.game.windowKeyBindings } }; }

    protected applyAudioOptions(options: Partial<AudioConfig_T>) {
        if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error(`Invalid audio options.`);

        for (const [key, value] of Object.entries(options)) {
            if (key === "enhancedAudio") {
                if (typeof value !== "boolean") throw new Error(`Invalid enhanced audio '${value}'.`);
                continue;
            }

            if (key === "backgroundAudio") {
                if (!["all", "combat", "notices", "none"].includes(value as string)) throw new Error(`Invalid background audio '${value}'.`);
                continue;
            }

            if (!["soundVolume", "musicVolume", "wavVoiceVolume", "oggVoiceVolume"].includes(key))
                throw new Error(`Unknown audio option '${key}'.`);

            if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1)
                throw new Error(`Invalid audio option '${key}'.`);
        }

        this.options.audio = { ...this.manNetwork.getParent().getComponent("asset").userConfig.audio, backgroundAudio: "notices", enhancedAudio: false, ...options };
        const audio = this.manNetwork.getParent().getComponent("audio");

        const wasMusicOff = audio.getMusicVolume() === 0;

        audio.setBackgroundAudio(this.options.audio.backgroundAudio);
        audio.setEnhancedAudio(this.options.audio.enhancedAudio);
        audio.setSoundVolume(this.options.audio.soundVolume);
        audio.setMusicVolume(this.options.audio.musicVolume);
        audio.setWavVoiceVolume(this.options.audio.wavVoiceVolume);
        audio.setOggVoiceVolume(this.options.audio.oggVoiceVolume);

        if (this.options.audio.musicVolume === 0) audio.cancelMusic();
        else if (wasMusicOff) this.manRender.cancelMusic();

        if (this.options.audio.wavVoiceVolume === 0) audio.stopAllVoice(false);
        if (this.options.audio.oggVoiceVolume === 0) audio.stopAllVoice(true);
    }

    public setAudioOptions(options: Partial<AudioConfig_T>) {
        this.applyAudioOptions(options);
        localStorage.setItem("audio:*", JSON.stringify(options));
    }

    public getAudioOptions() {
        const audio = this.manNetwork.getParent().getComponent("audio");

        return { backgroundAudio: audio.getBackgroundAudio(), enhancedAudio: audio.getEnhancedAudio(), soundVolume: audio.getSoundVolume(), musicVolume: audio.getMusicVolume(), wavVoiceVolume: audio.getWavVoiceVolume(), oggVoiceVolume: audio.getOggVoiceVolume() };
    }

    public saveInventoryOrder() { this.inventoryWnd.saveOrder(); }

    public setInventory(items: GamePackets.InventoryItem_T[], showWindow: boolean = false, isFull: boolean = false) {
        this.inventory = items;
        this.mainWnd.questWnd.setInventory(items);
        this.recipeManufactureWnd.setInventory(items);
        this.recipeBuyManufactureWnd.setInventory(items);
        if (showWindow) this.inventoryWnd.setVisible(true);

        const paperdoll = this.statusInfo ? this.statusInfo.paperdollObjects : [];
        const entries: InventoryEntry_T[] = [];

        for (const item of items)
            if (this.strings.itemInfos[item.itemId]) entries.push(this.createInventoryEntry(item, item.isEquipped ? getEquipmentSlot(item.bodyPart, item.objectId, paperdoll) : -1)); // AddInventoryItem 0x1006e457

        void this.inventoryWnd.setItems(entries, isFull);
    }

    protected createInventoryEntry(item: GamePackets.InventoryItem_T, slot: number): InventoryEntry_T { return { objectId: item.objectId, itemId: item.itemId, name: this.strings.itemNames[item.itemId], icon: this.strings.itemIcons[item.itemId], count: item.count, enchant: item.enchantLevel, customType1: "customType1" in item ? item.customType1 : 0, customType2: item.customType2, itemClass: item.type2, bodyPart: item.bodyPart, info: this.strings.itemInfos[item.itemId], slot, isQuest: item.type2 === GamePackets.ItemType2_T.TYPE2_QUEST, isMoney: item.type2 === GamePackets.ItemType2_T.TYPE2_MONEY }; }

    public setPetInventory(items: GamePackets.InventoryItem_T[], isFull: boolean = false) {
        const visible = items.filter(item => !!this.strings.itemInfos[item.itemId]);

        void this.petWnd.setItems(visible.map(item => ({ ...this.createInventoryEntry(item, -1), isEquipped: item.isEquipped })), isFull);
    }

    protected transferPetItem(item: InventoryEntry_T, isGiving: boolean) { // NWindow 0x100979d6 / 0x100de644, kinds 54/55.
        const { actors, items } = this.manNetwork, petId = actors.petInfo.objectId;
        const source = isGiving ? items.inventory : items.petInventory;
        const isAvailable = (count: number) => {
            const current = source.get(item.objectId);

            return petId >= 0 && actors.petInfo.objectId === petId && current?.itemId === item.itemId && (!isGiving || !current.isEquipped) && count > 0 && count <= current.count;
        };

        if (!isAvailable(item.count)) return;
        const consumeType = item.info.consumeType;
        const transfer = (count: number) => {
            if (!isAvailable(count)) return;
            if (isGiving) this.manNetwork.giveItemToPet(item.objectId, count);
            else this.manNetwork.getItemFromPet(item.objectId, count);
        };

        if (consumeType >= ItemConsumeType_T.Charge && consumeType <= ItemConsumeType_T.Asset && item.count > 1) {
            const messageId = SystemMessage_T.MoveItemQuantity;

            this.dialogBox.showQuantity(
                this.formatSystemMessage(messageId, item.name),
                item.count,
                consumeType,
                transfer,
                id => this.dialogBox.show(this.nwindow.getSystemMessage(id), DialogType_T.OK, null, true, 0, id),
                false,
                messageId
            );
            this.dialogBox.owner = isGiving ? this.inventoryWnd.getItemOwner(item) : this.petWnd.getItemOwner();
        } else transfer(1);
    }

    protected getOlympiadEffectsX(width: number) { return Math.trunc(width - parseFloat(this.olympiadPlayerWnds[1].element.style.width)); }

    protected showQuestAbort(id: number) {
        this.dialogBox.show(this.nwindow.getSystemMessage(id > 0 ? SystemMessage_T.ConfirmQuitQuest : SystemMessage_T.SelectQuestToQuit), id > 0 ? DialogType_T.OK_CANCEL : DialogType_T.OK, isOk => { // kind 0x1f hides Cancel: C4 0x10008ad6
            if (isOk && id > 0) this.confirmQuestAbort(id);
        }, true, 0, id > 0 ? SystemMessage_T.ConfirmQuitQuest : SystemMessage_T.SelectQuestToQuit);
        if (id > 0) this.dialogBox.owner = this.mainWnd.questWnd.element;
    }

    protected confirmQuestAbort(id: number) {
        this.manNetwork.abortQuest(id);
        this.mainWnd.questWnd.clearLocation();
    }

    public clanAction(action: string, member: GamePackets.ClanMember_T) {
        const network = this.manNetwork, dialog = this.dialogBox;

        switch (action) {
            case "invite": {
                const target = network.getSelectedPlayer();

                if (target) network.invitePledge(target.objectId);
                else this.clanError(SystemMessage_T.SelectClanInviteTarget);
                break;
            }
            case "title":
                if (!network.getSelectedPlayer()) { this.clanError(SystemMessage_T.TargetNotFound); break; }

                dialog.showText(this.nwindow.getSystemMessage(SystemMessage_T.EnterTitle), title => {
                    const target = network.getSelectedPlayer();

                    if (!target) return true;
                    const error = !this.isValidName(title) ? SystemMessage_T.InvalidName : title.length > 16 ? SystemMessage_T.InvalidCharacterNameLength : 0;

                    if (error) {
                        this.clanError(error);
                        if (error === SystemMessage_T.InvalidName) dialog.textEditor.setValue("");
                        dialog.textEditor.focus();
                        return false;
                    }
                    network.giveNickName(target.name, title);
                    return true;
                }, "", 0, SystemMessage_T.EnterTitle);
                break;
            case "deleteTitle":
                if (!network.getSelectedPlayer()) { this.clanError(SystemMessage_T.TargetNotFound); break; }

                dialog.show(this.nwindow.getSystemMessage(SystemMessage_T.ConfirmChangeTitle), DialogType_T.OK_CANCEL, isOk => {
                    const target = network.getSelectedPlayer();

                    if (isOk && target) network.giveNickName(target.name, "");
                }, true, 0, SystemMessage_T.ConfirmChangeTitle);
                break;
            case "dismiss":
                if (!member) { this.clanError(SystemMessage_T.SelectClanMember); break; }
                if (!member.name) break;

                dialog.show(
                    this.formatSystemMessage(SystemMessage_T.ConfirmExpelClanMember, member.name),
                    DialogType_T.OK_CANCEL,
                    isOk => { if (isOk) network.oustPledgeMember(member.name); },
                    true,
                    0,
                    SystemMessage_T.ConfirmExpelClanMember
                );
                break;
            case "privileges":
                if (!this.statusInfo) break;

                network.requestPledgePower();
                this.pledgePowerWnd.showFor(this.statusInfo.objectId, 1, this.statusInfo.name);
                break;
            case "authorize":
                if (!this.statusInfo || !(this.statusInfo.clanRelation & GamePackets.ClanRelation_T.PledgeMaster) || !member || !member.name) break;
                if (!member.objectId) {
                    dialog.show(this.nwindow.getSystemMessage(SystemMessage_T.TargetNotInGame), DialogType_T.OK, null, true, 0, SystemMessage_T.TargetNotInGame);
                    break;
                }

                network.requestMemberPledgePower(member.objectId);
                this.pledgePowerWnd.showFor(member.objectId, PledgePowerMode_T.Edit, member.name);
                break;
            case "declareWar":
            case "endWar":
                dialog.showText(this.nwindow.getSystemMessage(action === "declareWar" ? SystemMessage_T.EnterClanToDeclareWar : SystemMessage_T.EnterClanToEndWar), name => {
                    if (action === "declareWar") network.startPledgeWar(name);
                    else network.stopPledgeWar(name);
                    return true;
                }, "", 0, action === "declareWar" ? SystemMessage_T.EnterClanToDeclareWar : SystemMessage_T.EnterClanToEndWar);
                break;
            case "leave": {
                if (!this.statusInfo || this.statusInfo.clanRelation & GamePackets.ClanRelation_T.PledgeMaster) { this.clanError(SystemMessage_T.ClanLeaderCannotWithdraw); break; }
                const clan = network.getClanInfo();

                dialog.show(this.formatSystemMessage(SystemMessage_T.ConfirmLeaveClan, clan ? clan.name : ""), DialogType_T.OK_CANCEL, isOk => { if (isOk) network.withdrawPledge(); }, true, 0, SystemMessage_T.ConfirmLeaveClan);
                break;
            }
            case "deleteCrest":
            case "deleteInsignia":
                dialog.show(this.nwindow.getSystemMessage(SystemMessage_T.ConfirmDeleteClanCrest), DialogType_T.OK_CANCEL, isOk => {
                    if (!isOk) return;

                    if (action === "deleteCrest") network.setPledgeCrest(new Uint8Array(0));
                    else network.setPledgeLargeCrest(new Uint8Array(0));
                }, true, 0, SystemMessage_T.ConfirmDeleteClanCrest);
                break;
            case "setCrest":
            case "setInsignia":
            case "setAllyCrest": {
                const isAlly = action === "setAllyCrest", isSmall = action !== "setInsignia";

                dialog.show(this.getCrestMessage(isSmall, isAlly), action === "setCrest" ? DialogType_T.OK : DialogType_T.OK_CANCEL, isOk => {
                    if (isOk) this.pickCrest(isSmall, isAlly);
                }, true, 0, isAlly ? SystemMessage_T.EnterAllianceCrestFileName : isSmall ? SystemMessage_T.InvalidClanCrestFormat : SystemMessage_T.InvalidClanInsigniaFormat);
                break;
            }
            case "penalty": network.userCommand(CommandType_T.clanpenalty); break;
            case "community": this.communityWnd.openClan(); break;
            default: throw new Error(`Unknown clan action '${action}'.`);
        }
    }

    protected pickCrest(isSmall: boolean, isAlly = false) { // NWindow 0x10080bf0 crest / 0x100809d0 insignia / 0x10080ec0 alliance read BMP paths; a file picker replaces filename entry.
        const input = document.createElement("input");
        const width = isAlly ? ALLY_CREST_WIDTH : isSmall ? PLEDGE_CREST_WIDTH : PLEDGE_LARGE_CREST_WIDTH;
        const height = isAlly ? ALLY_CREST_HEIGHT : isSmall ? PLEDGE_CREST_HEIGHT : PLEDGE_LARGE_CREST_HEIGHT;
        const error = isAlly ? SystemMessage_T.InvalidAllianceCrestFormat : isSmall ? SystemMessage_T.InvalidClanCrestFormat : SystemMessage_T.InvalidClanInsigniaFormat;

        input.type = "file";
        input.accept = "image/*";
        input.onchange = async () => {
            if (!input.files.length) return;

            let bytes: Uint8Array;

            try {
                bytes = new Uint8Array(await input.files[0].arrayBuffer());
            } catch {
                this.clanError(SystemMessage_T.FileNotFound);
                return;
            }

            let data: Uint8Array;

            try {
                data = await encodeCrestImage(new Blob([bytes.buffer as ArrayBuffer], { type: input.files[0].type }), width, height);
            } catch {
                this.clanError(error);
                return;
            }

            if (!data) this.clanError(error);
            else if (isAlly) this.manNetwork.setAllyCrest(data);
            else if (isSmall) this.manNetwork.setPledgeCrest(data);
            else this.manNetwork.setPledgeLargeCrest(data);
        };
        input.click();
    }

    protected getCrestMessage(isSmall: boolean, isAlly = false) { return `Select a supported image measuring ${isAlly ? ALLY_CREST_WIDTH : isSmall ? PLEDGE_CREST_WIDTH : PLEDGE_LARGE_CREST_WIDTH}x${isAlly ? ALLY_CREST_HEIGHT : isSmall ? PLEDGE_CREST_HEIGHT : PLEDGE_LARGE_CREST_HEIGHT} pixels.`; }
    protected clanError(id: number) {
        this.addSystemMessage(id === SystemMessage_T.InvalidClanCrestFormat || id === SystemMessage_T.InvalidClanInsigniaFormat || id === SystemMessage_T.InvalidAllianceCrestFormat ? this.getCrestMessage(id !== SystemMessage_T.InvalidClanInsigniaFormat, id === SystemMessage_T.InvalidAllianceCrestFormat) : this.nwindow.getSystemMessage(id), this.strings.systemMessageColors[id]);
        this.manNetwork.playSystemMessageSound(id);
    }

    protected isValidName(name: string) {
        const lower = name.replace(/[A-Z]/g, char => String.fromCharCode(char.charCodeAt(0) + 32));

        return this.nwindow.canvas.hasGlyphs(name) && !this.strings.obsceneWords.some(word => lower.includes(word)) && !Object.values(this.strings.npcNames).some(npcName => lower === npcName.toLowerCase());
    }

    protected renamePet() { // NWindow 0x1000a55c, configured ACP1252 and SmallFont BMP glyphs.
        this.dialogBox.showText(this.nwindow.getSystemMessage(SystemMessage_T.EnterPetName), name => {
            let error = 0;

            if (!this.isValidName(name)) error = SystemMessage_T.InvalidPetNameCharacter;
            else if (name.length > 16) error = SystemMessage_T.InvalidCharacterNameLength;

            if (error) {
                this.addSystemMessage(this.nwindow.getSystemMessage(error), this.strings.systemMessageColors[error]);
                this.manNetwork.playSystemMessageSound(error);
                if (error === SystemMessage_T.InvalidPetNameCharacter) this.dialogBox.textEditor.setValue("");
                this.dialogBox.textEditor.focus();
                return false;
            }

            this.manNetwork.changePetName(name);
            return true;
        }, "", 0, SystemMessage_T.EnterPetName);
        this.dialogBox.owner = this.petWnd.element;
    }

    public updateStatus(status: Record<number, number>) {
        const info = this.statusInfo;

        if (!info) return;
        if (GamePackets.StatusUpdate_T.LEVEL in status) info.level = status[GamePackets.StatusUpdate_T.LEVEL];
        if (GamePackets.StatusUpdate_T.EXP in status) info.exp = status[GamePackets.StatusUpdate_T.EXP];
        if (GamePackets.StatusUpdate_T.MAX_HP in status) info.maxHp = status[GamePackets.StatusUpdate_T.MAX_HP];
        if (GamePackets.StatusUpdate_T.CUR_MP in status) info.curMp = status[GamePackets.StatusUpdate_T.CUR_MP];
        if (GamePackets.StatusUpdate_T.MAX_MP in status) info.maxMp = status[GamePackets.StatusUpdate_T.MAX_MP];
        if (this.recipeManufactureWnd.isVisible() && (GamePackets.StatusUpdate_T.CUR_MP in status || GamePackets.StatusUpdate_T.MAX_MP in status))
            this.recipeManufactureWnd.setMp(status[GamePackets.StatusUpdate_T.CUR_MP], status[GamePackets.StatusUpdate_T.MAX_MP]);
        if (GamePackets.StatusUpdate_T.MAX_CP in status) info.maxCp = status[GamePackets.StatusUpdate_T.MAX_CP];
        if (GamePackets.StatusUpdate_T.STR in status) info.str = status[GamePackets.StatusUpdate_T.STR];
        if (GamePackets.StatusUpdate_T.DEX in status) info.dex = status[GamePackets.StatusUpdate_T.DEX];
        if (GamePackets.StatusUpdate_T.CON in status) info.con = status[GamePackets.StatusUpdate_T.CON];
        if (GamePackets.StatusUpdate_T.INT in status) info.int = status[GamePackets.StatusUpdate_T.INT];
        if (GamePackets.StatusUpdate_T.WIT in status) info.wit = status[GamePackets.StatusUpdate_T.WIT];
        if (GamePackets.StatusUpdate_T.MEN in status) info.men = status[GamePackets.StatusUpdate_T.MEN];
        if (GamePackets.StatusUpdate_T.SP in status) info.sp = status[GamePackets.StatusUpdate_T.SP];
        if (GamePackets.StatusUpdate_T.CUR_LOAD in status) info.curLoad = status[GamePackets.StatusUpdate_T.CUR_LOAD];
        if (GamePackets.StatusUpdate_T.MAX_LOAD in status) info.maxLoad = status[GamePackets.StatusUpdate_T.MAX_LOAD];
        if (GamePackets.StatusUpdate_T.P_ATK in status) info.pAtk = status[GamePackets.StatusUpdate_T.P_ATK];
        if (GamePackets.StatusUpdate_T.ATK_SPD in status) info.atkSpd = status[GamePackets.StatusUpdate_T.ATK_SPD];
        if (GamePackets.StatusUpdate_T.P_DEF in status) info.pDef = status[GamePackets.StatusUpdate_T.P_DEF];
        if (GamePackets.StatusUpdate_T.EVASION in status) info.evasion = status[GamePackets.StatusUpdate_T.EVASION];
        if (GamePackets.StatusUpdate_T.ACCURACY in status) info.accuracy = status[GamePackets.StatusUpdate_T.ACCURACY];
        if (GamePackets.StatusUpdate_T.CRITICAL in status) info.critical = status[GamePackets.StatusUpdate_T.CRITICAL];
        if (GamePackets.StatusUpdate_T.M_ATK in status) info.mAtk = status[GamePackets.StatusUpdate_T.M_ATK];
        if (GamePackets.StatusUpdate_T.CAST_SPD in status) info.castSpd = status[GamePackets.StatusUpdate_T.CAST_SPD];
        if (GamePackets.StatusUpdate_T.M_DEF in status) info.mDef = status[GamePackets.StatusUpdate_T.M_DEF];
        if (GamePackets.StatusUpdate_T.PVP_FLAG in status) info.pvpFlag = status[GamePackets.StatusUpdate_T.PVP_FLAG];
        if (GamePackets.StatusUpdate_T.KARMA in status) info.karma = status[GamePackets.StatusUpdate_T.KARMA];

        this.playerStatusWnd.setStatus(info);
        this.mainWnd.detailStatusWnd.setStatus(info);
        this.inventoryWnd.setWeight(info.curLoad, info.maxLoad);
        this.inventoryWnd.setClass(info.classId);
        this.inventoryWnd.setDwarvenCraft(info.hasDwarvenCraft);
        this.trainWnd.setStatus(info);
        this.updateTitle();
    }

    public setInventoryLimit(limit: number) { this.inventoryWnd.setLimit(limit); }
    public setWarehouseLimit(limit: number) { this.storeWnd.setLimit(limit); }

    public setMountable(canMount: boolean) { if (this.mainWnd) this.mainWnd.actionWnd.setMountable(canMount); }

    public setTarget(target: TargetStatus_T) {
        this.targetStatusWnd.setTarget(target);
    }

    public onPlayerSelected(name: string) { this.gmWnd.fillTarget(name); } // C4 0x10071cf0

    public startFishing() { this.fishViewportWnd.start(); }
    public startFishingCombat(hp: number, time: number, mode: GamePackets.FishingMode_T, lureType: GamePackets.FishingLureType_T) {
        this.fishViewportWnd.init(hp, time, lureType);
        this.fishViewportWnd.update(hp, time, false, mode, GamePackets.FishingAnimation_T.Bite, 0);
    }
    public updateFishing(hp: number, time: number, goodUse: boolean, mode: GamePackets.FishingMode_T, animation: GamePackets.FishingAnimation_T, penalty: number) { this.fishViewportWnd.update(hp, time, goodUse, mode, animation, penalty); }
    public endFishing(isWin: boolean) { this.fishViewportWnd.end(isWin); }

    public showHeroList(entries: GamePackets.HeroEntry_T[]) { this.heroTowerWnd.show(entries, this.statusInfo ? !!this.statusInfo.isHero : undefined); }
    public openCommandChannel() { this.commandInfoWnd.open(); }
    public closeCommandChannel() { this.commandInfoWnd.closeChannel(); }
    public setCommandChannelInfo(info: GamePackets.CommandChannelInfo_T) { this.commandInfoWnd.setInfo(info); }

    public addSnoop(snoop: GamePackets.Snoop_T) {
        if (!snoop.message) return;

        const window = this.gmSnoopWnds.find(window => window.getConversationId() === snoop.conversationId) || this.gmSnoopWnds.find(window => window.getConversationId() === -1);

        if (!window) {
            this.dialogBox.show(this.nwindow.getSystemMessage(SystemMessage_T.PetitionsUnavailable), DialogType_T.OK, null, true, 0, SystemMessage_T.PetitionsUnavailable);
            return;
        }

        if (window.getConversationId() === -1) window.setConversation(snoop.conversationId, snoop.name);
        window.addChat(snoop);
    }

    public openPetition(text: string) {
        this.petitionBeginWnd.reset();
        this.petitionBeginWnd.setMessage(text);
        this.petitionBeginWnd.setVisible(true);
        this.petitionBeginWnd.focus();
    }

    protected submitPetition(text: string, category: number) {
        this.manNetwork.petition(text, category);
        this.petitionWnd.reset();
        this.petitionWnd.addString(`${this.nwindow.getSysString(SysString_T.ContentsOfAPetition)} : ${text}`, NWindowStyle.DEFAULT_COLOR);
    }

    public enablePetitionEvaluation() { this.petitionWnd.setEvaluationEnabled(true); }

    public addChat(name: string, text: string, type: GamePackets.Say2_T) {
        if (type === GamePackets.Say2_T.PETITION_PLAYER || type === GamePackets.Say2_T.PETITION_GM) {
            this.gmPetitionWnd.addString(`${name}: ${text}`, type === GamePackets.Say2_T.PETITION_PLAYER ? NWindowStyle.DEFAULT_COLOR : NWindowStyle.CHAT_ANNOUNCEMENT_COLOR);
            if (!this.gmPetitionWnd.isVisible()) this.petitionWnd.addChat(name, text, type);
        }
        else if (type === GamePackets.Say2_T.PARTYROOM_ALL) this.partyRoomWnd.appendChat(`${name}: ${text}`);
        else if (type === GamePackets.Say2_T.PARTYROOM_COMMANDER || type === GamePackets.Say2_T.CHANNEL_ALL) this.commandInfoWnd.addChat(name, text, type);
        else this.chatWnd.addCreatureSay(name, text, type);
    }

    public getNpcChatType(type: GamePackets.Say2_T): GamePackets.Say2_T { // NpcSay has its own type table, C4 0x10064cd0.
        return this.npcPetitionColors[type] !== undefined ? GamePackets.Say2_T.PETITION_GM : npcChatTypes.has(type) ? type : GamePackets.Say2_T.ALL;
    }

    public addNpcChat(name: string, text: string, type: GamePackets.Say2_T) {
        const color = this.npcPetitionColors[type];

        if (color === undefined) this.addChat(name, text, this.getNpcChatType(type));
        else this.addPetitionNotice(`${type === GamePackets.Say2_T.ANNOUNCEMENT ? this.nwindow.getSysString(SysString_T.Announcements) : name}: ${text}`, color);
    }

    public addSystemMessage(text: string, color: number, group = SystemMessageGroup_T.Default) {
        if (group === SystemMessageGroup_T.Petition) this.addPetitionNotice(text, NWindowStyle.CHAT_ANNOUNCEMENT_COLOR); // NCChatWnd 0x1005357d..0x100535f7 routes petition notices separately in cyan.
        else if (group === SystemMessageGroup_T.Popup) this.dialogBox.show(text, DialogType_T.OK, null); // C4 NWindow 0x10081a7b
        else this.chatWnd.addSystemMessage(text, color, group);
    }

    protected addPetitionNotice(text: string, color: number) {
        this.gmPetitionWnd.addString(text, color);
        if (this.gmPetitionWnd.isVisible()) return;

        this.petitionWnd.addString(text, color);
        this.petitionWnd.setVisible(true);
    }

    public clearShortCuts() { this.shortCutWnd.clearSlots(); }
    public removeShortCut(slot: number) { this.shortCutWnd.setSlot(Math.trunc(slot / GamePackets.SHORTCUT_SLOTS_PER_PAGE), slot % GamePackets.SHORTCUT_SLOTS_PER_PAGE, null); }

    protected getItemShortCutTooltip(item: InventoryEntry_T): ShortcutEntry_T["tooltip"] {
        return NCTooltip.shortcutItem(this.inventoryWnd.getItemTitle(item), item.info.crystalType);
    }

    protected getSkillShortCutTooltip(id: number, level: number): ShortcutEntry_T["tooltip"] { return NCTooltip.shortcutSkill(this.strings, id, level); }

    protected getItemShortCut(item: GamePackets.InventoryItem_T, isAutoSoulShot: boolean, name = this.strings.itemNames[item.itemId]): ShortcutEntry_T {
        const tooltip = name && this.strings.itemInfos[item.itemId] ? this.getItemShortCutTooltip(this.createInventoryEntry(item, -1)) : name || "";

        return { icon: this.strings.itemIcons[item.itemId], label: name || "", tooltip, isAutoSoulShot };
    }

    @minChronicle("C4")
    protected setMissingRecipeIcon(entry: ShortcutEntry_T) { entry.icon = "NWindow.BlackTexture"; }

    public setShortCut(shortcut: GamePackets.ShortCut_T, item: GamePackets.InventoryItem_T = null, isAutoSoulShot = false, macro: GamePackets.Macro_T = null) {
        const strings = this.strings;
        let entry: ShortcutEntry_T = null;

        switch (shortcut.type) {
            case GamePackets.ShortCutType_T.TYPE_ITEM:
                if (item) entry = { ...this.getItemShortCut(item, isAutoSoulShot), repeatDelay: this.isRepeatedItem(item.itemId) ? 200 : 0 };
                break;
            case GamePackets.ShortCutType_T.TYPE_SKILL: {
                const info = this.getSkillShortCutTooltip(shortcut.id, shortcut.level);
                const skillKey = `${shortcut.id}:${shortcut.level}`, skill = strings.skillInfos[skillKey];

                entry = { icon: skill?.icon || strings.skillIcons[shortcut.id], label: typeof info === "string" ? info : info.title, tooltip: info, skillKey, skillId: shortcut.id, repeatDelay: skill?.isToggle ? this.toggleRepeatDelay : 0, toggleKey: this.getToggleKey(shortcut.id, shortcut.level, skill?.isToggle), isPluginActive: shortcut.characterType !== 2 && this.manNetwork.plugins.isArmed(shortcut.id) };
                break;
            }
            case GamePackets.ShortCutType_T.TYPE_ACTION: {
                const action = strings.actions[shortcut.id], label = action?.command || "";

                // A server shortcut can lack a local action row (C4 0x10080854).
                entry = { icon: action?.icon, label, tooltip: label, repeatDelay: ACTION_REPEAT_DELAYS[shortcut.id] || 0, isPluginActive: this.manNetwork.plugins.isArmed(shortcut.id, true) };
                break;
            }
            case GamePackets.ShortCutType_T.TYPE_MACRO:
                if (macro) entry = { icon: getMacroIconTexture(macro.icon), label: macro.name, tooltip: macro.name, acronym: macro.acronym };
                break;
            case GamePackets.ShortCutType_T.TYPE_RECIPE: {
                const recipe = strings.recipes.find(recipe => recipe.id === shortcut.id), label = recipe && strings.itemNames[recipe.itemId] || "";

                entry = { icon: recipe && strings.itemIcons[recipe.productId], label, tooltip: label, isRecipe: true };
                break;
            }
            default: break;
        }

        // Registered slots stay usable without a local icon (C4 0x10109ae8).
        if (entry && !entry.icon) {
            if (entry.isRecipe) this.setMissingRecipeIcon(entry);
            else entry.icon = "NWindow.BlackTexture";
        }
        this.shortCutWnd.setSlot(Math.trunc(shortcut.slot / GamePackets.SHORTCUT_SLOTS_PER_PAGE), shortcut.slot % GamePackets.SHORTCUT_SLOTS_PER_PAGE, entry && entry.icon ? entry : null);
    }

    public showDeath(options: boolean[]) {
        this.dropDeathQuestion();
        this.answerDeathQuestion();
        if (!options.some(Boolean)) return; // C4 0x1006fee0

        this.restartMenuWnd.setOptions(options);
        this.restartMenuWnd.setVisible(true);
    }

    @maxChronicle("C4")
    protected dropDeathQuestion() { this.dialogBox.hide(); } // C4 0x10007cc0

    @maxChronicle("C5")
    protected answerDeathQuestion() { // C4 0x10006b30
        if (this.yesNoDialogBox.isOpen()) this.yesNoDialogBox.close(false);
    }

    public hideDeath() { this.restartMenuWnd.deactivate(); } // OnRevive clears the active menu (C4 0x10066063).
}

export type GameGUI_T = Pick<NConsoleWnd, keyof NConsoleWnd>;

export default NConsoleWnd;
