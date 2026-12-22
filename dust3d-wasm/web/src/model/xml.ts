import type { DustComponent, DustDocument, DustEdge, DustNode, DustPart } from './types';

export function createUuid(): string {
  const hex = () =>
    Math.floor(Math.random() * 0x10000)
      .toString(16)
      .padStart(4, '0');
  return `{${hex()}${hex()}-${hex()}-${hex()}-${hex()}-${hex()}${hex()}${hex()}}`;
}

export function dustColorToHex(raw: string | undefined): string {
  if (!raw) return '#e4e2dd';
  if (raw.startsWith('#') && raw.length === 9) {
    // Dust3D uses #AARRGGBB
    return '#' + raw.slice(3).toLowerCase();
  }
  if (raw.startsWith('#') && raw.length === 7) {
    return raw.toLowerCase();
  }
  return '#e4e2dd';
}

export function hexToDustColor(hex: string): string {
  const clean = hex.replace('#', '').padStart(6, '0').slice(0, 6).toLowerCase();
  return `#ff${clean}`;
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function attrsToRecord(el: Element): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    out[attr.name] = attr.value;
  }
  return out;
}

function toBool(v: string | undefined, fallback: boolean): boolean {
  if (v === undefined) return fallback;
  return v === 'true' || v === '1';
}

