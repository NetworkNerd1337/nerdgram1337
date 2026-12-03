declare module "three" {
  export class Color {
    constructor(color: string);
  }
  export class Scene {
    constructor();
    background: Color | null;
    add(object: Object3D): void;
    remove(object: Object3D): void;
  }
  export class Object3D {
    position: Vector3;
    visible: boolean;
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
    updateProjectionMatrix(): void;
  }
  export class WebGLRenderer {
    constructor(options?: { canvas?: HTMLCanvasElement; antialias?: boolean; alpha?: boolean });
    setPixelRatio(value: number): void;
    setSize(width: number, height: number, updateStyle?: boolean): void;
    render(scene: Scene, camera: Camera): void;
    dispose(): void;
    domElement: HTMLCanvasElement;
  }
  export class Camera extends Object3D {}
  export class BufferGeometry {
    setAttribute(name: string, attribute: Float32BufferAttribute): void;
    dispose(): void;
  }
  export class Float32BufferAttribute {
    constructor(array: number[], itemSize: number);
  }
  export class Material {
    dispose(): void;
  }
  export class MeshBasicMaterial extends Material {
    constructor(options?: { color?: string | number | Color });
    color: Color;
  }
  export class LineBasicMaterial extends Material {
    constructor(options?: { color?: string | number | Color; transparent?: boolean });
    color: Color;
    transparent: boolean;
    opacity: number;
  }
  export class SpriteMaterial extends Material {
    constructor(options?: { map?: CanvasTexture; transparent?: boolean; depthTest?: boolean });
  }
  export class SphereGeometry {
    constructor(radius?: number, widthSegments?: number, heightSegments?: number);
    dispose(): void;
  }
  export class Mesh extends Object3D {
    constructor(geometry?: BufferGeometry | SphereGeometry, material?: Material);
    material: Material;
    userData: { id?: string };
  }
  export class LineSegments extends Object3D {
    constructor(geometry?: BufferGeometry, material?: Material);
  }
  export class Sprite extends Object3D {
    constructor(material?: SpriteMaterial);
    scale: Vector3;
    userData: { id?: string };
  }
  export class CanvasTexture {
    constructor(image: HTMLCanvasElement);
    needsUpdate: boolean;
    dispose(): void;
  }
  export class Group extends Object3D {}
  export const SRGBColorSpace: string;
  export class Vector2 {
    constructor(x?: number, y?: number);
    x: number;
    y: number;
  }
  export class Raycaster {
    constructor();
    setFromCamera(coords: Vector2, camera: Camera): void;
    intersectObjects(objects: Object3D[], recursive?: boolean): { object: Object3D }[];
  }
}
