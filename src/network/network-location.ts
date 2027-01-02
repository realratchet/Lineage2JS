import type { Vector3 } from "three";
import type * as GamePackets from "@chronicle/network/game-packets";

export function setVector(target: Vector3, location: GamePackets.Location_T): Vector3 { return target.set(location.x, location.y, location.z); }
