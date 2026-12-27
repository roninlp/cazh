import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BLOCK_COLORS } from './palette';
import type { MatchPreview, PieceCell } from './engine';

/** World-space cell pitch. Keep in sync with the Baku board asset. */
export const CELL_PITCH = 0.66;
const BOARD_CENTER = 4;

const TILE_SPAWN_SECONDS = 0.24;
const SHARD_CAPACITY = 512;
const SHARD_GRAVITY = -16.5;
const SHARD_KILL_Y = -4.8;

export interface ClearCell {
  index: number;
  color: number;
}

export interface GhostSpec {
  cells: PieceCell[];
  anchorRow: number;
  anchorCol: number;
  color: number;
  valid: boolean;
}

interface Shard {
  alive: boolean;
  variant: 0 | 1;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Vector3;
  angVel: THREE.Vector3;
  scale: number;
  color: THREE.Color;
  age: number;
  life: number;
}

interface Beam {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  geometry: THREE.BufferGeometry;
  age: number;
  life: number;
  baseOpacity: number;
  lift: number;
}

const PALETTE = BLOCK_COLORS.map((entry) => new THREE.Color(entry.hex));

function paletteColor(colorId: number): THREE.Color {
  const index = Math.min(PALETTE.length - 1, Math.max(0, colorId - 1));
  return PALETTE[index];
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function clamp01(t: number): number {
  return Math.min(1, Math.max(0, t));
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function modelUrl(file: string): string {
  return new URL(`${import.meta.env.BASE_URL}models/${file}`, document.baseURI).href;
}

function extractGeometry(gltf: { scene: THREE.Group }): THREE.BufferGeometry {
  let geometry: THREE.BufferGeometry | null = null;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((object) => {
    if (geometry) return;
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      const cloned = mesh.geometry.clone();
      cloned.applyMatrix4(mesh.matrixWorld);
      geometry = cloned;
    }
  });
  if (!geometry) throw new Error('A model in the Blocks asset pack contained no mesh.');
  return geometry;
}

function isMesh(object: THREE.Object3D): object is THREE.Mesh {
  return (object as THREE.Mesh).isMesh === true;
}

/**
 * Owns every pixel of the 3D board: Baku GLB assets, instanced tiles, ghost preview,
 * shatter shards, clear beams, camera framing and pointer → board picking.
 */
export class BoardRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly resizeObserver: ResizeObserver;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pickPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.16);
  private readonly dummy = new THREE.Object3D();
  private readonly cameraTarget = new THREE.Vector3(0, 0, 0.22);
  private readonly cameraDirection = new THREE.Vector3(0, 0.86, 0.5).normalize();
  private readonly cameraBase = new THREE.Vector3();
  private environmentTarget: THREE.WebGLRenderTarget | null = null;

  private tileGeometry: THREE.BufferGeometry;
  private tileHeight: number;
  private readonly tileBaseY = 0.012;
  private readonly tileMaterial: THREE.MeshPhysicalMaterial;
  private readonly tileMesh: THREE.InstancedMesh;
  private readonly ghostMaterial: THREE.MeshPhysicalMaterial;
  private readonly ghostMeshes: THREE.Mesh[] = [];

  private readonly shardGeometry: [THREE.BufferGeometry, THREE.BufferGeometry];
  private readonly shardMaterial: THREE.MeshPhysicalMaterial;
  private readonly shardMeshes: [THREE.InstancedMesh, THREE.InstancedMesh];
  private readonly shards: Shard[] = [];

  private readonly beamRoot: THREE.Group;
  private readonly beams: Beam[] = [];

  private readonly previewRoot = new THREE.Group();
  private readonly previewMaterial: THREE.MeshBasicMaterial;
  private readonly previewRows: THREE.Mesh[] = [];
  private readonly previewCols: THREE.Mesh[] = [];
  private readonly previewBoxes: THREE.Mesh[] = [];
  private readonly previewGeometries: THREE.BufferGeometry[] = [];
  private previewMasks: { rowsMask: number; colsMask: number; boxesMask: number } | null = null;
  private previewColorId = 1;
  private readonly matchCells = new Uint8Array(81);

  private readonly cells = new Uint8Array(81);
  private readonly spawnAt = new Float32Array(81).fill(-1000);
  private tileDirty = true;

  private ghost: GhostSpec | null = null;
  private ghostDirty = true;

  private raf = 0;
  private disposed = false;
  private lastFrameTime = 0;
  private time = 0;
  private shake = 0;
  private readonly reduceMotion: boolean;

  private constructor(canvas: HTMLCanvasElement, container: HTMLElement) {
    this.canvas = canvas;
    this.container = container;
    this.reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 120);

    this.beamRoot = new THREE.Group();
    this.scene.add(this.beamRoot);

    this.tileGeometry = new THREE.BufferGeometry();
    this.tileMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.24,
      metalness: 0.04,
      clearcoat: 0.72,
      clearcoatRoughness: 0.16,
      envMapIntensity: 0.9,
    });
    this.tileMesh = new THREE.InstancedMesh(this.tileGeometry, this.tileMaterial, 81);
    this.tileMesh.count = 0;
    this.tileMesh.frustumCulled = false;
    this.tileMesh.castShadow = true;
    this.tileMesh.receiveShadow = true;
    this.tileMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.tileMesh);

    this.ghostMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.26,
      metalness: 0.02,
      clearcoat: 0.5,
      clearcoatRoughness: 0.2,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      envMapIntensity: 0.8,
    });

    this.previewMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: false,
      opacity: 1,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    this.shardGeometry = [new THREE.BufferGeometry(), new THREE.BufferGeometry()];
    this.shardMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.22,
      metalness: 0.05,
      clearcoat: 0.7,
      clearcoatRoughness: 0.18,
      envMapIntensity: 0.9,
    });
    const makeShardMesh = () => {
      const mesh = new THREE.InstancedMesh(this.shardGeometry[0], this.shardMaterial, SHARD_CAPACITY);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, new THREE.Color(0xffffff));
      mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh);
      return mesh;
    };
    this.shardMeshes = [makeShardMesh(), makeShardMesh()];

    // Tile heights come from the GLB at init; start with a sensible fallback for readability.
    this.tileHeight = 0.38;

    this.resizeObserver = new ResizeObserver(() => this.resize());
  }

  static async create(canvas: HTMLCanvasElement, container: HTMLElement): Promise<BoardRenderer> {
    const instance = new BoardRenderer(canvas, container);
    await instance.init();
    return instance;
  }

  private async init(): Promise<void> {
    this.setupLighting();

    const loader = new GLTFLoader();
    const [boardGltf, tileGltf, shardGltf, shardAltGltf] = await Promise.all([
      loader.loadAsync(modelUrl('board_base.glb')),
      loader.loadAsync(modelUrl('tile.glb')),
      loader.loadAsync(modelUrl('shard.glb')),
      loader.loadAsync(modelUrl('shard_alt.glb')).catch(() => null),
    ]);

    if (this.disposed) {
      this.dispose();
      return;
    }

    // Board base: keep the exported node hierarchy and Principled materials.
    boardGltf.scene.traverse((object) => {
      if (!isMesh(object)) return;
      object.receiveShadow = true;
      object.castShadow = false;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (material && 'envMapIntensity' in material) {
          (material as THREE.MeshStandardMaterial).envMapIntensity = 0.38;
        }
      }
    });
    boardGltf.scene.position.set(0, 0, 0);
    this.scene.add(boardGltf.scene);

    // Tile geometry: normalise pivot to bottom-centre, whatever tiny offset the exporter left.
    const tileGeo = extractGeometry(tileGltf);
    tileGeo.computeBoundingBox();
    const tileBox = tileGeo.boundingBox!;
    const height = tileBox.max.y - tileBox.min.y;
    tileGeo.translate(
      -(tileBox.min.x + tileBox.max.x) / 2,
      -tileBox.min.y,
      -(tileBox.min.z + tileBox.max.z) / 2,
    );
    tileGeo.computeBoundingSphere();
    this.tileGeometry = tileGeo;
    this.tileHeight = height > 0.05 ? height : 0.38;
    this.tileMesh.geometry = tileGeo;
    this.tileMesh.setColorAt(0, new THREE.Color(0xffffff));
    this.tileMesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < 9; i += 1) {
      const mesh = new THREE.Mesh(tileGeo, this.ghostMaterial);
      mesh.visible = false;
      mesh.renderOrder = 10;
      mesh.frustumCulled = false;
      this.ghostMeshes.push(mesh);
      this.scene.add(mesh);
    }

    this.initMatchPreview();

    const shardGeo = extractGeometry(shardGltf);
    shardGeo.center();
    shardGeo.computeBoundingSphere();
    const shardAltGeo = shardAltGltf ? extractGeometry(shardAltGltf) : shardGeo.clone();
    shardAltGeo.center();
    shardAltGeo.computeBoundingSphere();
    this.shardGeometry[0] = shardGeo;
    this.shardGeometry[1] = shardAltGeo;
    this.shardMeshes[0].geometry = shardGeo;
    this.shardMeshes[1].geometry = shardAltGeo;

    this.resizeObserver.observe(this.container);
    this.resize();
    this.lastFrameTime = performance.now() / 1000;
    this.raf = requestAnimationFrame(this.frame);
  }

  private initMatchPreview(): void {
    const lineY = this.tileHeight + 0.12;
    const boxY = this.tileHeight + 0.1;
    const rowGeo = new THREE.PlaneGeometry(6.35, 0.2);
    const colGeo = new THREE.PlaneGeometry(0.2, 6.35);
    const outer = 0.99;
    const inner = 0.86;
    const boxShape = new THREE.Shape();
    boxShape.moveTo(-outer, -outer);
    boxShape.lineTo(outer, -outer);
    boxShape.lineTo(outer, outer);
    boxShape.lineTo(-outer, outer);
    boxShape.closePath();
    const boxHole = new THREE.Path();
    boxHole.moveTo(-inner, -inner);
    boxHole.lineTo(-inner, inner);
    boxHole.lineTo(inner, inner);
    boxHole.lineTo(inner, -inner);
    boxHole.closePath();
    boxShape.holes.push(boxHole);
    const boxGeo = new THREE.ShapeGeometry(boxShape);
    this.previewGeometries.push(rowGeo, colGeo, boxGeo);

    const addPreviewMesh = (
      list: THREE.Mesh[],
      geometry: THREE.BufferGeometry,
      x: number,
      y: number,
      z: number,
    ) => {
      const mesh = new THREE.Mesh(geometry, this.previewMaterial);
      mesh.position.set(x, y, z);
      mesh.rotation.set(-Math.PI / 2, 0, 0);
      mesh.visible = false;
      mesh.renderOrder = 6;
      mesh.frustumCulled = false;
      this.previewRoot.add(mesh);
      list.push(mesh);
    };

    for (let r = 0; r < 9; r += 1) {
      addPreviewMesh(this.previewRows, rowGeo, 0, lineY, (r - BOARD_CENTER) * CELL_PITCH);
    }
    for (let c = 0; c < 9; c += 1) {
      addPreviewMesh(this.previewCols, colGeo, (c - BOARD_CENTER) * CELL_PITCH, lineY, 0);
    }
    for (let b = 0; b < 9; b += 1) {
      const boxRow = (b / 3) | 0;
      const boxCol = b % 3;
      addPreviewMesh(
        this.previewBoxes,
        boxGeo,
        (boxCol - 1) * 3 * CELL_PITCH,
        boxY,
        (boxRow - 1) * 3 * CELL_PITCH,
      );
    }
    this.scene.add(this.previewRoot);
  }

  private setupLighting(): void {
    this.scene.add(new THREE.HemisphereLight(0xfff3e2, 0x1a1024, 0.42));

    const key = new THREE.DirectionalLight(0xfff2dd, 1.9);
    key.position.set(-4.2, 9.5, 6.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -6;
    key.shadow.camera.right = 6;
    key.shadow.camera.top = 6;
    key.shadow.camera.bottom = -6;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 28;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.025;
    key.shadow.radius = 3;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0xff8568, 0.62);
    rim.position.set(5, 3.2, -4.5);
    this.scene.add(rim);

    const fill = new THREE.DirectionalLight(0x8ea4ff, 0.42);
    fill.position.set(5.5, 4, 4.5);
    this.scene.add(fill);

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const room = new RoomEnvironment();
      this.environmentTarget = pmrem.fromScene(room, 0.035);
      this.scene.environment = this.environmentTarget.texture;
      this.scene.environmentIntensity = 0.34;
      room.dispose();
      pmrem.dispose();
    } catch {
      // Reflections are a progressive enhancement; direct lights are enough to play.
    }
  }

  private resize(): void {
    if (this.disposed) return;
    const width = Math.max(240, Math.round(this.container.clientWidth));
    const height = Math.max(240, Math.round(this.container.clientHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);

    const aspect = width / height;
    this.camera.aspect = aspect;

    // Fit the 6.84-unit board with breathing room for shards and glow.
    const fov = (this.camera.fov * Math.PI) / 180;
    const halfTan = Math.tan(fov / 2);
    const visibleHeight = Math.max(8.15, 7.72 / aspect);
    const distance = visibleHeight / (2 * halfTan);
    this.cameraBase.copy(this.cameraTarget).addScaledVector(this.cameraDirection, distance);
    this.camera.position.copy(this.cameraBase);
    this.camera.lookAt(this.cameraTarget);
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------------------
  // Board state
  // ---------------------------------------------------------------------------

  setBoard(board: ArrayLike<number>, options: { spawnCells?: Iterable<number>; immediate?: boolean } = {}): void {
    const spawn = options.spawnCells ? new Set(options.spawnCells) : null;
    for (let i = 0; i < 81; i += 1) {
      const next = board[i] || 0;
      const changed = next !== this.cells[i];
      if (next === 0) {
        this.spawnAt[i] = -1000;
      } else if (changed || (spawn && spawn.has(i)) || this.spawnAt[i] < -500) {
        this.spawnAt[i] = options.immediate ? -1000 : this.time;
      }
      this.cells[i] = next;
    }
    this.tileDirty = true;
    this.updateTiles(this.time);
  }

  private updateTiles(now: number): void {
    let index = 0;
    for (let cell = 0; cell < 81; cell += 1) {
      const colorId = this.cells[cell];
      if (!colorId) continue;
      const col = cell % 9;
      const row = (cell / 9) | 0;
      const x = (col - BOARD_CENTER) * CELL_PITCH;
      const z = (row - BOARD_CENTER) * CELL_PITCH;

      const t = clamp01((now - this.spawnAt[cell]) / TILE_SPAWN_SECONDS);
      const ease = easeOutCubic(t);
      const drop = (1 - ease) * 0.62;
      const pop = 1 + 0.07 * Math.sin(Math.PI * t) * (1 - t);
      const highlighted = this.matchCells[cell] === 1;
      const beat = this.reduceMotion ? 1 : 1 + 0.05 * Math.sin(now * 7 + cell * 0.35);
      const scale = (0.82 + 0.18 * ease) * pop * (highlighted ? 1.04 * beat : 1);

      this.dummy.position.set(x, this.tileBaseY + drop + (highlighted ? 0.025 : 0), z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(scale);
      this.dummy.updateMatrix();
      this.tileMesh.setMatrixAt(index, this.dummy.matrix);
      this.tileMesh.setColorAt(
        index,
        paletteColor(highlighted ? this.previewColorId : colorId),
      );
      index += 1;
    }
    this.tileMesh.count = index;
    this.tileMesh.instanceMatrix.needsUpdate = true;
    if (this.tileMesh.instanceColor) this.tileMesh.instanceColor.needsUpdate = true;
    this.tileDirty = false;
  }

  // ---------------------------------------------------------------------------
  // Match preview (hover/keyboard highlight of units the piece would complete)
  // ---------------------------------------------------------------------------

  setMatchPreview(preview: MatchPreview | null, colorId = 1): void {
    const next =
      preview && preview.units > 0
        ? {
            rowsMask: preview.rowsMask,
            colsMask: preview.colsMask,
            boxesMask: preview.boxesMask,
          }
        : null;
    const previous = this.previewMasks;
    if (!next && !previous) return;
    if (
      next &&
      previous &&
      next.rowsMask === previous.rowsMask &&
      next.colsMask === previous.colsMask &&
      next.boxesMask === previous.boxesMask &&
      colorId === this.previewColorId
    ) {
      return;
    }

    this.previewMasks = next;
    if (next) {
      this.previewColorId = colorId;
      this.previewMaterial.color.copy(paletteColor(colorId));
    }
    this.matchCells.fill(0);
    if (next) {
      for (let r = 0; r < 9; r += 1) {
        if (!((next.rowsMask >> r) & 1)) continue;
        for (let c = 0; c < 9; c += 1) this.matchCells[r * 9 + c] = 1;
      }
      for (let c = 0; c < 9; c += 1) {
        if (!((next.colsMask >> c) & 1)) continue;
        for (let r = 0; r < 9; r += 1) this.matchCells[r * 9 + c] = 1;
      }
      for (let b = 0; b < 9; b += 1) {
        if (!((next.boxesMask >> b) & 1)) continue;
        const boxRow = (b / 3) | 0;
        const boxCol = b % 3;
        for (let dr = 0; dr < 3; dr += 1) {
          for (let dc = 0; dc < 3; dc += 1) {
            this.matchCells[(boxRow * 3 + dr) * 9 + boxCol * 3 + dc] = 1;
          }
        }
      }
    }

    for (let r = 0; r < 9; r += 1) {
      this.previewRows[r].visible = next ? ((next.rowsMask >> r) & 1) === 1 : false;
    }
    for (let c = 0; c < 9; c += 1) {
      this.previewCols[c].visible = next ? ((next.colsMask >> c) & 1) === 1 : false;
    }
    for (let b = 0; b < 9; b += 1) {
      this.previewBoxes[b].visible = next ? ((next.boxesMask >> b) & 1) === 1 : false;
    }

    this.tileDirty = true;
    this.updateTiles(this.time);
  }

  // ---------------------------------------------------------------------------
  // Ghost preview
  // ---------------------------------------------------------------------------

  setGhost(ghost: GhostSpec | null): void {
    if (!ghost) {
      if (!this.ghost) return;
      this.ghost = null;
      this.ghostDirty = true;
      for (const mesh of this.ghostMeshes) mesh.visible = false;
      return;
    }
    this.ghost = {
      cells: ghost.cells,
      anchorRow: ghost.anchorRow,
      anchorCol: ghost.anchorCol,
      color: ghost.color,
      valid: ghost.valid,
    };
    this.ghostDirty = true;
    this.updateGhost();
  }

  private updateGhost(): void {
    const ghost = this.ghost;
    if (!ghost) return;
    const color = ghost.valid ? paletteColor(ghost.color) : new THREE.Color(0xff4d5a);
    this.ghostMaterial.color.copy(color);
    this.ghostMaterial.opacity = ghost.valid ? 0.58 : 0.42;

    for (let i = 0; i < this.ghostMeshes.length; i += 1) {
      const mesh = this.ghostMeshes[i];
      const cell = ghost.cells[i];
      if (!cell) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.position.set(
        (ghost.anchorCol + cell.dx - BOARD_CENTER) * CELL_PITCH,
        this.tileBaseY + 0.075 + Math.sin(this.time * 4.2) * 0.022,
        (ghost.anchorRow + cell.dy - BOARD_CENTER) * CELL_PITCH,
      );
      mesh.scale.setScalar(ghost.valid ? 0.985 : 0.95);
    }
    this.ghostDirty = false;
  }

  // ---------------------------------------------------------------------------
  // Shatter, beams, camera punch
  // ---------------------------------------------------------------------------

  spawnClear(cleared: ClearCell[], units: number, streak: number, rowsMask: number, colsMask: number, boxesMask: number): void {
    if (!cleared.length) return;
    const basePerCell = cleared.length > 48 ? 4 : cleared.length > 24 ? 5 : 6;
    // With reduced motion, keep the shatter readable but calmer: fewer shards, less spin,
    // lower launch velocities and no camera shake.
    const perCell = this.reduceMotion ? Math.min(2, basePerCell) : basePerCell;
    const spinRange = this.reduceMotion ? 2.2 : 11;
    const variantCounts: [number, number] = [0, 0];
    const currentCounts: [number, number] = [
      this.shards.filter((s) => s.alive && s.variant === 0).length,
      this.shards.filter((s) => s.alive && s.variant === 1).length,
    ];
    for (const cell of cleared) {
      const col = cell.index % 9;
      const row = (cell.index / 9) | 0;
      const cx = (col - BOARD_CENTER) * CELL_PITCH;
      const cz = (row - BOARD_CENTER) * CELL_PITCH;
      const tileColor = paletteColor(cell.color);
      const radial = new THREE.Vector2(cx, cz);
      if (radial.lengthSq() > 0) radial.normalize();
      else radial.set(randRange(-1, 1), randRange(-1, 1));

      for (let k = 0; k < perCell; k += 1) {
        const variant: 0 | 1 = Math.random() < 0.5 ? 0 : 1;
        if (variantCounts[variant] >= SHARD_CAPACITY) continue;
        variantCounts[variant] += 1;
        if (currentCounts[variant] + variantCounts[variant] > SHARD_CAPACITY) continue;

        const bloom =
          (this.reduceMotion ? 0.3 : 1) * randRange(0.6, 1.5) * (units > 1 ? 1.25 : 1);
        const vy = this.reduceMotion
          ? randRange(0.5, 1.4)
          : randRange(2.4, 5.2) + Math.min(2.2, units * 0.35);
        this.shards.push({
          alive: true,
          variant,
          pos: new THREE.Vector3(
            cx + randRange(-0.18, 0.18),
            this.tileBaseY + this.tileHeight * 0.58 + randRange(-0.02, 0.18),
            cz + randRange(-0.18, 0.18),
          ),
          vel: new THREE.Vector3(
            radial.x * randRange(1.4, 3.4) * bloom + randRange(-1.4, 1.4),
            vy,
            radial.y * randRange(1.2, 2.8) * bloom + randRange(-0.9, 1.9) + 0.35,
          ),
          rot: new THREE.Vector3(randRange(0, 6.28), randRange(0, 6.28), randRange(0, 6.28)),
          angVel: new THREE.Vector3(
            randRange(-spinRange, spinRange),
            randRange(-spinRange, spinRange),
            randRange(-spinRange, spinRange),
          ),
          scale: randRange(1.0, 1.85) * (perCell >= 6 ? 1 : 1.16),
          color: tileColor,
          age: 0,
          life: randRange(1.35, 1.9),
        });
      }
    }

    // Light beams sweeping along every completed unit.
    const beamColor = units >= 3 ? 0xffd27a : units === 2 ? 0xffe18a : 0xf2ffd0;
    for (let r = 0; r < 9; r += 1) {
      if ((rowsMask >> r) & 1) {
        this.addBeam(
          new THREE.PlaneGeometry(6.3, units >= 2 ? 0.16 : 0.11),
          new THREE.Vector3(0, this.tileHeight + 0.16, (r - BOARD_CENTER) * CELL_PITCH),
          new THREE.Euler(-Math.PI / 2, 0, 0),
          beamColor,
          0.9,
          0.42,
          0.28,
        );
      }
    }
    for (let c = 0; c < 9; c += 1) {
      if ((colsMask >> c) & 1) {
        this.addBeam(
          new THREE.PlaneGeometry(0.11, 6.3),
          new THREE.Vector3((c - BOARD_CENTER) * CELL_PITCH, this.tileHeight + 0.17, 0),
          new THREE.Euler(-Math.PI / 2, 0, 0),
          beamColor,
          0.9,
          0.42,
          0.28,
        );
      }
    }
    for (let b = 0; b < 9; b += 1) {
      if (!((boxesMask >> b) & 1)) continue;
      const boxRow = (b / 3) | 0;
      const boxCol = b % 3;
      const mesh = this.addBeam(
        new THREE.PlaneGeometry(1.96, 1.96),
        new THREE.Vector3((boxCol - 1) * 3 * CELL_PITCH, this.tileHeight + 0.12, (boxRow - 1) * 3 * CELL_PITCH),
        new THREE.Euler(-Math.PI / 2, 0, Math.PI / 4),
        units >= 2 ? 0xffb15e : 0xffe0a0,
        0.32,
        0.46,
        0.1,
      );
      mesh.material.side = THREE.DoubleSide;
    }

    if (!this.reduceMotion) {
      this.shake = Math.max(
        this.shake,
        Math.min(0.46, 0.08 + 0.05 * units + 0.035 * Math.max(0, streak - 1)),
      );
    }
  }

  private addBeam(
    geometry: THREE.BufferGeometry,
    position: THREE.Vector3,
    rotation: THREE.Euler,
    color: number,
    opacity: number,
    life: number,
    lift: number,
  ): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(geometry, material);
    mesh.position.copy(position);
    mesh.rotation.copy(rotation);
    mesh.renderOrder = 8;
    this.beamRoot.add(mesh);
    this.beams.push({ mesh, material, geometry, age: 0, life, baseOpacity: opacity, lift });
    return mesh;
  }

  private updateBeams(dt: number): void {
    for (let i = this.beams.length - 1; i >= 0; i -= 1) {
      const beam = this.beams[i];
      beam.age += dt;
      const t = clamp01(beam.age / beam.life);
      beam.material.opacity = beam.baseOpacity * (1 - t) * (1 - t);
      beam.mesh.position.y += beam.lift * dt;
      if (t >= 1) {
        this.beamRoot.remove(beam.mesh);
        beam.material.dispose();
        beam.geometry.dispose();
        this.beams.splice(i, 1);
      }
    }
  }

  private updateShards(dt: number): void {
    for (let i = this.shards.length - 1; i >= 0; i -= 1) {
      const shard = this.shards[i];
      if (!shard.alive) {
        this.shards.splice(i, 1);
        continue;
      }
      shard.age += dt;
      shard.vel.y += SHARD_GRAVITY * dt;
      shard.pos.addScaledVector(shard.vel, dt);
      shard.rot.x += shard.angVel.x * dt;
      shard.rot.y += shard.angVel.y * dt;
      shard.rot.z += shard.angVel.z * dt;
      if (shard.pos.y < SHARD_KILL_Y || shard.age > shard.life) shard.alive = false;
    }

    const counts: [number, number] = [0, 0];
    for (const shard of this.shards) {
      if (!shard.alive) continue;
      const mesh = this.shardMeshes[shard.variant];
      const index = counts[shard.variant];
      if (index >= SHARD_CAPACITY) continue;
      this.dummy.position.copy(shard.pos);
      this.dummy.rotation.set(shard.rot.x, shard.rot.y, shard.rot.z);
      this.dummy.scale.setScalar(shard.scale);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(index, this.dummy.matrix);
      mesh.setColorAt(index, shard.color);
      counts[shard.variant] = index + 1;
    }

    for (let v = 0; v < 2; v += 1) {
      const variant = v as 0 | 1;
      const mesh = this.shardMeshes[variant];
      mesh.count = counts[variant];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  clearEffects(): void {
    for (const shard of this.shards) shard.alive = false;
    this.shards.length = 0;
    for (const mesh of this.shardMeshes) {
      mesh.count = 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const beam of this.beams) {
      this.beamRoot.remove(beam.mesh);
      beam.material.dispose();
      beam.geometry.dispose();
    }
    this.beams.length = 0;
    this.shake = 0;
  }

  // ---------------------------------------------------------------------------
  // Picking & loop
  // ---------------------------------------------------------------------------

  /** Convert a viewport point into the anchor cell for a piece of the given bounding size. */
  pickAnchor(clientX: number, clientY: number, pieceWidth: number, pieceHeight: number): { row: number; col: number } | null {
    const rect = this.container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.pickPlane, hit)) return null;
    const col = Math.round(hit.x / CELL_PITCH + BOARD_CENTER - (pieceWidth - 1) / 2);
    const row = Math.round(hit.z / CELL_PITCH + BOARD_CENTER - (pieceHeight - 1) / 2);
    return { row, col };
  }

  private frame = (): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);

    const now = performance.now() / 1000;
    const dt = Math.min(0.034, Math.max(0.001, now - this.lastFrameTime));
    this.lastFrameTime = now;
    this.time += dt;

    let tilesAnimating = this.tileDirty || this.previewMasks !== null;
    if (!tilesAnimating) {
      for (let i = 0; i < 81; i += 1) {
        if (this.cells[i] && this.time - this.spawnAt[i] < TILE_SPAWN_SECONDS + 0.02) {
          tilesAnimating = true;
          break;
        }
      }
    }
    if (tilesAnimating) this.updateTiles(this.time);
    if (this.ghost || this.ghostDirty) this.updateGhost();

    this.updateShards(dt);
    this.updateBeams(dt);

    if (this.shake > 0.002) {
      const t = this.time;
      const amp = this.shake;
      this.camera.position.set(
        this.cameraBase.x + Math.sin(t * 61 + 0.4) * amp * 0.22,
        this.cameraBase.y + Math.cos(t * 73) * amp * 0.16,
        this.cameraBase.z + Math.sin(t * 53 + 1.1) * amp * 0.12,
      );
      this.camera.lookAt(this.cameraTarget);
      this.shake *= Math.exp(-8.5 * dt);
    } else if (this.shake !== 0) {
      this.shake = 0;
      this.camera.position.copy(this.cameraBase);
      this.camera.lookAt(this.cameraTarget);
    }

    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.clearEffects();
    this.tileGeometry.dispose();
    this.tileMaterial.dispose();
    this.ghostMaterial.dispose();
    this.previewMaterial.dispose();
    for (const geometry of this.previewGeometries) geometry.dispose();
    this.shardGeometry[0].dispose();
    this.shardGeometry[1].dispose();
    this.shardMaterial.dispose();
    this.environmentTarget?.dispose();
    this.scene.traverse((object) => {
      if (!isMesh(object)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) material?.dispose();
    });
    this.renderer.dispose();
  }
}
