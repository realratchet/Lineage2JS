declare const HAS_PAWN_WASM: boolean;

export const hasPawnWasm = typeof HAS_PAWN_WASM === "undefined" || HAS_PAWN_WASM;
export const usePawnWasm = hasPawnWasm && (typeof location === "undefined" || new URLSearchParams(location.search).get("wasmPawns") !== "0");
