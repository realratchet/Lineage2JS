import UObject from "./un-object";
import FVector from "./un-vector";
import type { APackage, UExport } from "@l2js/core";

export { PolyFlags_T } from "./contracts/zone";

type FPoly_T = { normal: FVector, vertices: FVector[] };


// abstract class FPoly extends UObject {
    // public base: FVector = new FVector();
    // public normal: FVector = new FVector();
    // public textureU: FVector = new FVector();
    // public textureV: FVector = new FVector();
    // public vertices: FVector[];
    // public flags: number;
    // public actor: UObject = null;
    // public texture: UMaterial = null;
    // public link: number;
    // public brushPoly: number;
    // public name: string;
    // public panU: number;
    // public panV: number;

    // public load(pkg: UPackage): this {
    //     const vcount = pkg.read("compat32");

    //     debugger;

    //     console.assert(vcount >= 0);

    //     this.base.load(pkg);
    //     this.normal.load(pkg);
    //     this.textureU.load(pkg);
    //     this.textureV.load(pkg);

    //     this.vertices = new Array(vcount);

    //     for (let i = 0; i < vcount; i++)
    //         this.vertices[i] = new FVector().load(pkg);

    //     this.flags = pkg.read("uint32");

    //     const actorId = pkg.read("compat32");
    //     const textureId = pkg.read("compat32");
    //     const nameId = pkg.read("compat32");

    //     this.name = pkg.nameTable[nameId].name as string;
    //     this.link = pkg.read("compat32");
    //     this.brushPoly = pkg.read("compat32");

    //     this.panU = pkg.read("int16");
    //     this.panV = pkg.read("int16");

    //     pkg.seek(4);

    //     // debugger;

    //     if (actorId !== 0) debugger;

    //     const offset = pkg.tell();
    //     if (actorId !== 0) this.promisesLoading.push(new Promise<void>(async resolve => {
    //         this.actor = await pkg.fetchObject<UObject>(actorId);
    //         resolve();
    //     }));
    //     if (textureId !== 0) this.promisesLoading.push(new Promise<void>(async resolve => {
    //         this.texture = await pkg.fetchObject<UMaterial>(textureId);
    //         resolve();
    //     }));
    //     pkg.seek(offset, "set");

    //     // debugger;

    //     return this;
    // }

    // // public async decodeMesh(): Promise<Mesh> {

    // //     const flags = this.flags;

    // //     const isInvisible = flags & PolyFlags_T.PF_Invisible;
    // //     const isNotSolid = flags & PolyFlags_T.PF_NotSolid;
    // //     const isUnk0 = flags & 0x00000080;
    // //     const isUnk1 = flags & PolyFlags_T.PF_Unk1;
    // //     const isUnk2 = flags & PolyFlags_T.PF_Unk2;
    // //     const isSheet = this.name === "Sheet";
    // //     const vcount = this.vertices.length;

    // //     if (isInvisible || isNotSolid || isUnk0 || isUnk1 || isUnk2 || isSheet || vcount === 0) return null;

    // //     const uvs = [], normals = [], positions = [];

    // //     for (let vertex of this.vertices) {
    // //         const [tu, tv] = [this.textureU, this.textureV].map(vtex => vertex.sub(this.base).dot(vtex) / 128);

    // //         uvs.push(tu, tv);
    // //         normals.push(this.normal.vector.x, this.normal.vector.z, this.normal.vector.y);
    // //         positions.push(vertex.vector.x, vertex.vector.z, vertex.vector.y);
    // //     }

    // //     const attrUvs = new Float32BufferAttribute(uvs, 2);
    // //     const attrNormals = new Float32BufferAttribute(normals, 3);
    // //     const attrPositions = new Float32BufferAttribute(positions, 3);
    // //     const geometry = new BufferGeometry();

    // //     geometry.setAttribute("uv", attrUvs);
    // //     geometry.setAttribute("normal", attrNormals);
    // //     geometry.setAttribute("position", attrPositions);

    // //     const fanGeo = BufferGeometryUtils.toTrianglesDrawMode(geometry, TriangleFanDrawMode);
    // //     const materials = await this.texture?.decodeMaterial();

    // //     const mesh = new Mesh(fanGeo, materials);

    // //     mesh.name = this.name || "";

    // //     return mesh;
    // // }
// }

export abstract class UPolys extends UObject {
    declare protected polys: FPoly_T[];

    protected doLoad(pkg: APackage, exp: UExport): void {
        super.doLoad(pkg, exp);

        const count = pkg.read("int32");
        pkg.read("int32");
        const version = pkg.header.getArchiveFileVersion(), licensee = pkg.header.getLicenseeVersion();
        this.polys = new Array(count);

        for (let i = 0; i < count; i++) {
            const vertexCount = pkg.read("compat32");
            pkg.seek(12);
            const normal = FVector.make().load(pkg);
            pkg.seek(24);

            const vertices: FVector[] = new Array(vertexCount);
            for (let j = 0; j < vertexCount; j++)
                vertices[j] = FVector.make().load(pkg);

            pkg.read("uint32");
            for (let j = 0; j < 5; j++) pkg.read("compat32");
            if (version < 78 || version >= 106) pkg.seek(4);
            if (licensee >= 22) pkg.seek(4);

            this.polys[i] = { normal, vertices };
        }

        this.readHead = pkg.tell();
    }

    public getPolygon(index: number): FPoly_T {
        const poly = this.polys[index];
        if (!poly) throw new Error(`Polys '${this.objectName}' has no polygon ${index}.`);
        return poly;
    }

    // protected polyList: FPoly[];

    // protected doLoad(pkg: UPackage, exp: UExport): this {
    //     pkg.seek(this.readHead, "set");


    //     super.doLoad(pkg, exp);

    //     // console.log(`offset: ${pkg.tell() - startOffset}, left: ${exp.size - (pkg.tell() - startOffset)}`);


    //     // super.load(pkg, exp);

    //     const dbNum = pkg.read("int32");
    //     const dbMax = pkg.read("int32");

    //     // console.log(`offset: ${pkg.tell() - startOffset}, left: ${exp.size - (pkg.tell() - startOffset)}`);

    //     this.polyList = new Array(dbMax);

    //     // debugger;

    //     for (let i = 0; i < dbMax; i++) {
    //         // this.polyList[i] = await new FPoly().load(pkg);
    //         // console.log(`offset: ${pkg.tell() - startOffset}, left: ${exp.size - (pkg.tell() - startOffset)}`);
    //     }

    //     // console.log(`offset: ${pkg.tell() - startOffset}, left: ${exp.size - (pkg.tell() - startOffset)}`);

    //     // console.assert((exp.size - (pkg.tell() - startOffset)) === 0);

    //     // debugger;

    //     return this;
    // }

    // // public async decodePolys(): Promise<Group> {
    // //     const group = new Group();

    // //     for (let poly of this.polyList) {
    // //         const mesh = await poly.decodeMesh();

    // //         if (mesh) group.add(mesh);

    // //         if (poly.actor)
    // //             debugger;
    // //     }

    // //     return group;
    // // }
}

export default UPolys;
