import type { CrystalGrade_T } from "@chronicle/assets/decode-worker/decode-protocol";

export const arrGradeSymbols = ["", "graded", "gradec", "gradeb", "gradea", "grades"]; // 0x1006b440, table 0x10242504.

export function getCrystalGradeSymbol(grade: CrystalGrade_T): string { return arrGradeSymbols[grade]; }

export default getCrystalGradeSymbol;
