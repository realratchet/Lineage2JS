import NCBroadcastObserverWnd from "@chronicle/nwindow/nc-broadcast-observer-wnd";
import EventMatchMessageWnd from "@chronicle/nwindow/event-match-message-wnd";
import type NDomLayer from "./ndom";
import type { GameStrings_T } from "@chronicle/assets/decode-worker/decode-protocol";
import { NDOM_EDIT_TEXTURES } from "./ndom";
import { arrGradeSymbols } from "./item-symbol";
import SkinTextures from "@chronicle/nwindow/skin-textures";
import NCPluginsWnd from "@chronicle/nwindow/nc-plugins-wnd";
import NCPluginPanel from "./nc-plugin-panel";
import NCAbnormalStatusWnd from "@chronicle/nwindow/nc-abnormal-status-wnd";
import NCActionWnd from "@chronicle/nwindow/nc-action-wnd";
import NCChatWnd from "@chronicle/nwindow/nc-chat-wnd";
import NCChatFilterWnd from "@chronicle/nwindow/nc-chat-filter-wnd";
import L2FriendTree from "./l2-friend-tree";
import L2ChatWnd from "./l2-chat-wnd";
import MessengerWnd from "@chronicle/nwindow/messenger-wnd";
import NCClanWnd from "@chronicle/nwindow/clan-wnd";
import NCCommandInfoWnd from "@chronicle/nwindow/nc-command-info-wnd";
import NCCommunityWnd from "@chronicle/nwindow/nc-community-wnd";
import NCDeliverWnd from "@chronicle/nwindow/nc-deliver-wnd";
import NCWarningDialogBox from "@chronicle/nwindow/nc-warning-dialog-box";
import NCDetailStatusWnd from "@chronicle/nwindow/nc-detail-status-wnd";
import NCDialogBox from "@chronicle/nwindow/nc-dialog-box";
import NCFishViewportWnd from "@chronicle/nwindow/nc-fish-viewport-wnd";
import NCGMClanWnd from "@chronicle/nwindow/nc-gm-clan-wnd";
import NCGMDetailStatusWnd from "@chronicle/nwindow/nc-gm-detail-status-wnd";
import NCGMInventoryWnd from "@chronicle/nwindow/nc-gm-inventory-wnd";
import NCGMMagicSkillWnd from "@chronicle/nwindow/nc-gm-magic-skill-wnd";
import NCGMQuestWnd from "@chronicle/nwindow/nc-gm-quest-wnd";
import NCGMStoreWnd from "@chronicle/nwindow/nc-gm-store-wnd";
import NCGMWnd from "@chronicle/nwindow/nc-gm-wnd";
import NCHennaInfoWnd from "@chronicle/nwindow/nc-henna-info-wnd";
import NCHennaListWnd from "@chronicle/nwindow/nc-henna-list-wnd";
import NCHeroTowerWnd from "@chronicle/nwindow/nc-hero-tower-wnd";
import NCInventoryWnd from "@chronicle/nwindow/nc-inventory-wnd";
import NCItemEnchantWnd from "@chronicle/nwindow/nc-item-enchant-wnd";
import NCLoadingWnd from "@chronicle/nwindow/nc-loading-wnd";
import NCLobbyWnd from "@chronicle/nwindow/nc-lobby-wnd";
import NCLoginServerWnd from "@chronicle/nwindow/nc-server-select-wnd";
import NCLoginWnd from "@chronicle/nwindow/nc-login-wnd";
import NCReplayWnd from "@chronicle/nwindow/nc-replay-wnd";
import NCReplayLogoWnd from "./nc-replay-logo-wnd";
import NCMacroWnd from "@chronicle/nwindow/nc-macro-wnd";
import NCMainWnd from "@chronicle/nwindow/nc-main-wnd";
import NCManorShopWnd from "@chronicle/nwindow/nc-manor-shop-wnd";
import NCMapWnd from "@chronicle/nwindow/nc-map-wnd";
import NTownMapWnd from "@chronicle/nwindow/n-town-map-wnd";
import NCMatchWnd from "@chronicle/nwindow/nc-match-wnd";
import NCMenuWnd from "@chronicle/nwindow/nc-menu-wnd";
import NCMessageWnd from "./nc-message-wnd";
import NCNPCHtmlViewer from "@chronicle/nwindow/nc-npc-html-viewer";
import NCOlympiadControlWnd from "./nc-olympiad-control-wnd";
import NCObserverWnd from "@chronicle/nwindow/nc-observer-wnd";
import NCOlympiadPlayerWnd from "./nc-olympiad-player-wnd";
import NCOlympiadTargetWnd from "@chronicle/nwindow/nc-olympiad-target-wnd";
import NCOptionWnd from "@chronicle/nwindow/nc-option-wnd";
import NCPartyRoomMakingWnd from "@chronicle/nwindow/nc-party-room-making-wnd";
import NCPartyRoomWnd from "@chronicle/nwindow/nc-party-room-wnd";
import NCPawnCreateWnd from "@chronicle/nwindow/nc-pawn-create-wnd";
import NCPetStatusWnd from "@chronicle/nwindow/nc-pet-status-wnd";
import NCPartyWnd from "@chronicle/nwindow/nc-party-wnd";
import NCCalcWnd from "@chronicle/nwindow/nc-calc-wnd";
import NCTutorialViewerWnd from "@chronicle/nwindow/nc-tutorial-viewer-wnd";
import NCEffectButtonWnd, { EffectButton_T } from "./effect-button-wnd";
import NCSiegeInfoMainWnd from "@chronicle/nwindow/nc-siege-info-wnd";
import NCManorInfoWnd from "@chronicle/nwindow/nc-manor-info-wnd";
import NCManorSeedInfoSettingWnd, { NCManorCropInfoSettingWnd } from "@chronicle/nwindow/nc-manor-setting-wnd";
import NCManorCropSellWnd from "@chronicle/nwindow/nc-manor-crop-sell-wnd";
import NCXMasSealWnd from "@chronicle/nwindow/nc-xmas-seal-wnd";
import NCPetWnd from "@chronicle/nwindow/nc-pet-wnd";
import NCPetitionBeginWnd from "@chronicle/nwindow/nc-petition-begin-wnd";
import NCPetitionWnd from "@chronicle/nwindow/nc-petition-wnd";
import NCPetitionFeedBackWnd from "@chronicle/nwindow/nc-petition-feedback-wnd";
import NCGMSnoopWnd, { NCGMSnoopManager } from "@chronicle/nwindow/nc-gm-snoop-wnd";
import NCPlayerStatusWnd from "@chronicle/nwindow/nc-player-status-wnd";
import NCPledgePowerWnd from "@chronicle/nwindow/nc-pledge-power-wnd";
import NCPrivateBuyWnd from "@chronicle/nwindow/nc-private-buy-wnd";
import NCPrivateShopWnd from "@chronicle/nwindow/nc-private-shop-wnd";
import NCQuestWnd from "@chronicle/nwindow/nc-quest-wnd";
import NCQuestListInfoWnd from "@chronicle/nwindow/nc-quest-list-info-wnd";
import NCRecipeBookWnd from "@chronicle/nwindow/nc-recipe-book-wnd";
import NCRecipeBuyListWnd from "@chronicle/nwindow/nc-recipe-buy-list-wnd";
import NCRecipeBuyManufactureWnd from "@chronicle/nwindow/nc-recipe-buy-manufacture-wnd";
import NCRecipeManufactureWnd from "@chronicle/nwindow/nc-recipe-manufacture-wnd";
import NCRecipeShopWnd from "@chronicle/nwindow/nc-recipe-shop-wnd";
import NCRecipeTreeWnd from "@chronicle/nwindow/nc-recipe-tree-wnd";
import NCRestartMenuWnd from "@chronicle/nwindow/nc-restart-menu-wnd";
import NCSSQMainBoard from "@chronicle/nwindow/nc-ssq-main-board";
import NCSelectDeliverWnd from "@chronicle/nwindow/nc-select-deliver-wnd";
import NCShopWnd from "@chronicle/nwindow/nc-shop-wnd";
import NCShortCutWnd from "@chronicle/nwindow/shortcut-wnd";
import NCSkillWnd from "@chronicle/nwindow/nc-skill-wnd";
import NCStoreWnd from "@chronicle/nwindow/nc-store-wnd";
import NCSummonedWnd from "@chronicle/nwindow/nc-summoned-wnd";
import NCSystemMenuWnd from "@chronicle/nwindow/nc-system-menu-wnd";
import NCTargetStatusWnd from "@chronicle/nwindow/nc-target-status-wnd";
import NCTradeWnd from "@chronicle/nwindow/nc-trade-wnd";
import NCTrainWnd from "@chronicle/nwindow/nc-train-wnd";
import NCVIPShopWnd from "@chronicle/nwindow/nc-vip-shop-wnd";
import NCZoneTitleWnd from "@chronicle/nwindow/nc-zone-title-wnd";
import RecordMark from "./record-mark";

