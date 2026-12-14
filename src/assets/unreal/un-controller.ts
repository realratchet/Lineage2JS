import UAActor from "./un-aactor"

export { PMoveType_T } from "./contracts/pawn";

export abstract class UController extends UAActor { }
export abstract class UPlayerController extends UController { }
export abstract class ULineagePlayerController extends UPlayerController { }

export default UController;