export function parseDustXml(xmlText: string): DustDocument {
  const parser = new DOMParser();
  const xml = parser.parseFromString(xmlText, 'application/xml');
  const canvasEl = xml.querySelector('canvas');
  if (!canvasEl) {
    throw new Error('Invalid Dust3D XML: missing <canvas> root element');
  }

  const canvasAttrs = attrsToRecord(canvasEl);
  const originX = parseFloat(canvasAttrs.originX ?? '0.5') || 0.5;
  const originY = parseFloat(canvasAttrs.originY ?? '0.5') || 0.5;
  const originZ = parseFloat(canvasAttrs.originZ ?? '1.5') || 1.5;
  const rigType = canvasAttrs.rigType ?? '';
  const headHasEyelids = toBool(canvasAttrs.headHasEyelids, false);
  const canvasExtra: Record<string, string> = {};
  for (const [k, v] of Object.entries(canvasAttrs)) {
    if (!['originX', 'originY', 'originZ', 'rigType', 'headHasEyelids'].includes(k)) {
      canvasExtra[k] = v;
    }
  }

  const nodes: Record<string, DustNode> = {};
  const nodesParent = canvasEl.querySelector(':scope > nodes');
  if (nodesParent) {
    for (const el of Array.from(nodesParent.children)) {
      const a = attrsToRecord(el);
      if (!a.id) continue;
      const extra: Record<string, string> = {};
      for (const [k, v] of Object.entries(a)) {
        if (!['id', 'partId', 'x', 'y', 'z', 'radius'].includes(k)) extra[k] = v;
      }
      nodes[a.id] = {
        id: a.id,
        partId: a.partId ?? '',
        x: parseFloat(a.x ?? '0.5') || 0,
        y: parseFloat(a.y ?? '0.5') || 0,
        z: parseFloat(a.z ?? '1.5') || 0,
        radius: Math.max(0.002, parseFloat(a.radius ?? '0.05') || 0.05),
        extra,
      };
    }
  }

  const edges: Record<string, DustEdge> = {};
  const edgesParent = canvasEl.querySelector(':scope > edges');
  if (edgesParent) {
    for (const el of Array.from(edgesParent.children)) {
      const a = attrsToRecord(el);
      if (!a.id) continue;
      const extra: Record<string, string> = {};
      for (const [k, v] of Object.entries(a)) {
        if (!['id', 'partId', 'from', 'to', 'boneName'].includes(k)) extra[k] = v;
      }
      edges[a.id] = {
        id: a.id,
        partId: a.partId ?? '',
        from: a.from ?? '',
        to: a.to ?? '',
        boneName: a.boneName || undefined,
        extra,
      };
    }
  }

  const parts: Record<string, DustPart> = {};
  const partsParent = canvasEl.querySelector(':scope > parts');
  if (partsParent) {
    for (const el of Array.from(partsParent.children)) {
      const a = attrsToRecord(el);
      if (!a.id) continue;
      const extra: Record<string, string> = {};
      for (const [k, v] of Object.entries(a)) {
        if (
          ![
            'id',
            'visible',
            'locked',
            'disabled',
            'xMirrored',
            'subdived',
            'rounded',
            'chamfered',
            'cutFace',
            'target',
            'deformWidth',
            'deformThickness',
            'hollowThickness',
          ].includes(k)
        ) {
          extra[k] = v;
        }
      }
      parts[a.id] = {
        id: a.id,
        visible: toBool(a.visible, true),
        locked: toBool(a.locked, false),
        disabled: toBool(a.disabled, false),
        xMirrored: toBool(a.xMirrored, false),
        subdived: toBool(a.subdived, false),
        rounded: toBool(a.rounded, false),
        chamfered: toBool(a.chamfered, false),
        cutFace: a.cutFace ?? 'Quad',
        target: a.target ?? 'Model',
        deformWidth: a.deformWidth ? parseFloat(a.deformWidth) : undefined,
        deformThickness: a.deformThickness ? parseFloat(a.deformThickness) : undefined,
        hollowThickness: a.hollowThickness ? parseFloat(a.hollowThickness) : undefined,
        extra,
      };
    }
  }

  const components: Record<string, DustComponent> = {};
  const parseComponentList = (parent: Element): string[] => {
    const childIds: string[] = [];
    for (const el of Array.from(parent.children)) {
      const a = attrsToRecord(el);
      if (!a.id) continue;
      childIds.push(a.id);
      const extra: Record<string, string> = {};
      for (const [k, v] of Object.entries(a)) {
        if (
          ![
            'id',
            'name',
            'linkData',
            'linkDataType',
            'color',
            'combineMode',
            'smoothCutoffDegrees',
            'expanded',
            'children',
          ].includes(k)
        ) {
          extra[k] = v;
        }
      }
      const nestedChildren = parseComponentList(el);
      components[a.id] = {
        id: a.id,
        name: a.name ?? '',
        linkData: a.linkData ?? '',
        linkDataType: a.linkDataType ?? '',
        color: dustColorToHex(a.color),
        combineMode: a.combineMode ?? 'Normal',
        smoothCutoffDegrees: a.smoothCutoffDegrees ? parseFloat(a.smoothCutoffDegrees) : undefined,
        expanded: toBool(a.expanded, false),
        children: nestedChildren,
        extra,
      };
    }
    return childIds;
  };

  let rootChildren: string[] = [];
  const componentsParent = canvasEl.querySelector(':scope > components');
  if (componentsParent) {
    rootChildren = parseComponentList(componentsParent);
  }

  // Fallback for legacy <partIdList>
  if (rootChildren.length === 0) {
    for (const partId of Object.keys(parts)) {
      const cid = createUuid();
      components[cid] = {
        id: cid,
        name: '',
        linkData: partId,
        linkDataType: 'partId',
        color: '#e4e2dd',
        combineMode: 'Normal',
        expanded: false,
        children: [],
        extra: {},
      };
      rootChildren.push(cid);
    }
  }

  const animationsXml: Record<string, Record<string, string>> = {};
  const animsParent = canvasEl.querySelector(':scope > animations');
  if (animsParent) {
    for (const el of Array.from(animsParent.children)) {
      const a = attrsToRecord(el);
      if (a.id) animationsXml[a.id] = a;
    }
  }

  return {
    originX,
    originY,
    originZ,
    rigType,
    headHasEyelids,
    canvasExtra,
    nodes,
    edges,
    parts,
    components,
    rootChildren,
    animationsXml,
  };
}