export type AbnormalStatusWndView_T = Pick<NCAbnormalStatusWnd, "element" | "getEffects" | "hasEffects" | "isVisible" | "placeOnScreen" | "setEffects" | "setSecondaryEffects" | "setShortEffect" | "setVisible" | "tick">;
export type ActionWndView_T = Pick<NCActionWnd, "clearSelection" | "element" | "onUse" | "setActions" | "setClass" | "setMountable">;
export type ChatFilterWndView_T = Pick<NCChatFilterWnd, "element" | "isVisible" | "onApply" | "placeOnScreen" | "setVisible" | "show">;
export type MessengerWndView_T = Pick<MessengerWnd, "element" | "folded" | "onSend" | "isVisible" | "placeOnScreen" | "receiveMessage" | "reset" | "setChildVisible" | "setFoldedVisible" | "setFriends" | "setPlayerName" | "setVisible">;
export type L2ChatWndView_T = Pick<L2ChatWnd, "element" | "onClose" | "onSend" | "getPeer" | "getActive" | "isVisible" | "setPeer" | "setVisible" | "show" | "clearEdit" | "reset" | "addMessage">;

export type ChatWndView_T = Pick<NCChatWnd, "clear" | "selectAdjacentTab" | "onFriends" | "setLoadingAssets" | "getFilter" | "setFilter" | "onOptions" | "onTabChanged" | "onHideOptions" | "addCreatureSay" | "addSystemMessage" | "dispatchCommand" | "element" | "focusInput" | "isEnterChatting" | "isInputFocused" | "isVisible" | "onBuildCommand" | "onCommand" | "onExpandText" | "onSend" | "placeOnScreen" | "prepareWhisper" | "resetLayout" | "sendText" | "setOldChatting" | "setPledgeChat" | "setSystemMessageFilters" | "setSystemMsgWnd" | "setVisible">;
export type ClanWndView_T = Pick<NCClanWnd, "addMember" | "clearMembers" | "deleteMember" | "element" | "onAction" | "setClan" | "setStatus" | "setStrings" | "setVisible" | "updateMember">;
export type CommandInfoWndView_T = Pick<NCCommandInfoWnd, "addChat" | "closeChannel" | "element" | "getIsInChannel" | "isVisible" | "onLeave" | "onOust" | "onSay" | "onUpdate" | "open" | "placeOnScreen" | "setInfo" | "setVisible" | "tick">;
export type CommunityWndView_T = Pick<NCCommunityWnd, "element" | "hide" | "isVisible" | "onAction" | "onRequest" | "openClan" | "openMail" | "placeOnScreen" | "setBoard" | "setVisible" | "toggle" | "viewer">;
export type DeliverWndView_T = Pick<NCDeliverWnd, "element" | "getGrid" | "getItems" | "getPressedItem" | "getTargetId" | "isPreviewMode" | "isSellMode" | "isStoreMode" | "isVisible" | "onConfirm" | "onFocusDialog" | "onHide" | "onHideTooltip" | "onMove" | "onSelect" | "onTooltip" | "placeOnScreen" | "setVisible" | "showPackage" | "transfer">;
export type DetailStatusWndView_T = Pick<NCDetailStatusWnd, "element" | "getPledge" | "setClan" | "setHenna" | "setStatus">;
export type DialogBoxView_T = Pick<NCDialogBox, "close" | "element" | "focus" | "hide" | "isInGame" | "isOpen" | "isYesNo" | "owner" | "placeOnScreen" | "show" | "showQuantity" | "showText" | "textEditor">;
export type WarningDialogBoxView_T = Pick<NCWarningDialogBox, "element" | "hide" | "isOpen" | "onExit" | "placeOnScreen" | "showWarning">;
export type FishViewportWndView_T = Pick<NCFishViewportWnd, "element" | "end" | "getViewportCanvas" | "init" | "isVisible" | "placeOnScreen" | "setVisible" | "start" | "tick" | "update">;
export type GMClanWndView_T = Pick<NCGMClanWnd, "element" | "isVisible" | "onAction" | "onRequest" | "placeOnScreen" | "setInfo" | "setStatus" | "setStrings" | "setVisible" | "toggle">;
export type GMDetailStatusWndView_T = Pick<NCGMDetailStatusWnd, "element" | "isVisible" | "onRequest" | "placeOnScreen" | "setCharacterInfo" | "setClan" | "setGMHenna" | "setVisible" | "toggle">;
export type GMInventoryWndView_T = Pick<NCGMInventoryWnd, "element" | "isVisible" | "onRequest" | "placeOnScreen" | "setGMHenna" | "setInventoryInfo" | "setVisible" | "toggle">;
export type GMMagicSkillWndView_T = Pick<NCGMMagicSkillWnd, "element" | "isVisible" | "onRequest" | "placeOnScreen" | "setSkillInfo" | "setVisible" | "skillWnd" | "toggle">;
export type GMQuestWndView_T = Pick<NCGMQuestWnd, "element" | "isVisible" | "onRequest" | "onShowQuestList" | "placeOnScreen" | "setQuestList" | "setVisible" | "toggle">;
export type GMStoreWndView_T = Pick<NCGMStoreWnd, "element" | "getGrid" | "getItems" | "getLogicalSide" | "getPressedItem" | "isPreviewMode" | "isSellMode" | "isStoreMode" | "isVisible" | "onConfirm" | "onDrop" | "onFocusDialog" | "onHide" | "onHideTooltip" | "onMove" | "onQuantity" | "onRequest" | "onSelect" | "onTooltip" | "onTransfer" | "paintItems" | "placeOnScreen" | "setDestination" | "setVisible" | "setWarehouseInfo" | "toggle" | "transfer" | "transferQuantity">;
export type GMWndView_T = Pick<NCGMWnd, "element" | "fillTarget" | "isVisible" | "onCommand" | "onConfirm" | "onInfo" | "onMessage" | "onServerTransfer" | "onView" | "placeOnScreen" | "setPlayerName" | "setVisible" | "toggle">;
export type HennaInfoWndView_T = Pick<NCHennaInfoWnd, "element" | "isVisible" | "onBack" | "onConfirm" | "placeOnScreen" | "setVisible" | "show">;
export type HennaListWndView_T = Pick<NCHennaListWnd, "clear" | "element" | "isVisible" | "onOpen" | "placeOnScreen" | "setVisible" | "show">;
export type HeroTowerWndView_T = Pick<NCHeroTowerWnd, "element" | "isVisible" | "onDiary" | "onWriteWords" | "placeOnScreen" | "setCrestGetter" | "setVisible" | "show">;
export type InventoryWndView_T = Pick<NCInventoryWnd, "updateKeyBindings" | "clearChoice" | "element" | "getEnchantItems" | "getItemLines" | "getItemOwner" | "getItemTitle" | "hideTooltip" | "isItemDropTarget" | "isVisible" | "onChoose" | "onCrystallize" | "onDestroy" | "onDropItem" | "onEquip" | "onHideBag" | "onUnequip" | "onUse" | "placeOnScreen" | "saveOrder" | "setClass" | "setDwarvenCraft" | "setHenna" | "setItems" | "setLimit" | "setOrderOwner" | "setVisible" | "setWeight" | "showTooltip" | "updateOrder"> & Partial<Pick<NCInventoryWnd, "placeFoldedOnScreen">>;
export type ItemEnchantWndView_T = Pick<NCItemEnchantWnd, "element" | "isVisible" | "onConfirm" | "onHideTooltip" | "onTooltip" | "placeOnScreen" | "setVisible" | "show">;
export type LoadingWndView_T = Pick<NCLoadingWnd, "element" | "placeOnScreen" | "setBlack" | "setVisible">;
export type LobbyWndView_T = Pick<NCLobbyWnd, "element" | "gameStart" | "onCreate" | "onDelete" | "onRelogin" | "onRestore" | "onSelect" | "onStart" | "onSystemMessage" | "pick" | "placeOnScreen" | "setCharacters" | "setPawnLabels" | "setSelected" | "setVisible">;
export type LoginServerWndView_T = Pick<NCLoginServerWnd, "element" | "onCancel" | "onSelect" | "placeOnScreen" | "serverInfo" | "serverSelect" | "setServers" | "setVisible">;
export type ReplayLogoWndView_T = Pick<NCReplayLogoWnd, "element" | "placeOnScreen" | "setVisible">;
export type ReplayWndView_T = Pick<NCReplayWnd, "element" | "focus" | "onPlay" | "onDelete" | "onDownload" | "onCancel" | "onImport" | "placeOnScreen" | "setFiles" | "setVisible">;
export type LoginWndView_T = Pick<NCLoginWnd, "onExit" | "auth" | "element" | "loginFunction" | "onLogin" | "placeOnScreen" | "setBusy" | "setVisible">;
export type MacroWndView_T = Pick<NCMacroWnd, "dropAction" | "dropCommand" | "editor" | "element" | "hide" | "highlightCommand" | "info" | "isVisible" | "onDelete" | "onDrop" | "onError" | "onHelp" | "onHide" | "onSave" | "onUse" | "placeOnScreen" | "setEditorVisible" | "setInfoVisible" | "setMacros" | "setVisible" | "shortcuts" | "toggle">;
export type MainWndView_T = Pick<NCMainWnd, "updateKeyBindings" | "element" | "getSelectedTab" | "isVisible" | "placeOnScreen" | "selectTab" | "setVisible"> & { readonly detailStatusWnd: DetailStatusWndView_T, readonly skillWnd: SkillWndView_T, readonly actionWnd: ActionWndView_T, readonly questWnd: QuestWndView_T, readonly clanWnd: ClanWndView_T };
export type ManorShopWndView_T = Pick<NCManorShopWnd, "element" | "getGrid" | "getItems" | "getPressedItem" | "isPreviewMode" | "isSellMode" | "isStoreMode" | "isVisible" | "onConfirm" | "onFocusDialog" | "onHide" | "onHideTooltip" | "onMove" | "onQuantity" | "onSelect" | "onSubmit" | "onTooltip" | "placeOnScreen" | "setVisible" | "showManor" | "transfer">;
export type TownMapWndView_T = Pick<NTownMapWnd, "element" | "isVisible" | "placeOnScreen" | "setVisible" | "show">;
export type MapWndView_T = Pick<NCMapWnd, "element" | "isVisible" | "getQuestLocation" | "onHide" | "onShow" | "openPosition" | "placeOnScreen" | "setFacing" | "setPartyMembers" | "setPlayerName" | "setPosition" | "setQuestLocation" | "setTargetLocations" | "setTime" | "setVisible" | "showGuidePosition"> & { setSSQStatus?: (status: number) => void, setWorldMap?: (mapId: number) => void };
export type MatchWndView_T = Pick<NCMatchWnd, "element" | "isVisible" | "onClose" | "onConfig" | "onCreate" | "onJoin" | "placeOnScreen" | "resetFilters" | "setVisible" | "show" | "tick">;
export type MenuWndView_T = Pick<NCMenuWnd, "updateKeyBindings" | "element" | "onSelect" | "placeOnScreen" | "setVisible">;
export type MessageWndView_T = Pick<NCMessageWnd, "element" | "hide" | "placeOnScreen" | "show">;
export type NPCHtmlViewerView_T = Pick<NCNPCHtmlViewer, "element" | "hide" | "isVisible" | "onBypass" | "onConfirm" | "onFile" | "onLink" | "placeOnScreen" | "setVisible" | "show" | "showPacket" | "tick">;
export type ObserverWndView_T = Pick<NCObserverWnd, "element" | "focus" | "isVisible" | "onReturn" | "placeOnScreen" | "setVisible">;
export type OlympiadControlWndView_T = Pick<NCOlympiadControlWnd, "element" | "isVisible" | "onOtherGame" | "onStopObserving" | "placeOnScreen" | "setVisible">;
export type OlympiadPlayerWndView_T = Pick<NCOlympiadPlayerWnd, "appendMessage" | "element" | "getObjectId" | "isVisible" | "onExpand" | "placeOnScreen" | "reset" | "setInfo" | "setVisible">;
export type OlympiadTargetWndView_T = Pick<NCOlympiadTargetWnd, "element" | "getSide" | "initialize" | "isVisible" | "placeOnScreen" | "reset" | "setInfo" | "setVisible">;
export type OptionWndView_T = Pick<NCOptionWnd, "getMinimumFrameRate" | "onApplyMinimumFrameRate" | "setLowerDetail" | "canUseGMControls" | "updateGMControls" | "captureKeyEvent" | "cancelKeyCapture" | "canChangePartyLoot" | "element" | "getAntiAliasingLevels" | "hasJoystick" | "hasWaterReflection" | "getAudioOptions" | "getGamma" | "getOptions" | "getPawnRange" | "getFogPreset" | "getUIScale" | "getUIScales" | "isVisible" | "onApply" | "onApplyAudio" | "onApplyGamma" | "onApplyPawnRange" | "onApplyFogPreset" | "onApplyUIScale" | "onInitialize" | "placeOnScreen" | "setVisible" | "toggle" | "updatePartyLootControl">;
export type PartyRoomMakingWndView_T = Pick<NCPartyRoomMakingWnd, "element" | "getLootType" | "isVisible" | "onSubmit" | "placeOnScreen" | "setVisible" | "showCreate" | "showEdit">;
export type PartyRoomWndView_T = Pick<NCPartyRoomWnd, "appendChat" | "clearChat" | "element" | "isVisible" | "minimized" | "onChat" | "onInvite" | "onKick" | "onSettings" | "onTerminate" | "placeOnScreen" | "setMembers" | "setVisible" | "show" | "table" | "terminate" | "tick">;
export type PawnCreateWndView_T = Pick<NCPawnCreateWnd, "element" | "getTemplate" | "onBack" | "onChange" | "onCreate" | "onRotate" | "onSystemMessage" | "onZoom" | "placeOnScreen" | "setTemplates" | "setVisible" | "showCreationFailure">;
export type CalcWndView_T = Pick<NCCalcWnd, "element" | "isVisible" | "placeOnScreen" | "setVisible" | "show">;
export type TutorialViewerWndView_T = Pick<NCTutorialViewerWnd, "element" | "hide" | "isVisible" | "onFile" | "onLink" | "onPassCmd" | "placeOnScreen" | "setVisible" | "show" | "tick">;
export type XMasSealWndView_T = Pick<NCXMasSealWnd, "element" | "isVisible" | "placeOnScreen" | "setVisible" | "toggle">;
export type ManorSeedSettingWndView_T = Pick<NCManorSeedInfoSettingWnd, "changeWnd" | "element" | "isVisible" | "onConfirm" | "onSubmit" | "placeOnScreen" | "setAlertHandler" | "setVisible" | "show">;
export type ManorCropSettingWndView_T = Pick<NCManorCropInfoSettingWnd, "changeWnd" | "element" | "isVisible" | "onConfirm" | "onSubmit" | "placeOnScreen" | "setAlertHandler" | "setVisible" | "show">;
export type ManorInfoWndView_T = Pick<NCManorInfoWnd, "element" | "isVisible" | "onBypass" | "placeOnScreen" | "setVisible" | "showCropInfo" | "showDefaultInfo" | "showSeedInfo">;
export type ManorCropSellWndView_T = Pick<NCManorCropSellWnd, "changeWnd" | "element" | "isVisible" | "onBypass" | "onProcure" | "placeOnScreen" | "setVisible" | "showDetail" | "showSellCropList">;
export type SiegeInfoWndView_T = Pick<NCSiegeInfoMainWnd, "addClans" | "element" | "isVisible" | "onApprove" | "onCancelApplication" | "onParticipate" | "onRefuse" | "onRequestList" | "onSetTime" | "placeOnScreen" | "refreshCrests" | "setCrestGetter" | "setVisible" | "show">;
export type PartyWndView_T = Pick<NCPartyWnd, "addMember" | "deleteAll" | "deleteMember" | "element" | "getCount" | "isVisible" | "onAction" | "onAssist" | "placeOnScreen" | "setEffects" | "setVisible" | "updateMember">;
export type PetStatusWndView_T = Pick<NCPetStatusWnd, "element" | "isVisible" | "onTargetAction" | "placeOnScreen" | "resetGauge" | "setEffects" | "setInfo" | "setRemainTime" | "setVisible" | "showStatus" | "tick" | "toggleEffectIcons">;
export type PetWndView_T = Pick<NCPetWnd, "element" | "getItemOwner" | "isVisible" | "onAction" | "onDropItem" | "onGetItem" | "onHideBag" | "onRename" | "onUseItem" | "setActions" | "setInfo" | "setItems" | "setRenameAvailable" | "setVisible">;
export type PlayerStatusWndView_T = Pick<NCPlayerStatusWnd, "element" | "isVisible" | "onClick" | "placeOnScreen" | "setRegenStatus" | "setStatus" | "setVisible">;
export type PledgePowerWndView_T = Pick<NCPledgePowerWnd, "element" | "onSave" | "placeOnScreen" | "setPower" | "setVisible" | "showFor">;
export type PrivateBuyWndView_T = Pick<NCPrivateBuyWnd, "canMove" | "element" | "getGrid" | "getItems" | "getMaxCount" | "getOwnedCount" | "getOwnerId" | "getPressedItem" | "getTooltipCount" | "isOwnMode" | "isPreviewMode" | "isSellMode" | "isStoreMode" | "isVisible" | "needsPriceConfirmation" | "onClose" | "onConfirm" | "onFocusDialog" | "onHide" | "onHideTooltip" | "onMessage" | "onMove" | "onQuit" | "onSelect" | "onTooltip" | "placeOnScreen" | "setLimit" | "reset" | "setVisible" | "showBuyStore" | "showManageBuyStore" | "transfer">;
export type PrivateShopWndView_T = Pick<NCPrivateShopWnd, "element" | "getGrid" | "getItems" | "getOriginalCount" | "getOwnerId" | "getPackageChecked" | "getPressedItem" | "isOwnMode" | "isPackageMode" | "isPreviewMode" | "isSellMode" | "isStoreMode" | "isVisible" | "needsPriceConfirmation" | "onClose" | "onConfirm" | "onFocusDialog" | "onHide" | "onHideTooltip" | "onMessage" | "onMove" | "onQuit" | "onSelect" | "onTooltip" | "placeOnScreen" | "setLimit" | "reset" | "setVisible" | "showManageStore" | "showStore" | "transfer">;
export type QuestListInfoWndView_T = Pick<NCQuestListInfoWnd, "element" | "isVisible" | "onLocation" | "placeOnScreen" | "setVisible" | "show">;
export type EffectButtonView_T = Pick<NCEffectButtonWnd, "element" | "hide" | "isVisible" | "onPress" | "placeOnScreen" | "setAnchor" | "setVisible" | "show" | "tick">;
export type QuestWndView_T = Pick<NCQuestWnd, "clearLocation" | "element" | "getLocationChecked" | "onAbort" | "onLocationChange" | "onShow" | "setInventory" | "setStates" | "setStrings" | "setVisible">;
export type RecipeBookWndView_T = Pick<NCRecipeBookWnd, "element" | "getGrid" | "isVisible" | "onDelete" | "onDrop" | "onHide" | "onHideTooltip" | "onOpen" | "onTooltip" | "placeOnScreen" | "setLimits" | "setVisible" | "show">;
export type RecipeBuyListWndView_T = Pick<NCRecipeBuyListWnd, "element" | "isVisible" | "onOpen" | "placeOnScreen" | "setVisible" | "show">;
export type RecipeBuyManufactureWndView_T = Pick<NCRecipeBuyManufactureWnd, "element" | "getGrid" | "isVisible" | "onFocusDialog" | "onHide" | "onHideTooltip" | "onSelect" | "onShopBack" | "onShopCreate" | "onTooltip" | "onTree" | "placeOnScreen" | "setInventory" | "setVisible" | "showShop">;
export type RecipeManufactureWndView_T = Pick<NCRecipeManufactureWnd, "element" | "getGrid" | "isVisible" | "onBack" | "onCreate" | "onFocusDialog" | "onHide" | "onHideTooltip" | "onSelect" | "onTooltip" | "onTree" | "placeOnScreen" | "setInventory" | "setMp" | "setVisible" | "show">;
export type RecipeShopWndView_T = Pick<NCRecipeShopWnd, "element" | "getGrid" | "isVisible" | "onCancel" | "onHide" | "onHideTooltip" | "onMessage" | "onPrice" | "onQuit" | "onStart" | "onTooltip" | "placeOnScreen" | "reset" | "setVisible" | "show" | "transfer">;
export type RecipeTreeWndView_T = Pick<NCRecipeTreeWnd, "element" | "isVisible" | "placeOnScreen" | "setVisible" | "show">;
export type RestartMenuWndView_T = Pick<NCRestartMenuWnd, "deactivate" | "element" | "getIsActive" | "isVisible" | "onRestart" | "placeOnScreen" | "setOptions" | "setVisible">;
export type SSQMainBoardView_T = Pick<NCSSQMainBoard, "element" | "isVisible" | "onRequest" | "placeOnScreen" | "setVisible" | "show">;
export type SelectDeliverWndView_T = Pick<NCSelectDeliverWnd, "element" | "isVisible" | "onConfirm" | "placeOnScreen" | "setVisible" | "show">;
export type ShopWndView_T = Pick<NCShopWnd, "element" | "getGrid" | "getItems" | "getPressedItem" | "isPreviewMode" | "isSellMode" | "isStoreMode" | "isVisible" | "onConfirm" | "onFocusDialog" | "onHide" | "onHideTooltip" | "onMove" | "onSelect" | "onTooltip" | "placeOnScreen" | "reset" | "setVisible" | "show" | "transfer">;
export type ShortCutWndView_T = Pick<NCShortCutWnd, "clearSlots" | "element" | "getPage" | "getSlotAt" | "hasCoolTime" | "isVisible" | "onAutoSoulShot" | "onDelete" | "onDrag" | "onDragMove" | "onDrop" | "onKeyDown" | "onMove" | "onUse" | "placeOnScreen" | "renderCoolTimes" | "resetLayout" | "setActiveSkills" | "setJoypadOn" | "setJoypadSide" | "setPage" | "setSlot" | "setVisible" | "useSlot">;
export type SkillWndView_T = Pick<NCSkillWnd, "clearSelection" | "element" | "getMacroCommand" | "hasCoolTime" | "isVisible" | "onShow" | "onUse" | "renderCoolTimes" | "setActiveSkills" | "setSkills" | "setVisible">;
export type StoreWndView_T = Pick<NCStoreWnd, "element" | "getGrid" | "getItems" | "getLogicalSide" | "getPressedItem" | "isPreviewMode" | "isSellMode" | "isStoreMode" | "isVisible" | "onConfirm" | "onDrop" | "onFocusDialog" | "onHide" | "onHideTooltip" | "onMove" | "onSelect" | "onTooltip" | "onTransfer" | "paintItems" | "placeOnScreen" | "setDestination" | "setLimit" | "setVisible" | "showWarehouse" | "transfer" | "updateFee">;
export type SummonedWndView_T = Pick<NCSummonedWnd, "element" | "isVisible" | "onAction" | "setActions" | "setInfo" | "setVisible">;
export type SystemMenuWndView_T = Pick<NCSystemMenuWnd, "updateKeyBindings" | "element" | "isVisible" | "onSelect" | "placeOnScreen" | "setVisible">;
export type TargetStatusWndView_T = Pick<NCTargetStatusWnd, "element" | "isVisible" | "onClose" | "placeOnScreen" | "setTarget" | "setVisible">;
export type TradeWndView_T = Pick<NCTradeWnd, "clearSelection" | "element" | "getPressedItem" | "isVisible" | "onConfirm" | "onFocusDialog" | "onHide" | "onHideTooltip" | "onOffer" | "onSelect" | "onTooltip" | "placeOnScreen" | "recalculateRows" | "reset" | "setItems" | "setNames" | "setVisible">;
export type TrainWndView_T = Pick<NCTrainWnd, "element" | "isVisible" | "onAquire" | "onAquireInfo" | "onEnchant" | "onInfo" | "placeOnScreen" | "setStatus" | "setVisible" | "showAquireInfo" | "showAquireList" | "showEnchantInfo" | "showEnchantList">;
export type VIPShopWndView_T = Pick<NCVIPShopWnd, "clear" | "element" | "isVisible" | "onConfirm" | "onHide" | "onSelect" | "placeOnScreen" | "setVisible" | "show">;
export type ZoneTitleWndView_T = Pick<NCZoneTitleWnd, "clear" | "element" | "placeOnScreen" | "reset" | "tick" | "updateZone">;
export type RecordMarkView_T = Pick<RecordMark, "element" | "placeOnScreen" | "setVisible" | "update">;
export type PluginPanelView_T = Pick<NCPluginPanel, "element" | "setContent" | "dispose">;

