import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { AnimationPayload, MeshPayload, RenderStyle, RigBone } from '../model/types';

export interface Viewport3DHandle {
  resetCamera: (preset?: 'persp' | 'front' | 'side' | 'top') => void;
  exportGlb: () => Promise<Blob>;
  exportStl: (targetHeightMm?: number) => Blob;
}

interface Viewport3DProps {
  mesh: MeshPayload | null;
  modelLoadSeq: number;
  animation: AnimationPayload | null;
  isPlaying: boolean;
  playbackSpeed: number;
  scrubTime: number | null;
  onTimeUpdate?: (time: number) => void;
  renderStyle: RenderStyle;
  showWireframe: boolean;
  showBones: boolean;
  xrayMode: boolean;
  soundEnabled: boolean;
  selectedBoneName: string | null;
  onSelectBone?: (name: string) => void;
}

const CLAY_COLOR = new THREE.Color('#d8d1c5');

export const Viewport3D = React.forwardRef<Viewport3DHandle, Viewport3DProps>(
  function Viewport3D(
    {
      mesh,
      modelLoadSeq,
      animation,
      isPlaying,
      playbackSpeed,
      scrubTime,
      onTimeUpdate,
      renderStyle,
      showWireframe,
      showBones,
      xrayMode,
      soundEnabled,
      selectedBoneName,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);

    const meshObjRef = useRef<THREE.Mesh | null>(null);
    const wireObjRef = useRef<THREE.LineSegments | null>(null);
    const bonesGroupRef = useRef<THREE.Group | null>(null);
    const gridRef = useRef<THREE.GridHelper | null>(null);

    // Keep base rest-pose buffers for real-time LBS skinning
    const restPositionsRef = useRef<Float32Array | null>(null);
    const restNormalsRef = useRef<Float32Array | null>(null);
    const skinIndicesRef = useRef<Uint16Array | null>(null);
    const skinWeightsRef = useRef<Float32Array | null>(null);
    const bonesMetaRef = useRef<RigBone[]>([]);

    // Animation playback & on-demand render refs
    const animRef = useRef<AnimationPayload | null>(null);
    const isPlayingRef = useRef(isPlaying);
    const speedRef = useRef(playbackSpeed);
    const scrubTimeRef = useRef<number | null>(scrubTime);
    const currentTimeRef = useRef(0);
    const lastClockRef = useRef(performance.now());
    const onTimeUpdateRef = useRef(onTimeUpdate);
    const requestRenderRef = useRef<() => void>(() => {});

    // Procedural WAV audio playback
    const audioCtxRef = useRef<AudioContext | null>(null);
    const audioBufferRef = useRef<AudioBuffer | null>(null);
    const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
    const soundEnabledRef = useRef(soundEnabled);

    const [cameraPreset, setCameraPreset] = useState<'persp' | 'front' | 'side' | 'top'>('persp');

    isPlayingRef.current = isPlaying;
    speedRef.current = playbackSpeed;
    scrubTimeRef.current = scrubTime;
    onTimeUpdateRef.current = onTimeUpdate;
    soundEnabledRef.current = soundEnabled;

    const fitCameraToBounds = (preset: 'persp' | 'front' | 'side' | 'top' = 'persp') => {
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      const meshObj = meshObjRef.current;
      if (!camera || !controls) return;

      let center = new THREE.Vector3(0, 0.5, 0);
      let radius = 0.85;
      if (meshObj) {
        meshObj.geometry.computeBoundingBox();
        meshObj.geometry.computeBoundingSphere();
        if (meshObj.geometry.boundingBox && meshObj.geometry.boundingSphere) {
          center = meshObj.geometry.boundingBox.getCenter(new THREE.Vector3());
          radius = Math.max(0.25, meshObj.geometry.boundingSphere.radius);
        }
      }
      const vFovRad = THREE.MathUtils.degToRad(camera.fov);
      const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * Math.max(0.35, camera.aspect));
      const fitV = radius / Math.sin(vFovRad / 2);
      const fitH = radius / Math.sin(hFovRad / 2);
      const dist = Math.max(fitV, fitH) * 1.18;
      controls.target.copy(center);
      if (preset === 'front') {
        camera.position.set(center.x, center.y, center.z + dist);
      } else if (preset === 'side') {
        camera.position.set(center.x + dist, center.y, center.z);
      } else if (preset === 'top') {
        camera.position.set(center.x, center.y + dist, center.z + 0.001);
      } else {
        camera.position.set(center.x + dist * 0.65, center.y + dist * 0.35, center.z + dist * 0.82);
      }
      camera.lookAt(center);
      controls.update();
      setCameraPreset(preset);
      requestRenderRef.current();
    };

    useImperativeHandle(ref, () => ({
      resetCamera: (preset = 'persp') => fitCameraToBounds(preset),
      exportGlb: async () => {
        const meshObj = meshObjRef.current;
        if (!meshObj) throw new Error('No mesh to export');
        const exporter = new GLTFExporter();
        const exportScene = new THREE.Scene();
        const cloneGeo = meshObj.geometry.clone();
        const mat = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.72,
          metalness: 0.05,
        });
        const exportMesh = new THREE.Mesh(cloneGeo, mat);
        exportMesh.name = 'Dust3DModel';
        exportScene.add(exportMesh);

        const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
          exporter.parse(
            exportScene,
            (res) => {
              if (res instanceof ArrayBuffer) resolve(res);
              else resolve(new TextEncoder().encode(JSON.stringify(res)).buffer);
            },
            (err) => reject(err),
            { binary: true }
          );
        });
        cloneGeo.dispose();
        mat.dispose();
        return new Blob([buffer], { type: 'model/gltf-binary' });
      },
      exportStl: (targetHeightMm = 100) => {
        const meshObj = meshObjRef.current;
        if (!meshObj) throw new Error('No mesh to export');
        const posAttr = meshObj.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const triCount = Math.floor(posAttr.count / 3);

        // Compute bounds so we can scale to targetHeightMm and place bottom on Z=0 (slicer Z-up)
        let minX = Infinity, maxX = -Infinity;
        let minY = Infinity, maxY = -Infinity;
        let minZ = Infinity, maxZ = -Infinity;
        for (let i = 0; i < posAttr.count; i++) {
          const x = arr[i * 3];
          const y = arr[i * 3 + 1];
          const z = arr[i * 3 + 2];
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        }
        const height = Math.max(1e-5, maxY - minY);
        const scale = targetHeightMm / height;
        const cx = (minX + maxX) * 0.5;
        const cz = (minZ + maxZ) * 0.5;

        // Binary STL: 80-byte header + 4-byte uint32 triCount + 50 bytes per triangle
        const buf = new ArrayBuffer(84 + triCount * 50);
        const view = new DataView(buf);
        const headerText = `Dust3D Web Binary STL (${targetHeightMm}mm Z-up)`;
        for (let i = 0; i < Math.min(80, headerText.length); i++) {
          view.setUint8(i, headerText.charCodeAt(i));
        }
        view.setUint32(80, triCount, true);

        let offset = 84;
        for (let t = 0; t < triCount; t++) {
          const i0 = t * 9;
          // Convert Y-up (x, y, z) -> Z-up (x, -z, y) centered on X/Y with Z>=0 on print bed
          const x0 = (arr[i0] - cx) * scale;
          const y0 = -(arr[i0 + 2] - cz) * scale;
          const z0 = (arr[i0 + 1] - minY) * scale;

          const x1 = (arr[i0 + 3] - cx) * scale;
          const y1 = -(arr[i0 + 5] - cz) * scale;
          const z1 = (arr[i0 + 4] - minY) * scale;

          const x2 = (arr[i0 + 6] - cx) * scale;
          const y2 = -(arr[i0 + 8] - cz) * scale;
          const z2 = (arr[i0 + 7] - minY) * scale;

          // Outward face normal (v1-v0) x (v2-v0)
          const ux = x1 - x0, uy = y1 - y0, uz = z1 - z0;
          const vx = x2 - x0, vy = y2 - y0, vz = z2 - z0;
          let nx = uy * vz - uz * vy;
          let ny = uz * vx - ux * vz;
          let nz = ux * vy - uy * vx;
          const nLen = Math.hypot(nx, ny, nz) || 1;
          nx /= nLen; ny /= nLen; nz /= nLen;

          view.setFloat32(offset, nx, true); offset += 4;
          view.setFloat32(offset, ny, true); offset += 4;
          view.setFloat32(offset, nz, true); offset += 4;
          view.setFloat32(offset, x0, true); offset += 4;
          view.setFloat32(offset, y0, true); offset += 4;
          view.setFloat32(offset, z0, true); offset += 4;
          view.setFloat32(offset, x1, true); offset += 4;
          view.setFloat32(offset, y1, true); offset += 4;
          view.setFloat32(offset, z1, true); offset += 4;
          view.setFloat32(offset, x2, true); offset += 4;
          view.setFloat32(offset, y2, true); offset += 4;
          view.setFloat32(offset, z2, true); offset += 4;
          view.setUint16(offset, 0, true); offset += 2;
        }
        return new Blob([buf], { type: 'model/stl' });
      },
    }));

    // Decode procedural WAV bytes when animation changes
    useEffect(() => {
      animRef.current = animation;
      currentTimeRef.current = 0;

      if (audioSourceRef.current) {
        try {
          audioSourceRef.current.stop();
        } catch {}
        audioSourceRef.current = null;
      }
      audioBufferRef.current = null;

      if (animation && animation.wavBytes && animation.wavBytes.byteLength > 44) {
        const ctx = audioCtxRef.current ?? new AudioContext();
        audioCtxRef.current = ctx;
        const copy = animation.wavBytes.buffer.slice(
          animation.wavBytes.byteOffset,
          animation.wavBytes.byteOffset + animation.wavBytes.byteLength
        ) as ArrayBuffer;
        ctx
          .decodeAudioData(copy)
          .then((buf) => {
            audioBufferRef.current = buf;
          })
          .catch(() => {});
      }
    }, [animation]);

    // Sync audio playback with isPlaying & soundEnabled
    useEffect(() => {
      const stopAudio = () => {
        if (audioSourceRef.current) {
          try {
            audioSourceRef.current.stop();
          } catch {}
          audioSourceRef.current = null;
        }
      };

      if (!animation || !isPlaying || !soundEnabled || !audioBufferRef.current) {
        stopAudio();
        return;
      }

      const ctx = audioCtxRef.current;
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      stopAudio();
      const src = ctx.createBufferSource();
      src.buffer = audioBufferRef.current;
      src.loop = true;
      src.playbackRate.value = playbackSpeed;
      src.connect(ctx.destination);
      const offset = currentTimeRef.current % Math.max(0.05, audioBufferRef.current.duration);
      src.start(0, offset);
      audioSourceRef.current = src;

      return stopAudio;
    }, [animation, isPlaying, soundEnabled, playbackSpeed]);

    // Initialize Three.js scene once
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#13161c');
      sceneRef.current = scene;

      const camera = new THREE.PerspectiveCamera(
        38,
        Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
        0.01,
        100
      );
      camera.position.set(1.4, 0.9, 1.8);
      cameraRef.current = camera;

      const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: isCoarsePointer ? 'low-power' : 'default',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 1.5 : 2));
      renderer.setSize(container.clientWidth, container.clientHeight);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.1;
      controls.screenSpacePanning = true;
      controls.rotateSpeed = 0.85;
      controls.zoomSpeed = 1.1;
      controls.minDistance = 0.15;
      controls.maxDistance = 15;
      controls.target.set(0, 0.45, 0);
      controls.update();
      controlsRef.current = controls;

      // Architectural studio lighting matching Dust3D's clean clay/shaded feel
      const hemi = new THREE.HemisphereLight('#f2f6ff', '#2b3040', 1.15);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight('#fff7eb', 1.65);
      keyLight.position.set(2.8, 4.5, 3.2);
      keyLight.castShadow = true;
      const shadowSize = isCoarsePointer ? 512 : 1024;
      keyLight.shadow.mapSize.set(shadowSize, shadowSize);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 15;
      const d = 2.2;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight('#8ab8ff', 0.55);
      rimLight.position.set(-3.0, 2.2, -2.5);
      scene.add(rimLight);

      // Ground plane for soft contact shadow + subtle grid
      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(16, 16),
        new THREE.ShadowMaterial({ opacity: 0.28 })
      );
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.receiveShadow = true;
      scene.add(shadowPlane);

      const grid = new THREE.GridHelper(8, 32, '#2d3544', '#1d222c');
      (grid.material as THREE.Material).transparent = true;
      (grid.material as THREE.Material).opacity = 0.65;
      scene.add(grid);
      gridRef.current = grid;

      const bonesGroup = new THREE.Group();
      bonesGroup.renderOrder = 10;
      scene.add(bonesGroup);
      bonesGroupRef.current = bonesGroup;

      const ro = new ResizeObserver(() => {
        if (!container) return;
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRenderRef.current();
      });
      ro.observe(container);

      let rafId = 0;
      let lastReport = 0;
      let dampingFrames = 0;
      let isUserInteracting = false;
      let isUpdatingControls = false;

      // Scratch arrays for per-frame blended skinning matrices
      let blendedSkin = new Float32Array(0);
      let blendedWorld = new Float32Array(0);
      const tmpMat = new THREE.Matrix4();
      const tmpHead = new THREE.Vector3();
      const tmpTail = new THREE.Vector3();
      const tmpDir = new THREE.Vector3();
      const upVec = new THREE.Vector3(0, 1, 0);
      const tmpQuat = new THREE.Quaternion();

      const applySkinningAtTime = (anim: AnimationPayload, t: number) => {
        const meshObj = meshObjRef.current;
        const restPos = restPositionsRef.current;
        const restNrm = restNormalsRef.current;
        const sIdx = skinIndicesRef.current;
        const sWgt = skinWeightsRef.current;
        if (!meshObj || !restPos || !restNrm || !sIdx || !sWgt) return;
        if (anim.frameCount === 0 || anim.boneCount === 0) return;

        const duration = Math.max(0.001, anim.duration);
        const clampedT = anim.loop ? ((t % duration) + duration) % duration : Math.min(t, duration);

        // Find surrounding keyframe pair
        let f0 = 0;
        let f1 = 0;
        let alpha = 0;
        const times = anim.times;
        if (anim.frameCount > 1) {
          for (let i = 0; i < anim.frameCount - 1; i++) {
            if (clampedT >= times[i] && clampedT <= times[i + 1]) {
              f0 = i;
              f1 = i + 1;
              const span = times[f1] - times[f0];
              alpha = span > 1e-6 ? (clampedT - times[f0]) / span : 0;
              break;
            }
          }
          if (clampedT >= times[anim.frameCount - 1]) {
            f0 = anim.frameCount - 1;
            f1 = anim.loop ? 0 : f0;
            alpha = 0;
          }
        }

        const bc = anim.boneCount;
        const needed = bc * 16;
        if (blendedSkin.length !== needed) {
          blendedSkin = new Float32Array(needed);
          blendedWorld = new Float32Array(needed);
        }

        const off0 = f0 * needed;
        const off1 = f1 * needed;
        const invAlpha = 1 - alpha;
        const sm = anim.skinMatrices;
        const wm = anim.worldMatrices;

        for (let i = 0; i < needed; i++) {
          blendedSkin[i] = sm[off0 + i] * invAlpha + sm[off1 + i] * alpha;
          blendedWorld[i] = wm[off0 + i] * invAlpha + wm[off1 + i] * alpha;
        }

        // Apply 4-bone linear blend skinning to mesh positions & normals
        const posAttr = meshObj.geometry.getAttribute('position') as THREE.BufferAttribute;
        const nrmAttr = meshObj.geometry.getAttribute('normal') as THREE.BufferAttribute;
        const outPos = posAttr.array as Float32Array;
        const outNrm = nrmAttr.array as Float32Array;
        const cornerCount = restPos.length / 3;

        for (let c = 0; c < cornerCount; c++) {
          const p3 = c * 3;
          const s4 = c * 4;
          const px = restPos[p3];
          const py = restPos[p3 + 1];
          const pz = restPos[p3 + 2];
          const nx = restNrm[p3];
          const ny = restNrm[p3 + 1];
          const nz = restNrm[p3 + 2];

          let rx = 0, ry = 0, rz = 0;
          let rnx = 0, rny = 0, rnz = 0;

          for (let k = 0; k < 4; k++) {
            const w = sWgt[s4 + k];
            if (w <= 0) continue;
            const mOff = sIdx[s4 + k] * 16;
            // Column-major 4x4: M00=0, M01=1, M02=2, M10=4, M11=5, M12=6, M20=8, M21=9, M22=10, M30=12, M31=13, M32=14
            rx += w * (px * blendedSkin[mOff] + py * blendedSkin[mOff + 4] + pz * blendedSkin[mOff + 8] + blendedSkin[mOff + 12]);
            ry += w * (px * blendedSkin[mOff + 1] + py * blendedSkin[mOff + 5] + pz * blendedSkin[mOff + 9] + blendedSkin[mOff + 13]);
            rz += w * (px * blendedSkin[mOff + 2] + py * blendedSkin[mOff + 6] + pz * blendedSkin[mOff + 10] + blendedSkin[mOff + 14]);

            rnx += w * (nx * blendedSkin[mOff] + ny * blendedSkin[mOff + 4] + nz * blendedSkin[mOff + 8]);
            rny += w * (nx * blendedSkin[mOff + 1] + ny * blendedSkin[mOff + 5] + nz * blendedSkin[mOff + 9]);
            rnz += w * (nx * blendedSkin[mOff + 2] + ny * blendedSkin[mOff + 6] + nz * blendedSkin[mOff + 10]);
          }

          outPos[p3] = rx;
          outPos[p3 + 1] = ry;
          outPos[p3 + 2] = rz;

          const nl = Math.hypot(rnx, rny, rnz) || 1;
          outNrm[p3] = rnx / nl;
          outNrm[p3 + 1] = rny / nl;
          outNrm[p3 + 2] = rnz / nl;
        }

        posAttr.needsUpdate = true;
        nrmAttr.needsUpdate = true;

        // Update animated 3D bone visualizers
        const bg = bonesGroupRef.current;
        const bonesMeta = bonesMetaRef.current;
        if (bg && bg.visible && bg.children.length === bonesMeta.length) {
          for (let bi = 0; bi < bonesMeta.length; bi++) {
            const boneObj = bg.children[bi];
            const mOff = bi * 16;
            tmpMat.fromArray(blendedWorld, mOff);
            const len = Math.max(0.02, bonesMeta[bi].length);
            tmpHead.set(0, 0, 0).applyMatrix4(tmpMat);
            tmpTail.set(0, 0, len).applyMatrix4(tmpMat);
            tmpDir.subVectors(tmpTail, tmpHead);
            const actualLen = Math.max(0.015, tmpDir.length());
            tmpDir.normalize();
            tmpQuat.setFromUnitVectors(upVec, tmpDir);
            boneObj.position.copy(tmpHead);
            boneObj.quaternion.copy(tmpQuat);
            boneObj.scale.set(1, actualLen, 1);
          }
        }

        // Scroll ground grid for locomotion clips
        if (gridRef.current && Math.abs(anim.movementSpeed) > 1e-4) {
          const cell = 0.25;
          const travel = (clampedT * anim.movementSpeed) % cell;
          gridRef.current.position.set(
            -anim.movementDirectionX * travel,
            0,
            -anim.movementDirectionZ * travel
          );
        } else if (gridRef.current) {
          gridRef.current.position.set(0, 0, 0);
        }
      };

      const renderFrame = (now: number) => {
        rafId = 0;
        if (document.hidden) return;
        const dt = Math.min(0.1, (now - lastClockRef.current) / 1000);
        lastClockRef.current = now;

        const anim = animRef.current;
        const animActive = Boolean(anim && anim.success && anim.frameCount > 0);
        if (animActive && anim) {
          if (scrubTimeRef.current !== null) {
            currentTimeRef.current = scrubTimeRef.current;
          } else if (isPlayingRef.current) {
            currentTimeRef.current += dt * speedRef.current;
            if (anim.loop && anim.duration > 0) {
              currentTimeRef.current = currentTimeRef.current % anim.duration;
            } else if (currentTimeRef.current > anim.duration) {
              currentTimeRef.current = 0;
            }
          }
          applySkinningAtTime(anim, currentTimeRef.current);
          renderer.shadowMap.needsUpdate = true;

          if (onTimeUpdateRef.current && now - lastReport > 50) {
            lastReport = now;
            onTimeUpdateRef.current(currentTimeRef.current);
          }
        }

        const prevPosX = camera.position.x, prevPosY = camera.position.y, prevPosZ = camera.position.z;
        const prevTgtX = controls.target.x, prevTgtY = controls.target.y, prevTgtZ = controls.target.z;
        isUpdatingControls = true;
        controls.update();
        isUpdatingControls = false;
        renderer.render(scene, camera);

        const moved =
          Math.abs(camera.position.x - prevPosX) +
          Math.abs(camera.position.y - prevPosY) +
          Math.abs(camera.position.z - prevPosZ) +
          Math.abs(controls.target.x - prevTgtX) +
          Math.abs(controls.target.y - prevTgtY) +
          Math.abs(controls.target.z - prevTgtZ);

        // Keep rendering smoothly while animating, dragging camera, or damping hasn't settled;
        // drop to literal 0 FPS once still.
        const needsContinuous =
          (animActive && isPlayingRef.current && scrubTimeRef.current === null) ||
          isUserInteracting ||
          (dampingFrames > 0 && (dampingFrames > 38 || moved > 1e-5));

        if (dampingFrames > 0) dampingFrames--;

        if (needsContinuous) {
          rafId = requestAnimationFrame(renderFrame);
        }
      };

      const scheduleRender = () => {
        if (document.hidden) return;
        if (rafId === 0) {
          lastClockRef.current = performance.now();
          rafId = requestAnimationFrame(renderFrame);
        }
      };
      requestRenderRef.current = scheduleRender;

      const onVisibilityChange = () => {
        if (document.hidden) {
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
          if (audioSourceRef.current) {
            try {
              audioSourceRef.current.stop();
            } catch {}
            audioSourceRef.current = null;
          }
        } else {
          lastClockRef.current = performance.now();
          scheduleRender();
        }
      };
      document.addEventListener('visibilitychange', onVisibilityChange);

      const onControlStart = () => {
        isUserInteracting = true;
        dampingFrames = 40;
        scheduleRender();
      };
      const onControlEnd = () => {
        isUserInteracting = false;
        dampingFrames = 40;
        scheduleRender();
      };
      const onControlChange = () => {
        // Ignore events emitted by our own controls.update() inside renderFrame
        if (isUpdatingControls) return;
        dampingFrames = 40;
        scheduleRender();
      };

      controls.addEventListener('start', onControlStart);
      controls.addEventListener('end', onControlEnd);
      controls.addEventListener('change', onControlChange);

      scheduleRender();

      return () => {
        if (rafId) cancelAnimationFrame(rafId);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        controls.removeEventListener('start', onControlStart);
        controls.removeEventListener('end', onControlEnd);
        controls.removeEventListener('change', onControlChange);
        ro.disconnect();
        controls.dispose();
        shadowPlane.geometry.dispose();
        (shadowPlane.material as THREE.Material).dispose();
        grid.geometry.dispose();
        (grid.material as THREE.Material).dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, []);

    // Rebuild 3D geometry + skeleton whenever mesh payload updates
    const lastFittedSeqRef = useRef(-1);
    useEffect(() => {
      const scene = sceneRef.current;
      const bonesGroup = bonesGroupRef.current;
      if (!scene || !bonesGroup) return;

      // Clear previous mesh & wireframe
      if (meshObjRef.current) {
        scene.remove(meshObjRef.current);
        meshObjRef.current.geometry.dispose();
        (meshObjRef.current.material as THREE.Material).dispose();
        meshObjRef.current = null;
      }
      if (wireObjRef.current) {
        scene.remove(wireObjRef.current);
        wireObjRef.current.geometry.dispose();
        (wireObjRef.current.material as THREE.Material).dispose();
        wireObjRef.current = null;
      }
      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      while (bonesGroup.children.length > 0) {
        const child = bonesGroup.children[0];
        child.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            if (obj.geometry && !disposedGeos.has(obj.geometry)) {
              disposedGeos.add(obj.geometry);
              obj.geometry.dispose();
            }
            if (obj.material) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const m of mats) {
                if (!disposedMats.has(m)) {
                  disposedMats.add(m);
                  m.dispose();
                }
              }
            }
          }
        });
        bonesGroup.remove(child);
      }

      if (!mesh || !mesh.success || mesh.empty || mesh.positions.length === 0) {
        restPositionsRef.current = null;
        restNormalsRef.current = null;
        skinIndicesRef.current = null;
        skinWeightsRef.current = null;
        bonesMetaRef.current = [];
        if (rendererRef.current) rendererRef.current.shadowMap.needsUpdate = true;
        requestRenderRef.current();
        return;
      }

      // Copy rest pose buffers for animation skinning
      restPositionsRef.current = new Float32Array(mesh.positions);
      restNormalsRef.current = new Float32Array(mesh.normals);
      skinIndicesRef.current = mesh.skinIndices;
      skinWeightsRef.current = mesh.skinWeights;
      bonesMetaRef.current = mesh.bones;

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(mesh.positions), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(mesh.normals), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(mesh.colors), 3));
      geo.computeBoundingBox();
      geo.computeBoundingSphere();

      const mat = new THREE.MeshStandardMaterial({
        vertexColors: renderStyle === 'shaded',
        color: renderStyle === 'clay' ? CLAY_COLOR : '#ffffff',
        roughness: renderStyle === 'clay' ? 0.85 : 0.68,
        metalness: 0.04,
        side: THREE.DoubleSide,
        transparent: xrayMode || renderStyle === 'wireframe',
        opacity: renderStyle === 'wireframe' ? 0.16 : xrayMode ? 0.42 : 1.0,
        depthWrite: !(xrayMode || renderStyle === 'wireframe'),
      });

      const meshObj = new THREE.Mesh(geo, mat);
      meshObj.castShadow = !xrayMode && renderStyle !== 'wireframe';
      meshObj.receiveShadow = true;
      scene.add(meshObj);
      meshObjRef.current = meshObj;

      // Quad/tri wireframe overlay
      if (mesh.wireframePositions.length > 0) {
        const wGeo = new THREE.BufferGeometry();
        wGeo.setAttribute('position', new THREE.BufferAttribute(mesh.wireframePositions, 3));
        const wMat = new THREE.LineBasicMaterial({
          color: renderStyle === 'wireframe' ? '#7cd4ff' : '#0f131a',
          transparent: true,
          opacity: renderStyle === 'wireframe' ? 0.85 : 0.35,
        });
        const wireObj = new THREE.LineSegments(wGeo, wMat);
        wireObj.visible = showWireframe || renderStyle === 'wireframe';
        scene.add(wireObj);
        wireObjRef.current = wireObj;
      }

      // Build 3D bone visualizers (octahedral cones pointing along +Y, scaled by bone length)
      const coneGeo = new THREE.ConeGeometry(0.022, 1.0, 4);
      coneGeo.translate(0, 0.5, 0);
      const jointGeo = new THREE.SphereGeometry(0.02, 10, 8);
      const upVec = new THREE.Vector3(0, 1, 0);

      for (const bone of mesh.bones) {
        const isSelected = selectedBoneName === bone.name;
        const boneMat = new THREE.MeshStandardMaterial({
          color: isSelected ? '#ff9f43' : '#38d9a9',
          emissive: isSelected ? '#ff7b00' : '#0b5d47',
          emissiveIntensity: 0.45,
          roughness: 0.3,
          depthTest: false,
          transparent: true,
          opacity: 0.92,
        });
        const holder = new THREE.Group();
        const cone = new THREE.Mesh(coneGeo, boneMat);
        const joint = new THREE.Mesh(jointGeo, boneMat);
        holder.add(cone);
        holder.add(joint);

        const head = new THREE.Vector3(bone.posX, bone.posY, bone.posZ);
        const tail = new THREE.Vector3(bone.endX, bone.endY, bone.endZ);
        const dir = new THREE.Vector3().subVectors(tail, head);
        const len = Math.max(0.02, dir.length());
        dir.normalize();
        holder.position.copy(head);
        holder.quaternion.setFromUnitVectors(upVec, dir);
        holder.scale.set(1, len, 1);
        bonesGroup.add(holder);
      }
      bonesGroup.visible = showBones;

      // Ground grid right underneath model minimum Y
      if (gridRef.current && geo.boundingBox) {
        const minY = Math.min(0, geo.boundingBox.min.y);
        gridRef.current.position.y = mesh.hasRig ? 0 : minY;
      }

      if (rendererRef.current) rendererRef.current.shadowMap.needsUpdate = true;

      if (lastFittedSeqRef.current !== modelLoadSeq) {
        lastFittedSeqRef.current = modelLoadSeq;
        fitCameraToBounds('persp');
      } else {
        requestRenderRef.current();
      }
    }, [mesh, modelLoadSeq]);

    // Update material & visibility toggles without rebuilding geometry
    useEffect(() => {
      const meshObj = meshObjRef.current;
      if (meshObj) {
        const mat = meshObj.material as THREE.MeshStandardMaterial;
        mat.vertexColors = renderStyle === 'shaded';
        mat.color.copy(renderStyle === 'clay' ? CLAY_COLOR : new THREE.Color('#ffffff'));
        mat.roughness = renderStyle === 'clay' ? 0.85 : 0.68;
        mat.transparent = xrayMode || renderStyle === 'wireframe';
        mat.opacity = renderStyle === 'wireframe' ? 0.16 : xrayMode ? 0.42 : 1.0;
        mat.depthWrite = !(xrayMode || renderStyle === 'wireframe');
        mat.needsUpdate = true;
        meshObj.castShadow = !xrayMode && renderStyle !== 'wireframe';
      }
      if (wireObjRef.current) {
        wireObjRef.current.visible = (showWireframe || renderStyle === 'wireframe') && !animation;
        const wMat = wireObjRef.current.material as THREE.LineBasicMaterial;
        wMat.color.set(renderStyle === 'wireframe' ? '#7cd4ff' : '#0f131a');
        wMat.opacity = renderStyle === 'wireframe' ? 0.85 : 0.35;
      }
      if (bonesGroupRef.current) {
        bonesGroupRef.current.visible = showBones;
      }
      if (rendererRef.current) rendererRef.current.shadowMap.needsUpdate = true;
      requestRenderRef.current();
    }, [renderStyle, showWireframe, showBones, xrayMode, animation, isPlaying, scrubTime]);

    // Highlight selected bone in 3D without rebuilding mesh
    useEffect(() => {
      const bg = bonesGroupRef.current;
      if (!bg) return;
      bonesMetaRef.current.forEach((bone, i) => {
        const holder = bg.children[i];
        if (!holder) return;
        const isSel = selectedBoneName === bone.name;
        holder.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            const mat = obj.material as THREE.MeshStandardMaterial;
            mat.color.set(isSel ? '#ff9f43' : '#38d9a9');
            mat.emissive.set(isSel ? '#ff7b00' : '#0b5d47');
          }
        });
      });
      requestRenderRef.current();
    }, [selectedBoneName]);

    return (
      <div className="viewport-3d-wrap">
        <div ref={containerRef} className="viewport-3d-canvas" />
        <div className="viewport-cam-pills">
          {(['persp', 'front', 'side', 'top'] as const).map((p) => (
            <button
              key={p}
              className={`cam-pill ${cameraPreset === p ? 'active' : ''}`}
              onClick={() => fitCameraToBounds(p)}
              title={`Snap camera to ${p} view`}
            >
              {p === 'persp' ? '3D' : p.charAt(0).toUpperCase() + p.slice(1)}
            </button>
          ))}
        </div>
        <div className="viewport-hint">
          Drag to orbit · Pinch / scroll to zoom · 2-finger pan
        </div>
      </div>
    );
  }
);
