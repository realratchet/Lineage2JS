import type { Vector3Arr } from "../library-types";

export function getRelativeTrailOffset(properties: Map<string, any>): Vector3Arr { return properties.get("RelativeTrailOffset"); }

export function setRelativeTrailRadius(properties: Map<string, any>, radius: number): void { properties.get("RelativeTrailOffset")[0] = radius; }