export type GMSnoopManagerView_T = Pick<NCGMSnoopManager, "element" | "isVisible" | "placeOnScreen" | "setVisible">;
export type GMSnoopWndView_T = Pick<NCGMSnoopWnd, "addChat" | "element" | "getConversationId" | "isVisible" | "onQuit" | "placeOnScreen" | "reset" | "setConversation" | "setVisible">;

export type PetitionBeginWndView_T = Pick<NCPetitionBeginWnd, "element" | "focus" | "getHtml" | "isVisible" | "onCancel" | "onSubmit" | "onValidation" | "placeOnScreen" | "reset" | "setMessage" | "setVisible" | "tick">;

export type PetitionFeedBackWndView_T = Pick<NCPetitionFeedBackWnd, "element" | "isVisible" | "onClose" | "onSubmit" | "onValidation" | "placeOnScreen" | "setVisible" | "tick">;

export type GMPetitionWndView_T = Pick<NCPetitionWnd, "addString" | "element" | "focus" | "isVisible" | "onBegin" | "onEnd" | "onSay" | "placeOnScreen" | "reset" | "setVisible">;

export type PetitionWndView_T = Pick<NCPetitionWnd, "addChat" | "addString" | "element" | "isVisible" | "minimizedElement" | "onCancel" | "onEvaluate" | "onSay" | "placeOnScreen" | "reset" | "setEvaluationEnabled" | "setVisible" | "tick">;

