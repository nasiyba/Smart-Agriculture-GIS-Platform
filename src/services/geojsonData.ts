import { LOCAL_GEOJSON_PATHS } from "@/config/gisConfig";
import type { FarmBoundary, TreePoint, TreePolygon } from "@/types";

// ---------------------------------------------------------------------------
// Reads the three converted GeoJSON files (see convert_geojson.py) as static
// assets from /public/data and maps them into the app's domain types. This
// is the "real data, no GIS server" path — swap DATA_SOURCE_MODE to "arcgis"
// later and these files become unnecessary.
// ---------------------------------------------------------------------------

interface GeoJsonFeatureCollection {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    geometry: { type: string; coordinates: any };
    properties: Record<string, any>;
  }>;
}

type LocalCensusData = {
  farms: FarmBoundary[];
  treePoints: TreePoint[];
  treePolygons: TreePolygon[];
};

let cache: LocalCensusData | null = null;
let loadPromise: Promise<LocalCensusData> | null = null;
function cleanText(value: unknown): string {
  return String(value ?? "").trim();
}

function cleanFarmId(value: unknown): string {
  const raw = cleanText(value).toUpperCase();
  const match = raw.match(/^([A-Z]+)0*(\d+)$/);
  if (!match) return raw;
  const n = Number(match[2]);
  return `${match[1]}${n < 10 ? `0${n}` : n}`;
}

function centroidOfRings(rings: number[][][]): [number, number] {
  const outer = rings[0] ?? [];
  if (outer.length === 0) return [0, 0];
  let x = 0;
  let y = 0;
  for (const [lon, lat] of outer) {
    x += lon;
    y += lat;
  }
  return [x / outer.length, y / outer.length];
}

async function fetchGeoJson(url: string): Promise<GeoJsonFeatureCollection> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load ${url} (${res.status}). Did you run convert_geojson.py and copy the output into public/data?`);
  }
  return res.json();
}

export async function loadLocalGeoJsonCensus(): Promise<LocalCensusData> {
  if (cache) return cache;
  // Important performance fix: several parts of the app request census data at
  // the same time on startup. Reuse one in-flight request instead of fetching
  // the same three GeoJSON files repeatedly.
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const [farmsFc, pointsFc, polygonsFc, sourceFarmsFc, sourceVegetationFc] = await Promise.all([
      fetchGeoJson(LOCAL_GEOJSON_PATHS.FARM_BOUNDARIES),
      fetchGeoJson(LOCAL_GEOJSON_PATHS.TREE_POINTS),
      fetchGeoJson(LOCAL_GEOJSON_PATHS.TREE_POLYGONS),
      fetchGeoJson(`${LOCAL_GEOJSON_PATHS.SOURCE_ROOT}/Farm_Area.geojson`),
      fetchGeoJson(`${LOCAL_GEOJSON_PATHS.SOURCE_ROOT}/Vegetation.geojson`),
    ]);
    const sourceFarmAttributes = new Map(sourceFarmsFc.features.map((f) => [cleanFarmId(f.properties.Farm_ID), f.properties] as const));
    const sourceVegetationAttributes = new Map(sourceVegetationFc.features.map((f) => [cleanText(f.properties.Veg_ID ?? f.properties.Vegetation_ID ?? f.properties.Tree_ID), f.properties] as const));

    const farms: FarmBoundary[] = farmsFc.features.map((f) => {
      const rings = f.geometry.coordinates as number[][][];
      return {
        farmId: cleanFarmId(f.properties.Farm_ID),
        governorate: cleanText(f.properties.Governorate),
        wilayat: cleanText(f.properties.Wilayat),
        farmAreaHa: f.properties.Farm_Area ?? 0,
        rings,
        centroid: centroidOfRings(rings),
        rawAttributes: sourceFarmAttributes.get(cleanFarmId(f.properties.Farm_ID)) ?? f.properties,
      };
    });

    const treePoints: TreePoint[] = pointsFc.features.map((f) => {
      const [longitude, latitude] = f.geometry.coordinates as [number, number];
      return {
        treeId: f.properties.Tree_ID,
        farmId: cleanFarmId(f.properties.Farm_ID),
        treeType: cleanText(f.properties.Tree_Type) || "Unknown",
        treeTypeAr: cleanText(f.properties.Vegetation_Type_AR) || undefined,
        vegetationHeight: f.properties.Vegetation_Height ?? null,
        vegetationHealth: f.properties.Vegetation_Health ?? null,
        canopyDiameter: f.properties.Canopy_Diameter ?? null,
        longitude,
        latitude,
        governorate: cleanText(f.properties.Governorate),
        wilayat: cleanText(f.properties.Wilayat),
      };
    });

    const treePolygons: TreePolygon[] = polygonsFc.features.map((f) => {
      const rings = f.geometry.coordinates as number[][][];
      return {
        areaId: cleanText(f.properties.Area_ID),
        farmId: cleanFarmId(f.properties.Farm_ID),
        treeType: cleanText(f.properties.Tree_Type) || "Unknown",
        treeCount: f.properties.Tree_Count ?? 0,
        grassPointCount: f.properties.Grass_Point_Count ?? undefined,
        areaHa: f.properties.Area_Ha ?? 0,
        governorate: cleanText(f.properties.Governorate),
        wilayat: cleanText(f.properties.Wilayat),
        rings,
        centroid: centroidOfRings(rings),
      };
    });

    cache = { farms, treePoints, treePolygons };
    return cache;
  })();

  try {
    return await loadPromise;
  } catch (error) {
    // Allow a clean retry if a network/file request fails once.
    loadPromise = null;
    throw error;
  }
}
