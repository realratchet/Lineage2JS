import { APackage, UExport } from "@l2js/core";
import FZoneInfo, { type IBaseZoneDecodeInfo } from "./un-zone-info";
import type { DecodeLibrary } from "./decode-library";
import type { DecodeLibraryBuilder } from "./decode-library-builder";

export type LensFlareDecodeInfo_T = { texture: string, offset: number, scale: number };

export abstract class USkyZoneInfo extends FZoneInfo/* implements IInfo*/ {
    declare public readonly isSkyZoneInfo: boolean;

    protected postLoad(pkg: APackage, _exp: UExport): void {
        (this as any).isSkyZoneInfo = true;
        this.levelInfo.setSkyZoneInfo(this);

        return super.postLoad(pkg, _exp);
    }

    public getDecodeInfo(library: DecodeLibrary): IBaseZoneDecodeInfo {
        const info = super.getDecodeInfo(library);
        info.type = "Sky";
        return info;
    }

    public getLensFlareDecodeInfo(builder: DecodeLibraryBuilder): LensFlareDecodeInfo_T[] {
        const flares: LensFlareDecodeInfo_T[] = [];

        for (let i = 0; i < 12; i++) {
            const texture = this.lensFlare[i];
            if (!texture) continue;

            flares.push({ texture: builder.pullMaterial(texture), offset: this.lensFlareOffset[i], scale: this.lensFlareScale[i] });
        }

        return flares;
    }
}

export default USkyZoneInfo;
