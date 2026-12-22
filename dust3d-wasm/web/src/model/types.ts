export interface DustNode {
  id: string;
  partId: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  extra: Record<string, string>;
}

export interface DustEdge {
  id: string;
  partId: string;
  from: string;
  to: string;
  boneName?: string;
  extra: Record<string, string>;
}

export interface DustPart {
  id: string;
  visible: boolean;
  locked: boolean;
  disabled: boolean;
  xMirrored: boolean;
  subdived: boolean;
  rounded: boolean;
  chamfered: boolean;
  cutFace: string;
  target: string;
  deformWidth?: number;
  deformThickness?: number;
  hollowThickness?: number;
  extra: Record<string, string>;
}

export interface DustComponent {
  id: string;
  name: string;
  linkData: string;
  linkDataType: string; // 'partId' or '' (group)
  color: string; // '#RRGGBB'
  combineMode: 'Normal' | 'Inversion' | 'Uncombined' | string;
  smoothCutoffDegrees?: number;
  expanded: boolean;
  children: string[];
  extra: Record<string, string>;
}

export interface DustDocument {
  originX: number;
  originY: number;
  originZ: number;
  rigType: string;
  headHasEyelids: boolean;
  canvasExtra: Record<string, string>;
  nodes: Record<string, DustNode>;
  edges: Record<string, DustEdge>;
  parts: Record<string, DustPart>;
  components: Record<string, DustComponent>;
  rootChildren: string[];
  animationsXml: Record<string, Record<string, string>>;
}

export interface RigBone {
  name: string;
  parent: string;
  posX: number;
  posY: number;
  posZ: number;
  endX: number;
  endY: number;
  endZ: number;
  length: number;
}

export interface MeshPayload {
  success: boolean;
  empty: boolean;
  error?: string;
  vertexCount: number;
  cornerCount: number;
  triangleCount: number;
  quadCount: number;
  hasRig: boolean;
  rigType: string;
  rigError: string;
  buildMs: number;
  bones: RigBone[];
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  skinIndices: Uint16Array;
  skinWeights: Float32Array;
  wireframePositions: Float32Array;
}

export interface AnimationClipInfo {
  name: string;
  rig: string;
  duration: number;
  samples: number;
  loop: boolean;
}

export interface AnimationPayload {
  success: boolean;
  error?: string;
  name: string;
  duration: number;
  loop: boolean;
  movementSpeed: number;
  movementDirectionX: number;
  movementDirectionZ: number;
  frameCount: number;
  boneCount: number;
  times: Float32Array;
  skinMatrices: Float32Array;
  worldMatrices: Float32Array;
  wavBytes: Uint8Array;
}

export type AppMode = 'model' | 'rig' | 'animate';
export type ToolMode = 'select' | 'box' | 'add';
export type ProfileAxis = 'both' | 'front' | 'side';
export type ViewportLayout = 'split' | 'pip' | 'canvas' | '3d';
export type RenderStyle = 'shaded' | 'clay' | 'wireframe';