export class Skin {
    public constructor(public readonly textures: SkinTextures = new SkinTextures()) { }

    public getTextures(strings: GameStrings_T): string[] {
        return [
            ...NCEffectButtonWnd.getTextures(),
            ...NCReplayWnd.getTextures(), ...NCReplayLogoWnd.getTextures(), ...NCItemEnchantWnd.getTextures(), ...NCPartyRoomMakingWnd.getTextures(), ...NCPartyRoomWnd.getTextures(), ...NCHeroTowerWnd.getTextures(), ...NCFishViewportWnd.getTextures(), ...NCCommandInfoWnd.getTextures(), ...NCOlympiadControlWnd.getTextures(), ...RecordMark.getTextures(), ...NCManorInfoWnd.getTextures(), ...NCManorSeedInfoSettingWnd.getTextures(), ...NCManorCropSellWnd.getTextures(), ...NCOlympiadPlayerWnd.getTextures(), ...NCOlympiadTargetWnd.getTextures(), ...NCQuestListInfoWnd.getTextures(), ...NCPetitionFeedBackWnd.getTextures(),
            ...NCPledgePowerWnd.getTextures(), ...NCRecipeBookWnd.getTextures(), ...NCRecipeManufactureWnd.getTextures(), ...NCRecipeTreeWnd.getTextures(), ...NCRecipeShopWnd.getTextures(), ...NCRecipeBuyListWnd.getTextures(), ...NCHennaListWnd.getTextures(), ...NCHennaInfoWnd.getTextures(), ...NCObserverWnd.getTextures(), ...NCMacroWnd.getTextures(), ...NCCalcWnd.getTextures(), ...NCPetitionBeginWnd.getTextures(),
            ...NCPluginPanel.getTextures(),
            ...NCLoginWnd.getTextures(), ...NCLoginServerWnd.getTextures(), ...NCLobbyWnd.getTextures(), ...NCPawnCreateWnd.getTextures(), ...NCLoadingWnd.getTextures(), ...NCNPCHtmlViewer.getTextures(), ...NCCommunityWnd.getTextures(), ...NCInventoryWnd.getTextures(), ...arrGradeSymbols.slice(1).filter(key => Object.hasOwn(strings.symbols, key)).map(key => strings.symbols[key]), ...NCPetWnd.getTextures(), ...NCSummonedWnd.getTextures(), ...NCTradeWnd.getTextures(), ...NCShopWnd.getTextures(), ...NCSSQMainBoard.getTextures(), ...NCMatchWnd.getTextures(), ...NCTrainWnd.getTextures(), ...NCGMQuestWnd.getTextures(), ...NCGMDetailStatusWnd.getTextures(), ...NCGMClanWnd.getTextures(), ...NCGMWnd.getTextures(), ...NCBroadcastObserverWnd.getTextures(), ...EventMatchMessageWnd.getTextures(), ...NCPrivateBuyWnd.getTextures(), ...NCVIPShopWnd.getTextures(), ...NCSelectDeliverWnd.getTextures(), ...NCMenuWnd.getTextures(), ...NCMainWnd.getTextures(), ...NCMapWnd.getTextures(), ...NTownMapWnd.getTextures(), ...NCSystemMenuWnd.getTextures(), ...NCOptionWnd.getTextures(), ...NCZoneTitleWnd.getTextures(), ...NCPluginsWnd.getTextures(), ...NCMessageWnd.getTextures(), ...NCDialogBox.getTextures(), ...NDOM_EDIT_TEXTURES,
            ...NCPlayerStatusWnd.getTextures(), ...NCPetStatusWnd.getTextures(), ...NCPartyWnd.getTextures(), ...NCTutorialViewerWnd.getTextures(), ...NCSiegeInfoMainWnd.getTextures(), ...NCXMasSealWnd.getTextures(), ...NCAbnormalStatusWnd.getTextures(), ...NCTargetStatusWnd.getTextures(), ...NCShortCutWnd.getTextures(), ...MessengerWnd.getTextures(true), ...NCChatWnd.getTextures(), ...NCChatFilterWnd.getTextures(), ...NCPetitionWnd.getTextures(), ...NCGMSnoopWnd.getTextures(), ...NCRestartMenuWnd.getTextures()
        ];
    }

