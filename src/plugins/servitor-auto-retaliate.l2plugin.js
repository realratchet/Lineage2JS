const SummonAttack = 22, SummonStatus = 1;

export default function main() {
    let servitorId = 0, targetId = 0, requestedAt = 0;

    return {
        id: "servitor-auto-retaliate",
        name: "Servitor Auto-Retaliate",
        version: 1,
        actionShortcut: SummonAttack,
        stopOn: ["servitorCommand"],
        handle(event, state, api) {
            if (!state.armed) {
                servitorId = targetId = requestedAt = 0;
                return;
            }

            const servitor = state.servitor;
            if (!servitor.alive || servitor.statusType !== SummonStatus || servitorId && servitorId !== servitor.objectId) {
                api.stop("", false);
                return;
            }

            servitorId = servitor.objectId;
            const masterAttackers = servitor.attackers.filter(attack => attack.targetIds.includes(servitor.masterId));
            const attackers = masterAttackers.length ? masterAttackers : servitor.attackers.filter(attack => attack.targetIds.includes(servitorId));
            const target = attackers.find(attack => attack.objectId === targetId) ?? attackers.reduce((latest, attack) => !latest || attack.time > latest.time ? attack : latest, null);
            const now = performance.now();

            if (!target) targetId = 0;
            else if (target.objectId !== targetId || servitor.targetId !== targetId && now - requestedAt >= 1500) {
                targetId = target.objectId;
                requestedAt = now;
                api.attackWithServitor(targetId);
            }

            api.wakeAfter(250);
        }
    };
}
