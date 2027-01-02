const Fishing = 1312, Pumping = 1313, Reeling = 1314;
const FishingShots = [6535, 6536, 6537, 6538, 6539, 6540];
const BaitOnHookBeforeFishing = 1454, CannotFishHere = 1457;
const MaxCastRefusals = 10;

export default function main() {
    let recastAt = 0, charged = false, rodObjectId = 0, refusals = 0;

    function chargeShot(state, api) {
        const rod = state.equipment.rightHand;

        if ((rod?.objectId ?? 0) !== rodObjectId) {
            rodObjectId = rod?.objectId ?? 0;
            charged = false;
        }
        if (charged || rod?.weaponType !== "FishingRod") return;

        const shot = state.toggledItems.find(id => state.items[id].grade === rod.grade && state.items[id].count > 0);

        if (!shot) return;

        api.useItem(shot);
        charged = true;
    }

    function handle(event, state, api, message) {
        if (event === "itemToggle" && message.enabled) charged = false;
        if (event === "fishing" && state.fishing?.animation) charged = false; // FishingSkill clears the charge before ExFishingHpRegen
        chargeShot(state, api);

        if (!state.armed) {
            recastAt = refusals = 0;
            return;
        }

        if (event === "systemMessage" && (message.id !== CannotFishHere || ++refusals >= MaxCastRefusals)) {
            api.stop("", false);
            return;
        }

        if (event === "skillFailed") return;
        if (state.fishing) refusals = 0;
        if (event === "fishingEnd") recastAt = performance.now() + 300;
        if (state.pendingSkill) return;

        if (![Fishing, Pumping, Reeling].every(id => state.knownSkills.includes(id))) {
            api.stop("Learn Fishing, Pumping, and Reeling");
            return;
        }
        const { rightHand, leftHand } = state.equipment;

        if (rightHand?.weaponType !== "FishingRod") {
            api.stop("Equip a fishing rod");
            return;
        }

        if (!state.fishing) {
            const delay = Math.max(recastAt - performance.now(), state.skillReuse[Fishing]);

            if (delay > 0) api.wakeAfter(delay);
            else if (leftHand?.etcType !== "Lure" || !leftHand.count) api.stop(BaitOnHookBeforeFishing);
            else if (state.readySkills.includes(Fishing)) api.useSkill(Fishing);
            return;
        }

        if (!state.fishing.fighting || state.fishing.time <= 0 || state.fishing.hp <= 0) return;

        const id = state.fishing.mode === "resisting" ? Reeling : Pumping;

        if (state.readySkills.includes(id)) api.useSkill(id);
    }

    return {
        id: "auto-fishing", name: "Auto Fishing", version: 1, minimumChronicle: "c4",
        shortcut: Fishing, skills: [Fishing, Pumping, Reeling], items: FishingShots,
        events: ["fishing", "fishingEnd", "inventory"],
        stopOn: ["playerMove", "playerAttacked", "playerDamaged", "playerTeleported"],
        systemMessages: [1453, 1454, 1455, 1456, 1457, 1458, 1459, 1638],
        handle
    };
}
