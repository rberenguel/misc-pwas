import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface ParsedGlbMesh {
  name: string;
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  colors: Float32Array;
  vertexCount: number;
  triangleCount: number;
  width: number;
  height: number;
  depth: number;
}

export async function parseGlbFile(file: File): Promise<ParsedGlbMesh> {
  const buffer = await file.arrayBuffer();
  const loader = new GLTFLoader();

  const gltf = await new Promise<any>((resolve, reject) => {
    loader.parse(buffer, '', resolve, reject);
  });

  const root: THREE.Object3D = gltf.scene || gltf.scenes?.[0];
  if (!root) {
    throw new Error('GLB file contains no scene');
  }
  root.updateMatrixWorld(true);

  const posList: number[] = [];
  const nrmList: number[] = [];
  const colList: number[] = [];
  const idxList: number[] = [];

  const tmpPos = new THREE.Vector3();
  const tmpNrm = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();
  const fallbackColor = new THREE.Color('#e4e2dd');

  let vertexOffset = 0;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    const geom = obj.geometry as THREE.BufferGeometry;
    const posAttr = geom.getAttribute('position');
    if (!posAttr || posAttr.count === 0) return;

    let nrmAttr = geom.getAttribute('normal');
    if (!nrmAttr) {
      geom.computeVertexNormals();
      nrmAttr = geom.getAttribute('normal');
    }
    const colAttr = geom.getAttribute('color');

    // Determine material base color if no vertex colors
    let matColor = fallbackColor;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (mat && 'color' in mat && (mat as any).color instanceof THREE.Color) {
      matColor = (mat as any).color;
    }

    normalMat.getNormalMatrix(obj.matrixWorld);

    for (let i = 0; i < posAttr.count; i++) {
      tmpPos.fromBufferAttribute(posAttr, i).applyMatrix4(obj.matrixWorld);
      posList.push(tmpPos.x, tmpPos.y, tmpPos.z);

      if (nrmAttr) {
        tmpNrm.fromBufferAttribute(nrmAttr, i).applyMatrix3(normalMat).normalize();
        nrmList.push(tmpNrm.x, tmpNrm.y, tmpNrm.z);
      } else {
        nrmList.push(0, 1, 0);
      }

      if (colAttr) {
        colList.push(colAttr.getX(i), colAttr.getY(i), colAttr.getZ(i));
      } else {
        colList.push(matColor.r, matColor.g, matColor.b);
      }
    }

    const indexAttr = geom.getIndex();
    if (indexAttr) {
      for (let i = 0; i + 2 < indexAttr.count; i += 3) {
        idxList.push(
          vertexOffset + indexAttr.getX(i),
          vertexOffset + indexAttr.getX(i + 1),
          vertexOffset + indexAttr.getX(i + 2)
        );
      }
    } else {
      for (let i = 0; i + 2 < posAttr.count; i += 3) {
        idxList.push(vertexOffset + i, vertexOffset + i + 1, vertexOffset + i + 2);
      }
    }

    vertexOffset += posAttr.count;
  });

  if (vertexOffset === 0 || idxList.length === 0) {
    throw new Error('GLB file contains no triangle mesh geometry');
  }

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < posList.length; i += 3) {
    const x = posList[i], y = posList[i + 1], z = posList[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }

  const baseName = file.name.replace(/\.(glb|gltf)$/i, '') || 'Imported GLB';

  return {
    name: baseName,
    positions: new Float32Array(posList),
    normals: new Float32Array(nrmList),
    indices: new Uint32Array(idxList),
    colors: new Float32Array(colList),
    vertexCount: vertexOffset,
    triangleCount: Math.floor(idxList.length / 3),
    width: Math.max(1e-4, maxX - minX),
    height: Math.max(1e-4, maxY - minY),
    depth: Math.max(1e-4, maxZ - minZ),
  };
}
