import UParticleEmitter, { type IEmitterDecodeInfo } from "@chronicle/assets/unreal/emitters/un-particle-emitter"
import type { UStaticMesh } from "../static-mesh/un-static-mesh";
import type { DecodeLibraryBuilder } from "../decode-library-builder";

export type IMeshEmitterDecodeInfo = IEmitterDecodeInfo & {
    type: "MeshEmitter",
    mesh: { geometry: string, materials: string },
    useMeshBlendMode: boolean,
    renderTwoSided: boolean,
    useParticleColor: boolean
};

export abstract class UMeshEmitter extends UParticleEmitter {
    declare protected mesh: UStaticMesh;
    declare protected useMeshBlendMode: boolean;
    declare protected renderTwoSided: boolean;
    declare protected useParticleColor: boolean;

    public getPropertyMap(): Record<string, string> {
        return Object.assign({}, super.getPropertyMap(), {
            "StaticMesh": "mesh",
            "UseMeshBlendMode": "useMeshBlendMode",
            "RenderTwoSided": "renderTwoSided",
            "UseParticleColor": "useParticleColor"
        });
    }

    public getDecodeInfo(builder: DecodeLibraryBuilder) {
        if (!this.mesh) {
            console.warn(`MeshEmitter '${this.objectName}' has no static mesh, skipping`);
            return null;
        }

        return Object.assign(super.getDecodeInfo(builder), {
            type: "MeshEmitter",
            mesh: builder.pullStaticMesh(this.mesh),
            useMeshBlendMode: this.useMeshBlendMode,
            renderTwoSided: this.renderTwoSided,
            useParticleColor: this.useParticleColor
        });
    }
}

export default UMeshEmitter;
