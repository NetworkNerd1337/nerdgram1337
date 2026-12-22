declare module "three" {
  export class Color {
    constructor(color: string);
  }
  export class Scene {
    constructor();
    background: Color | null;
    environment: Texture | null;
    environmentIntensity: number;
    add(object: Object3D): void;
    remove(object: Object3D): void;
  }
  export class Object3D {
    position: Vector3;
    rotation: { x: number; y: number; z: number };
    scale: Vector3;
    visible: boolean;
    renderOrder: number;
    frustumCulled: boolean;
    castShadow: boolean;
    receiveShadow: boolean;
    userData: { id?: string };
    add(object: Object3D): void;
    lookAt(target: Vector3): void;
  }
  export class Vector3 {
    constructor(x?: number, y?: number, z?: number);
    x: number;
    y: number;
    z: number;
    set(x: number, y: number, z: number): this;
    copy(other: Vector3): this;
    project(camera: Object3D): this;
    add(other: Vector3): this;
    sub(other: Vector3): this;
    multiplyScalar(value: number): this;
    length(): number;
    normalize(): this;
    clone(): Vector3;
  }
  export class PerspectiveCamera extends Object3D {
    constructor(fov?: number, aspect?: number, near?: number, far?: number);
    aspect: number;
    near: number;
    far: number;
    updateProjectionMatrix(): void;
  }
  export class WebGLRenderer {
    constructor(options?: { canvas?: HTMLCanvasElement; antialias?: boolean; alpha?: boolean });
    setPixelRatio(value: number): void;
    setSize(width: number, height: number, updateStyle?: boolean): void;
    render(scene: Scene, camera: Camera): void;
    dispose(): void;
    shadowMap: { enabled: boolean; autoUpdate: boolean; needsUpdate: boolean };
    domElement: HTMLCanvasElement;
  }
  export class Camera extends Object3D {}
  export class BufferGeometry {
    index: object | null;
    getAttribute(name: string): { array: ArrayLike<number> };
    toNonIndexed(): BufferGeometry;
    rotateX(angle: number): this;
    rotateY(angle: number): this;
    rotateZ(angle: number): this;
    translate(x: number, y: number, z: number): this;
    setAttribute(name: string, attribute: Float32BufferAttribute): void;
    boundingSphere: { radius: number } | null;
    dispose(): void;
  }
  export class Float32BufferAttribute {
    constructor(array: number[], itemSize: number);
  }
  export class Material {
    needsUpdate: boolean;
    dispose(): void;
  }
  export const DoubleSide: number;
  export class MeshBasicMaterial extends Material {
    constructor(options?: { color?: string | number | Color; map?: Texture; transparent?: boolean; opacity?: number; depthWrite?: boolean; side?: number });
    color: Color;
    opacity: number;
    transparent: boolean;
    side: number;
  }
  export class MeshStandardMaterial extends Material {
    constructor(options?: {
      color?: string | number | Color;
      map?: Texture;
      roughness?: number;
      roughnessMap?: Texture;
      metalness?: number;
      metalnessMap?: Texture;
      emissiveMap?: Texture;
      emissive?: string | number | Color;
      emissiveIntensity?: number;
      transparent?: boolean;
      opacity?: number;
    });
    color: Color;
    map: Texture | null;
    emissiveMap: Texture | null;
    emissive: Color;
    emissiveIntensity: number;
    opacity: number;
    transparent: boolean;
  }
  export class ShaderMaterial<U extends Record<string, { value: unknown }> = Record<string, { value: unknown }>> extends Material {
    constructor(options: {
      vertexShader: string;
      fragmentShader: string;
      uniforms: U;
      side?: number;
      transparent?: boolean;
      depthWrite?: boolean;
    });
    uniforms: U;
  }
  export class ShadowMaterial extends Material {
    constructor(options?: { transparent?: boolean; opacity?: number; depthWrite?: boolean });
    opacity: number;
  }
  export class LineBasicMaterial extends Material {
    constructor(options?: { color?: string | number | Color; transparent?: boolean });
    color: Color;
    transparent: boolean;
    opacity: number;
  }
  export class SpriteMaterial extends Material {
    constructor(options?: { map?: CanvasTexture; transparent?: boolean; depthTest?: boolean });
    opacity: number;
    transparent: boolean;
  }
  export class BoxGeometry extends BufferGeometry {
    constructor(width?: number, height?: number, depth?: number);
  }
  export class SphereGeometry extends BufferGeometry {
    constructor(radius?: number, widthSegments?: number, heightSegments?: number);
  }
  export class CylinderGeometry extends BufferGeometry {
    constructor(radiusTop?: number, radiusBottom?: number, height?: number, radialSegments?: number);
  }
  export class CircleGeometry extends BufferGeometry {
    constructor(radius?: number, segments?: number);
  }
  export class RingGeometry extends BufferGeometry {
    constructor(innerRadius?: number, outerRadius?: number, thetaSegments?: number, phiSegments?: number, thetaStart?: number, thetaLength?: number);
  }
  export class PlaneGeometry extends BufferGeometry {
    constructor(width?: number, height?: number);
  }
  export class TorusGeometry extends BufferGeometry {
    constructor(radius?: number, tube?: number, radialSegments?: number, tubularSegments?: number, arc?: number);
  }
  export class Shape {
    constructor();
    moveTo(x: number, y: number): this;
    lineTo(x: number, y: number): this;
    quadraticCurveTo(cx: number, cy: number, x: number, y: number): this;
    closePath(): this;
  }
  export class ExtrudeGeometry extends BufferGeometry {
    constructor(
      shape: Shape,
      options?: { depth?: number; bevelEnabled?: boolean; bevelThickness?: number; bevelSize?: number; bevelSegments?: number; curveSegments?: number },
    );
  }
  export class AmbientLight extends Object3D {
    constructor(color?: string | number | Color, intensity?: number);
    color: Color;
    intensity: number;
  }
  export class DirectionalLight extends Object3D {
    constructor(color?: string | number | Color, intensity?: number);
    color: Color;
    intensity: number;
    target: Object3D;
    shadow: {
      mapSize: Vector2;
      bias: number;
      normalBias: number;
      radius: number;
      camera: { left: number; right: number; top: number; bottom: number; near: number; far: number };
    };
  }
  export class Mesh extends Object3D {
    constructor(geometry?: BufferGeometry, material?: Material);
    geometry: BufferGeometry;
    material: Material;
    userData: { id?: string };
  }
  export class LineSegments extends Object3D {
    constructor(geometry?: BufferGeometry, material?: Material);
  }
  export class Line extends Object3D {
    constructor(geometry?: BufferGeometry, material?: Material);
    material: Material;
  }
  export class Sprite extends Object3D {
    constructor(material?: SpriteMaterial);
    material: SpriteMaterial;
    scale: Vector3;
    userData: { id?: string };
  }
  export class Texture {
    needsUpdate: boolean;
    colorSpace: string;
    anisotropy: number;
    dispose(): void;
  }
  export class CanvasTexture extends Texture {
    constructor(image: HTMLCanvasElement);
  }
  export class DataTexture extends Texture {
    constructor(data: Uint8Array, width: number, height: number);
  }
  export class PMREMGenerator {
    constructor(renderer: WebGLRenderer);
    fromScene(scene: Scene, sigma?: number): { texture: Texture; dispose(): void };
    dispose(): void;
  }
  export class Group extends Object3D {}
  export const SRGBColorSpace: string;
  export class Vector2 {
    constructor(x?: number, y?: number);
    x: number;
    y: number;
    set(x: number, y: number): this;
  }
  export class Raycaster {
    constructor();
    setFromCamera(coords: Vector2, camera: Camera): void;
    intersectObjects(objects: Object3D[], recursive?: boolean): { object: Object3D }[];
  }
}

declare module "three/addons/geometries/RoundedBoxGeometry.js" {
  import type { BufferGeometry } from "three";
  export class RoundedBoxGeometry extends BufferGeometry {
    constructor(width?: number, height?: number, depth?: number, segments?: number, radius?: number);
  }
}
declare module "three/addons/environments/RoomEnvironment.js" {
  import type { Scene } from "three";
  export class RoomEnvironment extends Scene {
    dispose(): void;
  }
}