    public createPluginPanel(...args: ConstructorParameters<typeof NCPluginPanel>): PluginPanelView_T { return new NCPluginPanel(...args); }

    public createAbnormalStatusWnd(...args: ConstructorParameters<typeof NCAbnormalStatusWnd>): AbnormalStatusWndView_T { return new NCAbnormalStatusWnd(...args); }
    public createL2ChatWnd(...args: ConstructorParameters<typeof L2ChatWnd>): L2ChatWndView_T { return new L2ChatWnd(...args); }
    public createActionWnd(...args: ConstructorParameters<typeof NCActionWnd>): ActionWndView_T { return new NCActionWnd(...args); }
    public createGMSnoopManager(...args: ConstructorParameters<typeof NCGMSnoopManager>): GMSnoopManagerView_T { return new NCGMSnoopManager(...args); }
    public createGMSnoopWnd(...args: ConstructorParameters<typeof NCGMSnoopWnd>): GMSnoopWndView_T { return new NCGMSnoopWnd(...args); }
    public createPetitionFeedBackWnd(...args: ConstructorParameters<typeof NCPetitionFeedBackWnd>): PetitionFeedBackWndView_T { return new NCPetitionFeedBackWnd(...args); }
    public createGMPetitionWnd(layer: NDomLayer): GMPetitionWndView_T { return new NCPetitionWnd(layer, true); }
    public createPetitionWnd(...args: ConstructorParameters<typeof NCPetitionWnd>): PetitionWndView_T { return new NCPetitionWnd(...args); }
    public createPetitionBeginWnd(...args: ConstructorParameters<typeof NCPetitionBeginWnd>): PetitionBeginWndView_T { return new NCPetitionBeginWnd(...args); }
    public createChatFilterWnd(...args: ConstructorParameters<typeof NCChatFilterWnd>): ChatFilterWndView_T { return new NCChatFilterWnd(...args); }
    public createChatWnd(...args: ConstructorParameters<typeof NCChatWnd>): ChatWndView_T { return new NCChatWnd(...args); }
    public createMessengerWnd(...args: ConstructorParameters<typeof MessengerWnd>): MessengerWndView_T { return new MessengerWnd(...args); }
    public createFriendTree(...args: ConstructorParameters<typeof L2FriendTree>) { return new L2FriendTree(...args); }
    public createClanWnd(...args: ConstructorParameters<typeof NCClanWnd>): ClanWndView_T { return new NCClanWnd(...args); }
    public createCommandInfoWnd(...args: ConstructorParameters<typeof NCCommandInfoWnd>): CommandInfoWndView_T { return new NCCommandInfoWnd(...args); }
    public createCommunityWnd(...args: ConstructorParameters<typeof NCCommunityWnd>): CommunityWndView_T { return new NCCommunityWnd(...args); }
    public createDeliverWnd(...args: ConstructorParameters<typeof NCDeliverWnd>): DeliverWndView_T { return new NCDeliverWnd(...args); }
    public createDetailStatusWnd(...args: ConstructorParameters<typeof NCDetailStatusWnd>): DetailStatusWndView_T { return new NCDetailStatusWnd(...args); }
    public createDialogBox(...args: ConstructorParameters<typeof NCDialogBox>): DialogBoxView_T { return new NCDialogBox(...args); }
    public createWarningDialogBox(...args: ConstructorParameters<typeof NCWarningDialogBox>): WarningDialogBoxView_T { return new NCWarningDialogBox(...args); }
    public createFishViewportWnd(...args: ConstructorParameters<typeof NCFishViewportWnd>): FishViewportWndView_T { return new NCFishViewportWnd(...args); }
    public createGMClanWnd(...args: ConstructorParameters<typeof NCGMClanWnd>): GMClanWndView_T { return new NCGMClanWnd(...args); }
    public createGMDetailStatusWnd(...args: ConstructorParameters<typeof NCGMDetailStatusWnd>): GMDetailStatusWndView_T { return new NCGMDetailStatusWnd(...args); }
    public createGMInventoryWnd(...args: ConstructorParameters<typeof NCGMInventoryWnd>): GMInventoryWndView_T { return new NCGMInventoryWnd(...args); }
    public createGMMagicSkillWnd(...args: ConstructorParameters<typeof NCGMMagicSkillWnd>): GMMagicSkillWndView_T { return new NCGMMagicSkillWnd(...args); }
    public createGMQuestWnd(...args: ConstructorParameters<typeof NCGMQuestWnd>): GMQuestWndView_T { return new NCGMQuestWnd(...args); }
    public createGMStoreWnd(...args: ConstructorParameters<typeof NCGMStoreWnd>): GMStoreWndView_T { return new NCGMStoreWnd(...args); }
    public createGMWnd(...args: ConstructorParameters<typeof NCGMWnd>): GMWndView_T { return new NCGMWnd(...args); }
    public createHennaInfoWnd(...args: ConstructorParameters<typeof NCHennaInfoWnd>): HennaInfoWndView_T { return new NCHennaInfoWnd(...args); }
    public createHennaListWnd(...args: ConstructorParameters<typeof NCHennaListWnd>): HennaListWndView_T { return new NCHennaListWnd(...args); }
    public createHeroTowerWnd(...args: ConstructorParameters<typeof NCHeroTowerWnd>): HeroTowerWndView_T { return new NCHeroTowerWnd(...args); }
    public createInventoryWnd(...args: ConstructorParameters<typeof NCInventoryWnd>): InventoryWndView_T { return new NCInventoryWnd(...args); }
    public createItemEnchantWnd(...args: ConstructorParameters<typeof NCItemEnchantWnd>): ItemEnchantWndView_T { return new NCItemEnchantWnd(...args); }
    public createLoadingWnd(...args: ConstructorParameters<typeof NCLoadingWnd>): LoadingWndView_T { return new NCLoadingWnd(...args); }
    public createLobbyWnd(...args: ConstructorParameters<typeof NCLobbyWnd>): LobbyWndView_T { return new NCLobbyWnd(...args); }
    public createLoginServerWnd(...args: ConstructorParameters<typeof NCLoginServerWnd>): LoginServerWndView_T { return new NCLoginServerWnd(...args); }
    public createReplayLogoWnd(...args: ConstructorParameters<typeof NCReplayLogoWnd>): ReplayLogoWndView_T { return new NCReplayLogoWnd(...args); }
    public createReplayWnd(...args: ConstructorParameters<typeof NCReplayWnd>): ReplayWndView_T { return new NCReplayWnd(...args); }
    public createLoginWnd(...args: ConstructorParameters<typeof NCLoginWnd>): LoginWndView_T { return new NCLoginWnd(...args); }
    public createMacroWnd(...args: ConstructorParameters<typeof NCMacroWnd>): MacroWndView_T { return new NCMacroWnd(...args); }
    public createMainWnd(...args: ConstructorParameters<typeof NCMainWnd>): MainWndView_T { return new NCMainWnd(...args); }
    public createManorShopWnd(...args: ConstructorParameters<typeof NCManorShopWnd>): ManorShopWndView_T { return new NCManorShopWnd(...args); }
    public createTownMapWnd(...args: ConstructorParameters<typeof NTownMapWnd>): TownMapWndView_T { return new NTownMapWnd(...args); }
    public createMapWnd(...args: ConstructorParameters<typeof NCMapWnd>): MapWndView_T { return new NCMapWnd(...args); }
    public createMatchWnd(...args: ConstructorParameters<typeof NCMatchWnd>): MatchWndView_T { return new NCMatchWnd(...args); }
    public createMenuWnd(...args: ConstructorParameters<typeof NCMenuWnd>): MenuWndView_T { return new NCMenuWnd(...args); }
    public createMessageWnd(...args: ConstructorParameters<typeof NCMessageWnd>): MessageWndView_T { return new NCMessageWnd(...args); }
    public createNPCHtmlViewer(...args: ConstructorParameters<typeof NCNPCHtmlViewer>): NPCHtmlViewerView_T { return new NCNPCHtmlViewer(...args); }
    public createObserverWnd(...args: ConstructorParameters<typeof NCObserverWnd>): ObserverWndView_T { return new NCObserverWnd(...args); }
    public createOlympiadControlWnd(...args: ConstructorParameters<typeof NCOlympiadControlWnd>): OlympiadControlWndView_T { return new NCOlympiadControlWnd(...args); }
    public createOlympiadPlayerWnd(...args: ConstructorParameters<typeof NCOlympiadPlayerWnd>): OlympiadPlayerWndView_T { return new NCOlympiadPlayerWnd(...args); }
    public createOlympiadTargetWnd(...args: ConstructorParameters<typeof NCOlympiadTargetWnd>): OlympiadTargetWndView_T { return new NCOlympiadTargetWnd(...args); }
    public createOptionWnd(...args: ConstructorParameters<typeof NCOptionWnd>): OptionWndView_T { return new NCOptionWnd(...args); }
    public createPartyRoomMakingWnd(...args: ConstructorParameters<typeof NCPartyRoomMakingWnd>): PartyRoomMakingWndView_T { return new NCPartyRoomMakingWnd(...args); }
    public createPartyRoomWnd(...args: ConstructorParameters<typeof NCPartyRoomWnd>): PartyRoomWndView_T { return new NCPartyRoomWnd(...args); }
    public createPawnCreateWnd(...args: ConstructorParameters<typeof NCPawnCreateWnd>): PawnCreateWndView_T { return new NCPawnCreateWnd(...args); }
    public createCalcWnd(...args: ConstructorParameters<typeof NCCalcWnd>): CalcWndView_T { return new NCCalcWnd(...args); }
    public createTutorialViewerWnd(...args: ConstructorParameters<typeof NCTutorialViewerWnd>): TutorialViewerWndView_T { return new NCTutorialViewerWnd(...args); }
    public createMailBtn(layer: NDomLayer): EffectButtonView_T { return new NCEffectButtonWnd(layer, EffectButton_T.Mail); }
    public createQuestBtn(layer: NDomLayer): EffectButtonView_T { return new NCEffectButtonWnd(layer, EffectButton_T.Quest); }
    public createTutorialBtn(layer: NDomLayer): EffectButtonView_T { return new NCEffectButtonWnd(layer, EffectButton_T.Tutorial); }
    public createXMasSealWnd(...args: ConstructorParameters<typeof NCXMasSealWnd>): XMasSealWndView_T { return new NCXMasSealWnd(...args); }
    public createManorSeedSettingWnd(...args: ConstructorParameters<typeof NCManorSeedInfoSettingWnd>): ManorSeedSettingWndView_T { return new NCManorSeedInfoSettingWnd(...args); }
    public createManorCropSettingWnd(...args: ConstructorParameters<typeof NCManorCropInfoSettingWnd>): ManorCropSettingWndView_T { return new NCManorCropInfoSettingWnd(...args); }
    public createManorInfoWnd(...args: ConstructorParameters<typeof NCManorInfoWnd>): ManorInfoWndView_T { return new NCManorInfoWnd(...args); }
    public createManorCropSellWnd(...args: ConstructorParameters<typeof NCManorCropSellWnd>): ManorCropSellWndView_T { return new NCManorCropSellWnd(...args); }
    public createSiegeInfoWnd(...args: ConstructorParameters<typeof NCSiegeInfoMainWnd>): SiegeInfoWndView_T { return new NCSiegeInfoMainWnd(...args); }
    public createPartyWnd(...args: ConstructorParameters<typeof NCPartyWnd>): PartyWndView_T { return new NCPartyWnd(...args); }
    public createPetStatusWnd(...args: ConstructorParameters<typeof NCPetStatusWnd>): PetStatusWndView_T { return new NCPetStatusWnd(...args); }
    public createPetWnd(...args: ConstructorParameters<typeof NCPetWnd>): PetWndView_T { return new NCPetWnd(...args); }
    public createPlayerStatusWnd(...args: ConstructorParameters<typeof NCPlayerStatusWnd>): PlayerStatusWndView_T { return new NCPlayerStatusWnd(...args); }
    public createPledgePowerWnd(...args: ConstructorParameters<typeof NCPledgePowerWnd>): PledgePowerWndView_T { return new NCPledgePowerWnd(...args); }
    public createPrivateBuyWnd(...args: ConstructorParameters<typeof NCPrivateBuyWnd>): PrivateBuyWndView_T { return new NCPrivateBuyWnd(...args); }
    public createPrivateShopWnd(...args: ConstructorParameters<typeof NCPrivateShopWnd>): PrivateShopWndView_T { return new NCPrivateShopWnd(...args); }
    public createQuestListInfoWnd(...args: ConstructorParameters<typeof NCQuestListInfoWnd>): QuestListInfoWndView_T { return new NCQuestListInfoWnd(...args); }
    public createQuestWnd(...args: ConstructorParameters<typeof NCQuestWnd>): QuestWndView_T { return new NCQuestWnd(...args); }
    public createRecipeBookWnd(...args: ConstructorParameters<typeof NCRecipeBookWnd>): RecipeBookWndView_T { return new NCRecipeBookWnd(...args); }
    public createRecipeBuyListWnd(...args: ConstructorParameters<typeof NCRecipeBuyListWnd>): RecipeBuyListWndView_T { return new NCRecipeBuyListWnd(...args); }
    public createRecipeBuyManufactureWnd(...args: ConstructorParameters<typeof NCRecipeBuyManufactureWnd>): RecipeBuyManufactureWndView_T { return new NCRecipeBuyManufactureWnd(...args); }
    public createRecipeManufactureWnd(...args: ConstructorParameters<typeof NCRecipeManufactureWnd>): RecipeManufactureWndView_T { return new NCRecipeManufactureWnd(...args); }
    public createRecipeShopWnd(...args: ConstructorParameters<typeof NCRecipeShopWnd>): RecipeShopWndView_T { return new NCRecipeShopWnd(...args); }
    public createRecipeTreeWnd(...args: ConstructorParameters<typeof NCRecipeTreeWnd>): RecipeTreeWndView_T { return new NCRecipeTreeWnd(...args); }
    public createRestartMenuWnd(...args: ConstructorParameters<typeof NCRestartMenuWnd>): RestartMenuWndView_T { return new NCRestartMenuWnd(...args); }
    public createSSQMainBoard(...args: ConstructorParameters<typeof NCSSQMainBoard>): SSQMainBoardView_T { return new NCSSQMainBoard(...args); }
    public createSelectDeliverWnd(...args: ConstructorParameters<typeof NCSelectDeliverWnd>): SelectDeliverWndView_T { return new NCSelectDeliverWnd(...args); }
    public createShopWnd(...args: ConstructorParameters<typeof NCShopWnd>): ShopWndView_T { return new NCShopWnd(...args); }
    public createShortCutWnd(...args: ConstructorParameters<typeof NCShortCutWnd>): ShortCutWndView_T { return new NCShortCutWnd(...args); }
    public createSkillWnd(...args: ConstructorParameters<typeof NCSkillWnd>): SkillWndView_T { return new NCSkillWnd(...args); }
    public createStoreWnd(...args: ConstructorParameters<typeof NCStoreWnd>): StoreWndView_T { return new NCStoreWnd(...args); }
    public createSummonedWnd(...args: ConstructorParameters<typeof NCSummonedWnd>): SummonedWndView_T { return new NCSummonedWnd(...args); }
    public createSystemMenuWnd(...args: ConstructorParameters<typeof NCSystemMenuWnd>): SystemMenuWndView_T { return new NCSystemMenuWnd(...args); }
    public createTargetStatusWnd(...args: ConstructorParameters<typeof NCTargetStatusWnd>): TargetStatusWndView_T { return new NCTargetStatusWnd(...args); }
    public createTradeWnd(...args: ConstructorParameters<typeof NCTradeWnd>): TradeWndView_T { return new NCTradeWnd(...args); }
    public createTrainWnd(...args: ConstructorParameters<typeof NCTrainWnd>): TrainWndView_T { return new NCTrainWnd(...args); }
    public createVIPShopWnd(...args: ConstructorParameters<typeof NCVIPShopWnd>): VIPShopWndView_T { return new NCVIPShopWnd(...args); }
    public createZoneTitleWnd(...args: ConstructorParameters<typeof NCZoneTitleWnd>): ZoneTitleWndView_T { return new NCZoneTitleWnd(...args); }
    public createRecordMark(...args: ConstructorParameters<typeof RecordMark>): RecordMarkView_T { return new RecordMark(...args); }
}

export default Skin;
