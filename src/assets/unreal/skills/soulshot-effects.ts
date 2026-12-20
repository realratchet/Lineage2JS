import UConfigLocalization from "../conf-files/un-conf-localization";
import type { SoulShotEffects_T } from "./skill-visual-definition";

const fishingVelocityScale = Math.fround(1 / 3);

let cacheSoulShot: UConfigLocalization = null;

export async function getSoulShotEffects(id: number): Promise<SoulShotEffects_T> {
    // SpawnNTransientEffect 0x799053 / 0x79905b / 0x79934a / 0x7997b5.
    const fishing = id >= 2181 && id <= 2186;
    const grade = fishing ? id - 2181 : [2039, 2047, 2061].includes(id) ? 0 : id >= 2150 && id <= 2164 ? (id - 2150) % 5 + 1 : -1;

    if (grade < 0) return null;
    if (!cacheSoulShot) {
        const config = await new UConfigLocalization("assets/system/soulshot.int").decode();

        await config.load();
        cacheSoulShot = config;
    }

    const properties = cacheSoulShot.getProperties(["None", "D", "C", "B", "A", "S"][grade]);
    const prefix = fishing || id === 2039 || id >= 2150 && id <= 2154 ? "" : "Spirit";
    const sticks = properties.find(property => property.name === `${prefix}OnSticks`);
    const books = properties.find(property => property.name === `${prefix}OnBooks`);

    if (!sticks || !books) throw new Error(`Soulshot '${id}' has no charging effects.`);
    const hands = ["HAND", "1HS", "2HS", "DUAL", "POLE", "BOW", "THROW", "DUALFIST"].map(type => {
        const properties = cacheSoulShot.getProperties(type);

        return ["LH", "RH"].map(hand => {
            const property = properties.find(property => property.name === hand);
            const mode = property ? parseInt(property.value, 10) : NaN;

            if (![-1, 0, 1].includes(mode)) throw new Error(`Soulshot weapon '${type}.${hand}' has invalid mode '${mode}'.`);
            return fishing && hand === "LH" ? -1 : mode;
        });
    });
    // SpawnNTransientEffect 0x104c9cc7 scales fishing-rod metadata; an absent length retains30.
    return { sticks: sticks.value, books: books.value, hands, velocityScale: fishing ? fishingVelocityScale : 1 };
}
