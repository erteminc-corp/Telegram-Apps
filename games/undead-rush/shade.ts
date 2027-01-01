// Shadows of the head lamps: one small picture of what the lamps see, drawn with the same shapes and no colour.
import * as THREE from "three";
import { U, depthOf, earth, river, sky } from "./mats";


const LAYER = 1;
export class HeadShade {
  /** width of the picture, 0 for no shadows */
  size = 0;
  calls = 0;
  private cam = new THREE.PerspectiveCamera(40, 2, 0.6, 66);
  private rt: THREE.WebGLRenderTarget | null = null;
  private list: { o: THREE.Mesh; lit: THREE.Material; flat: THREE.Material }[] = [];
  private flats = new Map<THREE.Material, THREE.RawShaderMaterial>();
  private aim = new THREE.Vector3();
  constructor(private gl: THREE.WebGLRenderer) {
    this.cam.layers.set(LAYER);
  }
  /** Everything under this object throws a shadow. */
  add(root: THREE.Object3D) {
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.RawShaderMaterial)) return;
      const lit = o.material;
      if (lit.transparent || lit === earth || lit === river || lit === sky) return;
      let flat = this.flats.get(lit);
      if (!flat) this.flats.set(lit, (flat = depthOf(lit)));
      o.layers.enable(LAYER);
      this.list.push({ o, lit, flat });
    });
  }
  render(scene: THREE.Scene) {
    if (!this.size) {
      this.drop();
      return;
    }
    if (!this.rt || this.rt.width !== this.size) {
      this.drop();
      const d = new THREE.DepthTexture(this.size, this.size / 2, THREE.UnsignedIntType);
      d.compareFunction = THREE.LessEqualCompare;
      d.minFilter = d.magFilter = THREE.LinearFilter;
      this.rt = new THREE.WebGLRenderTarget(this.size, this.size / 2, { depthTexture: d, generateMipmaps: false });
    }
    const c = this.cam,
      gl = this.gl;
    c.position.copy(U.uLamp.value);
    c.lookAt(this.aim.copy(U.uLamp.value).add(U.uDir.value));
    c.updateMatrixWorld();
    U.uShadM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    for (const q of this.list) q.o.material = q.flat;
    U.uShad.value = null;
    const was = gl.info.render.calls;
    gl.setRenderTarget(this.rt);
    gl.clear(false, true, false);
    gl.render(scene, c);
    gl.setRenderTarget(null);
    this.calls = gl.info.render.calls - was;
    U.uShad.value = this.rt.depthTexture;
    for (const q of this.list) q.o.material = q.lit;
  }
  private drop() {
    U.uShad.value = null;
    this.rt?.depthTexture?.dispose();
    this.rt?.dispose();
    this.rt = null;
  }
}