function formatAttrs(attrs: Record<string, string | undefined>): string {
  return Object.entries(attrs)
    .filter(([, v]) => v !== undefined && v !== '')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}="${escapeXmlAttr(v!)}"`)
    .join(' ');
}

export function serializeDustXml(doc: DustDocument): string {
  const lines: string[] = ['<?xml version="1.0" encoding="UTF-8"?>'];

  const canvasAttrs: Record<string, string | undefined> = {
    ...doc.canvasExtra,
    originX: doc.originX.toFixed(6),
    originY: doc.originY.toFixed(6),
    originZ: doc.originZ.toFixed(6),
    rigType: doc.rigType || undefined,
    headHasEyelids: doc.headHasEyelids ? 'true' : undefined,
  };
  lines.push(`<canvas ${formatAttrs(canvasAttrs)}>`);

  lines.push(' <nodes>');
  for (const node of Object.values(doc.nodes)) {
    const attrs: Record<string, string | undefined> = {
      ...node.extra,
      id: node.id,
      partId: node.partId,
      x: node.x.toFixed(6),
      y: node.y.toFixed(6),
      z: node.z.toFixed(6),
      radius: node.radius.toFixed(6),
    };
    lines.push(`  <node ${formatAttrs(attrs)}/>`);
  }
  lines.push(' </nodes>');

  lines.push(' <edges>');
  for (const edge of Object.values(doc.edges)) {
    const attrs: Record<string, string | undefined> = {
      ...edge.extra,
      id: edge.id,
      partId: edge.partId,
      from: edge.from,
      to: edge.to,
      boneName: edge.boneName || undefined,
    };
    lines.push(`  <edge ${formatAttrs(attrs)}/>`);
  }
  lines.push(' </edges>');

  lines.push(' <parts>');
  for (const part of Object.values(doc.parts)) {
    const attrs: Record<string, string | undefined> = {
      ...part.extra,
      id: part.id,
      visible: String(part.visible),
      locked: String(part.locked),
      disabled: String(part.disabled),
      xMirrored: String(part.xMirrored),
      subdived: String(part.subdived),
      rounded: String(part.rounded),
      chamfered: String(part.chamfered),
      cutFace: part.cutFace && part.cutFace !== 'Quad' ? part.cutFace : undefined,
      target: part.target && part.target !== 'Model' ? part.target : undefined,
      deformWidth: part.deformWidth !== undefined ? part.deformWidth.toFixed(6) : undefined,
      deformThickness: part.deformThickness !== undefined ? part.deformThickness.toFixed(6) : undefined,
      hollowThickness: part.hollowThickness !== undefined && part.hollowThickness > 0 ? part.hollowThickness.toFixed(6) : undefined,
    };
    lines.push(`  <part ${formatAttrs(attrs)}/>`);
  }
  lines.push(' </parts>');

  lines.push(' <components>');
  const emitComponent = (cid: string, depth: number) => {
    const comp = doc.components[cid];
    if (!comp) return;
    const indent = ' '.repeat(depth);
    const attrs: Record<string, string | undefined> = {
      ...comp.extra,
      id: comp.id,
      name: comp.name || undefined,
      linkData: comp.linkData || undefined,
      linkDataType: comp.linkDataType || undefined,
      color: hexToDustColor(comp.color),
      combineMode: comp.combineMode || 'Normal',
      smoothCutoffDegrees: comp.smoothCutoffDegrees !== undefined ? comp.smoothCutoffDegrees.toFixed(6) : undefined,
      expanded: String(comp.expanded),
    };
    lines.push(`${indent}<component ${formatAttrs(attrs)}>`);
    for (const childId of comp.children) {
      emitComponent(childId, depth + 1);
    }
    lines.push(`${indent}</component>`);
  };
  for (const cid of doc.rootChildren) {
    emitComponent(cid, 2);
  }
  lines.push(' </components>');

  if (Object.keys(doc.animationsXml).length > 0) {
    lines.push(' <animations>');
    for (const animAttrs of Object.values(doc.animationsXml)) {
      lines.push(`  <animation ${formatAttrs(animAttrs)}/>`);
    }
    lines.push(' </animations>');
  }

  lines.push('</canvas>');
  return lines.join('\n');
}

export function createEmptyDocument(): DustDocument {
  return {
    originX: 0.5,
    originY: 0.5,
    originZ: 1.5,
    rigType: '',
    headHasEyelids: false,
    canvasExtra: {},
    nodes: {},
    edges: {},
    parts: {},
    components: {},
    rootChildren: [],
    animationsXml: {},
  };
}

export function createStarterDocument(): DustDocument {
  const bodyPartId = createUuid();
  const armPartId = createUuid();
  const bodyCompId = createUuid();
  const armCompId = createUuid();

  const n1 = createUuid();
  const n2 = createUuid();
  const n3 = createUuid();
  const n4 = createUuid();
  const a1 = createUuid();
  const a2 = createUuid();
  const a3 = createUuid();

  const originX = 0.5;
  const originY = 0.5;
  const originZ = 1.5;

  return {
    originX,
    originY,
    originZ,
    rigType: 'Biped',
    headHasEyelids: false,
    canvasExtra: {},
    nodes: {
      [n1]: { id: n1, partId: bodyPartId, x: 0.5, y: 0.25, z: 1.5, radius: 0.085, extra: {} },
      [n2]: { id: n2, partId: bodyPartId, x: 0.5, y: 0.39, z: 1.5, radius: 0.095, extra: {} },
      [n3]: { id: n3, partId: bodyPartId, x: 0.5, y: 0.55, z: 1.5, radius: 0.085, extra: {} },
      [n4]: { id: n4, partId: bodyPartId, x: 0.5, y: 0.72, z: 1.5, radius: 0.07, extra: {} },
      [a1]: { id: a1, partId: armPartId, x: 0.59, y: 0.4, z: 1.5, radius: 0.042, extra: {} },
      [a2]: { id: a2, partId: armPartId, x: 0.72, y: 0.48, z: 1.51, radius: 0.036, extra: {} },
      [a3]: { id: a3, partId: armPartId, x: 0.82, y: 0.56, z: 1.48, radius: 0.03, extra: {} },
    },
    edges: {
      [createUuid()]: { id: createUuid(), partId: bodyPartId, from: n1, to: n2, boneName: 'Head', extra: {} },
      [createUuid()]: { id: createUuid(), partId: bodyPartId, from: n2, to: n3, boneName: 'Chest', extra: {} },
      [createUuid()]: { id: createUuid(), partId: bodyPartId, from: n3, to: n4, boneName: 'Hips', extra: {} },
      [createUuid()]: { id: createUuid(), partId: armPartId, from: a1, to: a2, boneName: 'LeftUpperArm', extra: {} },
      [createUuid()]: { id: createUuid(), partId: armPartId, from: a2, to: a3, boneName: 'LeftLowerArm', extra: {} },
    },
    parts: {
      [bodyPartId]: {
        id: bodyPartId,
        visible: true,
        locked: false,
        disabled: false,
        xMirrored: false,
        subdived: true,
        rounded: true,
        chamfered: false,
        cutFace: 'Hexagon',
        target: 'Model',
        extra: {},
      },
      [armPartId]: {
        id: armPartId,
        visible: true,
        locked: false,
        disabled: false,
        xMirrored: true,
        subdived: true,
        rounded: true,
        chamfered: false,
        cutFace: 'Quad',
        target: 'Model',
        extra: {},
      },
    },
    components: {
      [bodyCompId]: {
        id: bodyCompId,
        name: 'Body',
        linkData: bodyPartId,
        linkDataType: 'partId',
        color: '#6ec4a7',
        combineMode: 'Normal',
        smoothCutoffDegrees: 120,
        expanded: false,
        children: [],
        extra: {},
      },
      [armCompId]: {
        id: armCompId,
        name: 'Arms',
        linkData: armPartId,
        linkDataType: 'partId',
        color: '#f2b880',
        combineMode: 'Normal',
        smoothCutoffDegrees: 120,
        expanded: false,
        children: [],
        extra: {},
      },
    },
    rootChildren: [bodyCompId, armCompId],
    animationsXml: {},
  };
}

export function fixEdgeIds(doc: DustDocument): DustDocument {
  // Ensure each edge's key matches edge.id
  const fixed: Record<string, DustEdge> = {};
  for (const edge of Object.values(doc.edges)) {
    fixed[edge.id] = edge;
  }
  return { ...doc, edges: fixed };
}

export function parseRigTemplateBones(rigXml: string): { name: string; parent: string }[] {
  const parser = new DOMParser();
  const xml = parser.parseFromString(rigXml, 'application/xml');
  return Array.from(xml.querySelectorAll('bone')).map((el) => ({
    name: el.getAttribute('name') ?? '',
    parent: el.getAttribute('parent') ?? '',
  }));
}

export function getComponentForPart(doc: DustDocument, partId: string): DustComponent | undefined {
  return Object.values(doc.components).find(
    (c) => c.linkDataType === 'partId' && c.linkData === partId
  );
}
