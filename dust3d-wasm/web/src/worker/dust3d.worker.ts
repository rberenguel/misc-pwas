/// <reference lib="webworker" />

interface Dust3DEngineInstance {
  resetCache(): void;
  setImportedModel(
    modelId: string,
    positions: Float32Array,
    normals: Float32Array,
    indices: Uint32Array,
    colors: Float32Array
  ): void;
  removeImportedModel(modelId: string): void;
  clearImportedModels(): void;
  generate(xmlString: string, rigXmlString: string, applyPaintedShading: boolean): any;
  listAnimations(rigType: string): any[];
  generateAnimation(clipName: string, withSound: boolean): any;
  readDs3(rawBytes: Uint8Array): any;
  writeDs3(xmlString: string): Uint8Array;
  exportObj(): string;
}

let engine: Dust3DEngineInstance | null = null;
let initPromise: Promise<void> | null = null;
let appBaseUrl: string | null = null;

async function ensureEngine(): Promise<Dust3DEngineInstance> {
  if (engine) return engine;
  if (!initPromise) {
    initPromise = (async () => {
      const base = appBaseUrl ?? new URL('../', self.location.href).href;
      const wasmBase = new URL('wasm/', base).href;
      const modUrl = new URL('dust3d_wasm.js', wasmBase).href;
      const factoryModule = await import(/* @vite-ignore */ modUrl);
      const createDust3DModule = factoryModule.default;
      const wasmModule = await createDust3DModule({
        locateFile: (path: string) => new URL(path, wasmBase).href,
      });
      engine = new wasmModule.Dust3DEngine();
    })();
  }
  await initPromise;
  return engine!;
}

self.onmessage = async (event: MessageEvent) => {
  const { id, type, payload } = event.data;
  try {
    if (type === 'init' && payload?.baseUrl) {
      appBaseUrl = payload.baseUrl;
    }
    const eng = await ensureEngine();

    if (type === 'init') {
      self.postMessage({ id, ok: true, result: { ready: true } });
      return;
    }

    if (type === 'resetCache') {
      eng.resetCache();
      self.postMessage({ id, ok: true, result: true });
      return;
    }

    if (type === 'setImportedModel') {
      eng.setImportedModel(
        payload.modelId,
        payload.positions,
        payload.normals,
        payload.indices,
        payload.colors
      );
      self.postMessage({ id, ok: true, result: true });
      return;
    }

    if (type === 'removeImportedModel') {
      eng.removeImportedModel(payload.modelId);
      self.postMessage({ id, ok: true, result: true });
      return;
    }

    if (type === 'clearImportedModels') {
      eng.clearImportedModels();
      self.postMessage({ id, ok: true, result: true });
      return;
    }

    if (type === 'generate') {
      // Reset MeshGenerator cache each build because XML edits don't carry Dust3D's
      // internal __dirty flags; avoids stale meshes when moving/adding/mirroring nodes.
      eng.resetCache();
      const raw = eng.generate(
        payload.xmlString,
        payload.rigXmlString ?? '',
        Boolean(payload.applyPaintedShading)
      );

      if (!raw.success || raw.empty) {
        self.postMessage({
          id,
          ok: true,
          result: {
            success: raw.success,
            empty: Boolean(raw.empty),
            error: raw.error,
            vertexCount: 0,
            cornerCount: 0,
            triangleCount: 0,
            quadCount: 0,
            hasRig: false,
            rigType: '',
            rigError: raw.rigError ?? '',
            buildMs: raw.buildMs ?? 0,
            bones: [],
            positions: new Float32Array(0),
            normals: new Float32Array(0),
            colors: new Float32Array(0),
            skinIndices: new Uint16Array(0),
            skinWeights: new Float32Array(0),
            wireframePositions: new Float32Array(0),
          },
        });
        return;
      }

      // Copy out of WASM linear memory so we can transfer safely without dangling views
      const positions = new Float32Array(raw.positions);
      const normals = new Float32Array(raw.normals);
      const colors = new Float32Array(raw.colors);
      const skinIndices = new Uint16Array(raw.skinIndices);
      const skinWeights = new Float32Array(raw.skinWeights);
      const wireframePositions = new Float32Array(raw.wireframePositions);

      const transferables: Transferable[] = [
        positions.buffer,
        normals.buffer,
        colors.buffer,
        skinIndices.buffer,
        skinWeights.buffer,
        wireframePositions.buffer,
      ];

      self.postMessage(
        {
          id,
          ok: true,
          result: {
            success: true,
            empty: false,
            vertexCount: raw.vertexCount,
            cornerCount: raw.cornerCount,
            triangleCount: raw.triangleCount,
            quadCount: raw.quadCount,
            hasRig: raw.hasRig,
            rigType: raw.rigType,
            rigError: raw.rigError,
            buildMs: raw.buildMs,
            bones: raw.bones,
            positions,
            normals,
            colors,
            skinIndices,
            skinWeights,
            wireframePositions,
          },
        },
        transferables
      );
      return;
    }

    if (type === 'listAnimations') {
      const list = eng.listAnimations(payload.rigType ?? '');
      self.postMessage({ id, ok: true, result: list });
      return;
    }

    if (type === 'generateAnimation') {
      const raw = eng.generateAnimation(payload.clipName, Boolean(payload.withSound));
      if (!raw.success) {
        self.postMessage({ id, ok: true, result: { success: false, error: raw.error } });
        return;
      }
      const times = new Float32Array(raw.times);
      const skinMatrices = new Float32Array(raw.skinMatrices);
      const worldMatrices = new Float32Array(raw.worldMatrices);
      const wavBytes = new Uint8Array(raw.wavBytes);

      self.postMessage(
        {
          id,
          ok: true,
          result: {
            success: true,
            name: raw.name,
            duration: raw.duration,
            loop: raw.loop,
            movementSpeed: raw.movementSpeed,
            movementDirectionX: raw.movementDirectionX,
            movementDirectionZ: raw.movementDirectionZ,
            frameCount: raw.frameCount,
            boneCount: raw.boneCount,
            times,
            skinMatrices,
            worldMatrices,
            wavBytes,
          },
        },
        [times.buffer, skinMatrices.buffer, worldMatrices.buffer, wavBytes.buffer]
      );
      return;
    }

    if (type === 'readDs3') {
      const bytes = new Uint8Array(payload.buffer);
      const raw = eng.readDs3(bytes);
      const canvasPng = raw.canvasPng ? new Uint8Array(raw.canvasPng) : new Uint8Array(0);
      self.postMessage(
        {
          id,
          ok: true,
          result: {
            success: raw.success,
            error: raw.error,
            modelXml: raw.modelXml ?? '',
            canvasPng,
          },
        },
        [canvasPng.buffer]
      );
      return;
    }

    if (type === 'writeDs3') {
      const raw = eng.writeDs3(payload.xmlString);
      const copy = new Uint8Array(raw);
      self.postMessage({ id, ok: true, result: copy }, [copy.buffer]);
      return;
    }

    if (type === 'exportObj') {
      const obj = eng.exportObj();
      self.postMessage({ id, ok: true, result: obj });
      return;
    }

    throw new Error(`Unknown worker message type: ${type}`);
  } catch (err: any) {
    self.postMessage({
      id,
      ok: false,
      error: err?.message ?? String(err),
    });
  }
};
