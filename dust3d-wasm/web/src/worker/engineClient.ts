import type { AnimationClipInfo, AnimationPayload, MeshPayload } from '../model/types';

type Pending = {
  resolve: (value: any) => void;
  reject: (err: Error) => void;
};

class Dust3DEngineClient {
  private worker: Worker;
  private nextId = 1;
  private pending = new Map<number, Pending>();

  constructor() {
    this.worker = new Worker(new URL('./dust3d.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (event: MessageEvent) => {
      const { id, ok, result, error } = event.data;
      const entry = this.pending.get(id);
      if (!entry) return;
      this.pending.delete(id);
      if (ok) entry.resolve(result);
      else entry.reject(new Error(error || 'Worker error'));
    };
    this.worker.onerror = (ev) => {
      for (const [, p] of this.pending) {
        p.reject(new Error(ev.message || 'WASM Worker crashed'));
      }
      this.pending.clear();
    };
  }

  private call<T>(type: string, payload?: any, transfer?: Transferable[]): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      if (transfer) {
        this.worker.postMessage({ id, type, payload }, transfer);
      } else {
        this.worker.postMessage({ id, type, payload });
      }
    });
  }

  init(): Promise<{ ready: boolean }> {
    const baseUrl = new URL('./', window.location.href).href;
    return this.call('init', { baseUrl });
  }

  resetCache(): Promise<boolean> {
    return this.call('resetCache');
  }

  setImportedModel(
    modelId: string,
    positions: Float32Array,
    normals: Float32Array,
    indices: Uint32Array,
    colors: Float32Array
  ): Promise<boolean> {
    return this.call(
      'setImportedModel',
      { modelId, positions, normals, indices, colors },
      [positions.buffer, normals.buffer, indices.buffer, colors.buffer]
    );
  }

  removeImportedModel(modelId: string): Promise<boolean> {
    return this.call('removeImportedModel', { modelId });
  }

  clearImportedModels(): Promise<boolean> {
    return this.call('clearImportedModels');
  }

  generate(
    xmlString: string,
    rigXmlString: string,
    applyPaintedShading: boolean
  ): Promise<MeshPayload> {
    return this.call('generate', { xmlString, rigXmlString, applyPaintedShading });
  }

  listAnimations(rigType: string): Promise<AnimationClipInfo[]> {
    return this.call('listAnimations', { rigType });
  }

  generateAnimation(clipName: string, withSound = true): Promise<AnimationPayload> {
    return this.call('generateAnimation', { clipName, withSound });
  }

  readDs3(buffer: ArrayBuffer): Promise<{
    success: boolean;
    error?: string;
    modelXml: string;
    canvasPng: Uint8Array;
  }> {
    const copy = buffer.slice(0);
    return this.call('readDs3', { buffer: copy }, [copy]);
  }

  writeDs3(xmlString: string): Promise<Uint8Array> {
    return this.call('writeDs3', { xmlString });
  }

  exportObj(): Promise<string> {
    return this.call('exportObj');
  }
}

export const engineClient = new Dust3DEngineClient();
