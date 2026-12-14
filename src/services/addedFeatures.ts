import type { TreePoint, TreePolygon } from "@/types";

// Features added with the map's "Add census data" tool. GitHub Pages has no
// server, so they are kept in this browser's localStorage only.
const KEY = "agri-census-added-features-v1";

export interface AddedFeatures {
  trees: TreePoint[];
  areas: TreePolygon[];
}

// Older versions of the Dashboard stored additions under these two keys.
const OLD_TREE_KEY = "agri-added-tree-points";
const OLD_AREA_KEY = "agri-added-tree-polygons";

function readArray(key: string): any[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(key) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function mergeById<T>(a: T[], b: T[], id: (x: T) => string): T[] {
  const seen = new Set(a.map(id));
  return [...a, ...b.filter((x) => !seen.has(id(x)))];
}

export function loadAddedFeatures(): AddedFeatures {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) || "null");
    const current: AddedFeatures = {
      trees: Array.isArray(parsed?.trees) ? parsed.trees : [],
      areas: Array.isArray(parsed?.areas) ? parsed.areas : [],
    };
    // One-time migration of anything saved by the older Dashboard code.
    const oldTrees = readArray(OLD_TREE_KEY);
    const oldAreas = readArray(OLD_AREA_KEY);
    if (oldTrees.length || oldAreas.length) {
      const merged = {
        trees: mergeById(current.trees, oldTrees, (t: TreePoint) => t.treeId),
        areas: mergeById(current.areas, oldAreas, (a: TreePolygon) => a.areaId),
      };
      saveAddedFeatures(merged);
      window.localStorage.removeItem(OLD_TREE_KEY);
      window.localStorage.removeItem(OLD_AREA_KEY);
      return merged;
    }
    return current;
  } catch {
    return { trees: [], areas: [] };
  }
}

export function saveAddedFeatures(value: AddedFeatures): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Storage may be blocked (private mode); the tool still works for this session.
  }
}
