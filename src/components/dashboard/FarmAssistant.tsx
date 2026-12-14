import { useEffect, useMemo, useState } from "react";
import { Bot, Send, X } from "lucide-react";
import { formatSquareMeters } from "@/utils/areaUnits";
import type { CensusStatistics } from "@/types";

interface FarmAssistantProps {
  stats: CensusStatistics;
  contextLabel?: string;
}

type AnyProps = Record<string, any>;
type Feature = { properties?: AnyProps; geometry?: any };
type FeatureCollection = { features?: Feature[] };
type TypeRow = { treeType: string; count: number };

type LayerSpec = {
  key: string;
  label: string;
  file: string;
  aliases: string[];
};

const LAYERS: LayerSpec[] = [
  { key: "farms", label: "Farm Boundaries", file: "Farm_Area.geojson", aliases: ["farm boundary", "farm boundaries", "farm area", "farms"] },
  { key: "vegetation", label: "Vegetation", file: "Vegetation.geojson", aliases: ["vegetation", "trees", "tree", "plants", "plant"] },
  { key: "agricultural_fields", label: "Agricultural Fields", file: "Agricultural_Field.geojson", aliases: ["agricultural field", "agricultural fields", "agri field", "agri fields", "field", "fields"] },
  { key: "animal_pens", label: "Animal Pens", file: "Animal_Pens.geojson", aliases: ["animal pen", "animal pens", "pens", "pen"] },
  { key: "buildings", label: "Buildings & Facilities", file: "Buildings_and_Facilities.geojson", aliases: ["building", "buildings", "facilities", "facility", "buildings and facilities"] },
  { key: "land_cover", label: "Farm Land Cover", file: "Farm_Land_Cover.geojson", aliases: ["land cover", "farm land cover"] },
  { key: "greenhouses", label: "Greenhouses", file: "Greenhouses.geojson", aliases: ["greenhouse", "greenhouses"] },
  { key: "shade_houses", label: "Shade Houses", file: "Shade_Houses.geojson", aliases: ["shade house", "shade houses"] },
  { key: "solar_panels", label: "Solar Panels", file: "Solar_Panels.geojson", aliases: ["solar panel", "solar panels", "solar"] },
  { key: "streets", label: "Streets", file: "Streets.geojson", aliases: ["street", "streets", "road", "roads"] },
  { key: "wells", label: "Wells", file: "Wells.geojson", aliases: ["well", "wells"] },
  { key: "desalination", label: "Desalination Units", file: "Desalination_Units.geojson", aliases: ["desalination", "desalination unit", "desalination units", "desalination plant", "desalination plants"] },
];

const HIDDEN_FIELDS = new Set([
  "objectid", "object_id", "object id", "fid",
  "shape_length", "shape_leng", "shape length", "shape_length_1",
  "shape__length", "shape_leng_1"
]);

function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/[؟?.,!;:()[\]{}]/g, " ")
    .replace(/\bveg\b/g, "vegetation")
    .replace(/\bvege\b/g, "vegetation")
    .replace(/\btrees\b/g, "tree")
    .replace(/\bfarms\b/g, "farm")
    .replace(/\bwilyat\b/g, "wilayat")
    .replace(/\bwilayt\b/g, "wilayat")
    .replace(/\bgovernerate\b/g, "governorate")
    .replace(/\bgovernate\b/g, "governorate")
    .replace(/\bargiculture\b/g, "agriculture")
    .replace(/\bagriculter\b/g, "agriculture")
    .replace(/\bgrenhouse\b/g, "greenhouse")
    .replace(/\bgreen house\b/g, "greenhouse")
    .replace(/\bshadehouse\b/g, "shade house")
    .replace(/\bhow much\b/g, "how many")
    .replace(/\s+/g, " ")
    .trim();
}

function clean(value: unknown) {
  return String(value ?? "").trim();
}

function firstProp(p: AnyProps, names: string[]) {
  for (const n of names) {
    if (p[n] !== undefined && p[n] !== null && String(p[n]).trim() !== "") return p[n];
  }
  return null;
}

function farmIdOf(p: AnyProps) {
  return clean(firstProp(p, ["Farm_ID", "Farm_ID_", "FarmID", "Farm_Id", "farm_id"]));
}

function vegTypeOf(p: AnyProps) {
  return clean(firstProp(p, ["VegType_EN", "Vegetation_Type_EN", "Tree_Type", "Vegetation_Type", "Veg_Type", "Plant_Type"])) || "Unknown";
}

function healthOf(p: AnyProps) {
  return clean(firstProp(p, ["Veg_Health"])) || "No Data";
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function levenshtein(a: string, b: string) {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => [i]);
  for (let j = 0; j <= a.length; j++) dp[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      dp[i][j] = b[i - 1] === a[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j - 1], dp[i][j - 1], dp[i - 1][j]);
    }
  }
  return dp[b.length][a.length];
}

function fuzzyFindType(q: string, rows: TypeRow[]) {
  const nq = normalize(q);
  for (const row of rows) {
    const name = normalize(row.treeType);
    if (name && nq.includes(name)) return row;
  }
  const words = nq.split(" ").filter(Boolean);
  let best: { row: TypeRow; score: number } | null = null;
  for (const row of rows) {
    const name = normalize(row.treeType);
    if (!name) continue;
    for (const word of words) {
      if (word.length < 3) continue;
      const d = levenshtein(word, name);
      const allowed = name.length <= 5 ? 1 : 2;
      if (d <= allowed && (!best || d < best.score)) best = { row, score: d };
    }
  }
  return best?.row ?? null;
}

function containsAny(q: string, terms: string[]) {
  return terms.some((t) => q.includes(t));
}

function topList(rows: TypeRow[], n = 5) {
  return rows.slice(0, n).map((r, i) => `${i + 1}. ${r.treeType} (${r.count.toLocaleString()})`).join(" · ");
}

function detectFarmId(q: string) {
  const m = q.toUpperCase().match(/\bB\s*0?(\d{1,2})\b/);
  return m ? `B${Number(m[1]) < 10 ? "0" : ""}${Number(m[1])}` : null;
}

function detectLayer(q: string) {
  const nq = normalize(q);
  let best: LayerSpec | null = null;
  let bestLen = 0;
  for (const layer of LAYERS) {
    for (const a of layer.aliases) {
      const na = normalize(a);
      if (nq.includes(na) && na.length > bestLen) {
        best = layer;
        bestLen = na.length;
      }
    }
  }
  return best;
}

function visibleFields(features: Feature[]) {
  const fields = new Set<string>();
  for (const f of features.slice(0, 50)) {
    for (const k of Object.keys(f.properties ?? {})) {
      const nk = normalize(k.replace(/_/g, " "));
      if (!HIDDEN_FIELDS.has(nk)) fields.add(k);
    }
  }
  return [...fields];
}

async function fetchFc(file: string): Promise<FeatureCollection> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}data/census/${file}`);
    if (!res.ok) return { features: [] };
    return await res.json();
  } catch {
    return { features: [] };
  }
}

export function FarmAssistant({ stats, contextLabel = "whole platform" }: FarmAssistantProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [answer, setAnswer] = useState("Ask me anything about the census platform.");
  const [layerData, setLayerData] = useState<Record<string, Feature[]>>({});
  const [dataReady, setDataReady] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all(LAYERS.map(async (layer) => [layer.key, (await fetchFc(layer.file)).features ?? []] as const))
      .then((entries) => {
        if (!alive) return;
        setLayerData(Object.fromEntries(entries));
        setDataReady(true);
      });
    return () => { alive = false; };
  }, []);

  const typeRows = useMemo(
    () => [...stats.treesByType].filter((r) => r.treeType?.trim()).sort((a, b) => b.count - a.count),
    [stats.treesByType]
  );

  const wilayatRows = useMemo(() => stats.treesByWilayat.filter((r) => r.wilayat?.trim()), [stats.treesByWilayat]);
  const governorateRows = useMemo(() => stats.treesByGovernorate.filter((r) => r.governorate?.trim()), [stats.treesByGovernorate]);

  const vegetation = layerData.vegetation ?? [];
  const farmFeatures = layerData.farms ?? [];

  function farmStats(farmId: string) {
    const points = vegetation.filter((f) => farmIdOf(f.properties ?? {}) === farmId);
    const typeCounts = new Map<string, number>();
    for (const f of points) {
      const t = vegTypeOf(f.properties ?? {});
      typeCounts.set(t, (typeCounts.get(t) ?? 0) + 1);
    }
    const types = [...typeCounts.entries()].map(([treeType, count]) => ({ treeType, count })).sort((a, b) => b.count - a.count);
    const farm = farmFeatures.find((f) => farmIdOf(f.properties ?? {}) === farmId);
    const p = farm?.properties ?? {};
    return {
      count: points.length,
      types,
      areaM2: num(firstProp(p, ["Shape_Area", "Farm_Area", "Area_m2", "Area"])),
      governorate: clean(firstProp(p, ["Gov_Name", "Governorate", "Governorat"])),
      wilayat: clean(firstProp(p, ["Wil_Name", "Wilayat"])),
    };
  }

  function countLayerInFarm(layer: LayerSpec, farmId: string) {
    return (layerData[layer.key] ?? []).filter((f) => farmIdOf(f.properties ?? {}) === farmId).length;
  }

  function ask() {
    const raw = input.trim();
    const q = normalize(raw);
    if (!q) return;

    const farmId = detectFarmId(q);
    const layer = detectLayer(q);
    const mentionedType = fuzzyFindType(q, typeRows);
    const asksCount = containsAny(q, ["how many", "count", "number", "total", "كم", "عدد"]);
    const asksPercent = containsAny(q, ["percent", "percentage", "share", "%", "نسبة"]);
    const asksMost = containsAny(q, ["most", "highest", "largest", "dominant", "top", "main", "اكثر", "أكثر"]);
    const asksLeast = containsAny(q, ["least", "lowest", "smallest", "fewest", "اقل", "أقل"]);
    const asksFields = containsAny(q, ["field names", "fields in", "attributes", "columns", "schema"]);
    const asksHealth = containsAny(q, ["health", "good", "fair", "poor", "no data", "صحة"]);
    const asksHeight = containsAny(q, ["height", "tall", "ارتفاع"]);
    const asksCanopy = containsAny(q, ["canopy", "diameter", "تاج"]);

    if (!dataReady && (layer || farmId || asksHealth || asksHeight || asksCanopy)) {
      setAnswer("The detailed layer data is still loading. Ask again in a moment.");
      return;
    }

    // Farm + specific layer.
    if (farmId && layer && layer.key !== "farms" && layer.key !== "vegetation") {
      const n = countLayerInFarm(layer, farmId);
      setAnswer(`${farmId} has ${n.toLocaleString()} ${layer.label.toLowerCase()} feature${n === 1 ? "" : "s"}.`);
    }

    // Farm summary / farm vegetation.
    else if (farmId) {
      const fs = farmStats(farmId);
      if (containsAny(q, ["type", "species", "vegetation type", "what grows", "crop"])) {
        setAnswer(fs.types.length
          ? `${farmId} has ${fs.types.length} vegetation types: ${topList(fs.types, fs.types.length)}`
          : `${farmId} has no vegetation types linked in the source table.`);
      } else if (containsAny(q, ["area", "size", "مساحة"]) && fs.areaM2 !== null) {
        setAnswer(`${farmId} area is ${fs.areaM2.toLocaleString(undefined, { maximumFractionDigits: 0 })} m².`);
      } else {
        const details = [
          `${fs.count.toLocaleString()} vegetation records`,
          fs.types[0] ? `dominant type: ${fs.types[0].treeType}` : null,
          fs.wilayat ? `Wilayat: ${fs.wilayat}` : null,
          fs.governorate ? `Governorate: ${fs.governorate}` : null,
        ].filter(Boolean).join(" · ");
        setAnswer(`${farmId}: ${details || "no linked details found"}.`);
      }
    }

    // Layer field/schema questions.
    else if (layer && asksFields) {
      const fields = visibleFields(layerData[layer.key] ?? []);
      setAnswer(`${layer.label} fields: ${fields.length ? fields.join(", ") : "no fields found"}.`);
    }

    // Layer counts.
    else if (layer && (asksCount || q === normalize(layer.label))) {
      const n = (layerData[layer.key] ?? []).length;
      setAnswer(`${layer.label}: ${n.toLocaleString()} feature${n === 1 ? "" : "s"} in the source JSON.`);
    }

    // List available layers.
    else if (containsAny(q, ["what layers", "list layers", "available layers", "layers available", "all layers"])) {
      const items = LAYERS.map((l) => `${l.label} (${(layerData[l.key] ?? []).length.toLocaleString()})`);
      setAnswer(`Available layers: ${items.join(" · ")}`);
    }

    // Vegetation health.
    else if (asksHealth) {
      const rows = mentionedType
        ? vegetation.filter((f) => normalize(vegTypeOf(f.properties ?? {})) === normalize(mentionedType.treeType))
        : vegetation;
      const counts = new Map<string, number>();
      for (const f of rows) {
        const h = healthOf(f.properties ?? {});
        counts.set(h, (counts.get(h) ?? 0) + 1);
      }
      const parts = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v.toLocaleString()}`);
      setAnswer(`${mentionedType ? mentionedType.treeType + " " : ""}health from Veg_Health — ${parts.join(" · ")}`);
    }

    // Height stats.
    else if (asksHeight) {
      const rows = mentionedType
        ? vegetation.filter((f) => normalize(vegTypeOf(f.properties ?? {})) === normalize(mentionedType.treeType))
        : vegetation;
      const vals = rows.map((f) => num(firstProp(f.properties ?? {}, ["Veg_Height", "Vegetation_Height"]))).filter((v): v is number => v !== null);
      if (!vals.length) setAnswer("No vegetation height values are available.");
      else {
        const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
        setAnswer(`${mentionedType ? mentionedType.treeType + " " : ""}height — average ${avg.toFixed(2)} m, minimum ${Math.min(...vals).toFixed(2)} m, maximum ${Math.max(...vals).toFixed(2)} m (${vals.length.toLocaleString()} records).`);
      }
    }

    // Canopy stats.
    else if (asksCanopy) {
      const rows = mentionedType
        ? vegetation.filter((f) => normalize(vegTypeOf(f.properties ?? {})) === normalize(mentionedType.treeType))
        : vegetation;
      const vals = rows.map((f) => num(firstProp(f.properties ?? {}, ["Canopy_Dia", "Canopy_Diameter", "Canopy_Diamete"]))).filter((v): v is number => v !== null);
      if (!vals.length) setAnswer("No canopy diameter values are available.");
      else {
        const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
        setAnswer(`${mentionedType ? mentionedType.treeType + " " : ""}canopy diameter — average ${avg.toFixed(2)} m, minimum ${Math.min(...vals).toFixed(2)} m, maximum ${Math.max(...vals).toFixed(2)} m.`);
      }
    }

    // Compare two vegetation types.
    else if (containsAny(q, [" vs ", " versus ", "compare"])) {
      const found = typeRows.filter((r) => q.includes(normalize(r.treeType))).slice(0, 2);
      if (found.length === 2) {
        const [a, b] = found;
        const diff = Math.abs(a.count - b.count);
        const winner = a.count >= b.count ? a : b;
        setAnswer(`${a.treeType}: ${a.count.toLocaleString()} · ${b.treeType}: ${b.count.toLocaleString()} · ${winner.treeType} is higher by ${diff.toLocaleString()}.`);
      } else {
        setAnswer("Tell me the two vegetation types you want to compare, for example: “Palm vs Mango”.");
      }
    }

    // Specific vegetation type.
    else if (mentionedType) {
      const share = stats.totalTrees ? (mentionedType.count / stats.totalTrees) * 100 : 0;
      setAnswer(asksPercent
        ? `${mentionedType.treeType} represents ${share.toFixed(1)}% of all vegetation (${mentionedType.count.toLocaleString()} of ${stats.totalTrees.toLocaleString()}).`
        : `${mentionedType.treeType}: ${mentionedType.count.toLocaleString()} vegetation records (${share.toFixed(1)}% of total).`);
    }

    // Most / least common.
    else if (asksMost && containsAny(q, ["type", "species", "vegetation", "tree"])) {
      const r = typeRows[0];
      setAnswer(r ? `${r.treeType} is the most common vegetation type with ${r.count.toLocaleString()} records.` : "No vegetation type data is available.");
    }
    else if (asksLeast && containsAny(q, ["type", "species", "vegetation", "tree"])) {
      const r = typeRows[typeRows.length - 1];
      setAnswer(r ? `${r.treeType} is the least common listed vegetation type with ${r.count.toLocaleString()} records.` : "No vegetation type data is available.");
    }

    // Top N vegetation types.
    else if (containsAny(q, ["top", "list vegetation", "list types", "species", "vegetation types"])) {
      const m = q.match(/\btop\s+(\d+)\b/);
      const n = Math.max(1, Math.min(20, m ? Number(m[1]) : 10));
      setAnswer(`Top vegetation types: ${topList(typeRows, n)}`);
    }

    // Farms / totals.
    else if ((asksCount || q === "farm") && q.includes("farm")) {
      setAnswer(`There are ${stats.totalFarms.toLocaleString()} surveyed farms.`);
    }
    else if ((asksCount || q === "vegetation" || q === "tree") && containsAny(q, ["vegetation", "tree", "plant"])) {
      setAnswer(`There are ${stats.totalTrees.toLocaleString()} individual vegetation records.`);
    }
    else if (containsAny(q, ["average", "avg", "mean"]) && q.includes("farm")) {
      const avg = stats.totalFarms ? Math.round(stats.totalTrees / stats.totalFarms) : 0;
      setAnswer(`Average vegetation per surveyed farm: ${avg.toLocaleString()}.`);
    }
    else if (containsAny(q, ["area", "coverage", "square meter", "m2", "m²", "hectare"])) {
      setAnswer(`Total surveyed farm area: ${formatSquareMeters(stats.totalSurveyedAreaHa)}.`);
    }

    // Wilayat / governorate.
    else if (q.includes("wilayat")) {
      const names = wilayatRows.map((r) => r.wilayat).filter(Boolean);
      setAnswer(`The platform covers ${stats.wilayatsCovered.toLocaleString()} wilayat${stats.wilayatsCovered === 1 ? "" : "s"}${names.length ? `: ${names.join(", ")}` : ""}.`);
    }
    else if (q.includes("governorate")) {
      const names = governorateRows.map((r) => r.governorate).filter(Boolean);
      setAnswer(`The platform covers ${stats.governoratesCovered.toLocaleString()} governorate${stats.governoratesCovered === 1 ? "" : "s"}${names.length ? `: ${names.join(", ")}` : ""}.`);
    }

    // Data quality.
    else if (containsAny(q, ["missing farm", "unlinked", "without farm"])) {
      const n = vegetation.filter((f) => !farmIdOf(f.properties ?? {})).length;
      setAnswer(`${n.toLocaleString()} vegetation records have no Farm_ID.`);
    }
    else if (containsAny(q, ["unknown type", "unknown vegetation", "unclassified"])) {
      const n = vegetation.filter((f) => normalize(vegTypeOf(f.properties ?? {})) === "unknown").length;
      setAnswer(`${n.toLocaleString()} vegetation records are classified as Unknown.`);
    }

    // Summary.
    else if (containsAny(q, ["summary", "overview", "tell me about", "what do we have", "platform status"])) {
      setAnswer(`Platform summary: ${stats.totalFarms.toLocaleString()} farms, ${stats.totalTrees.toLocaleString()} vegetation records, ${stats.treeTypeCount.toLocaleString()} vegetation types, ${stats.wilayatsCovered.toLocaleString()} wilayat, ${formatSquareMeters(stats.totalSurveyedAreaHa)} surveyed area, plus ${LAYERS.length - 2} operational GIS layers.`);
    }

    // Help.
    else if (containsAny(q, ["help", "what can you", "examples"])) {
      setAnswer('You can ask about totals, any vegetation type, percentages, health, height, canopy, farms such as B12, counts of greenhouses/animal pens/fields/buildings, layer fields, top types, comparisons, wilayats, governorates, surveyed area, missing Farm_IDs, unknown types, and available layers.');
    }

    else {
      setAnswer('I could not understand that one yet. Try asking about a farm ID (for example B12), a vegetation type, Veg_Health, height/canopy, a GIS layer such as Animal Pens or Greenhouses, totals, percentages, comparisons, wilayat/governorate, or layer fields.');
    }

    setInput("");
  }

  return (
    <div className="farm-assistant-wrap">
      {open && (
        <div className="farm-assistant-panel">
          <div className="farm-assistant-header">
            <span><Bot size={16} /> Platform Assistant</span>
            <button onClick={() => setOpen(false)}><X size={15} /></button>
          </div>
          <div className="farm-assistant-body">
            <p>{answer}</p>
            <div className="farm-assistant-suggestions">
              Try: “B12 summary” · “How many animal pens in B12?” · “Palm health” · “Average mango height” · “Fields in Greenhouses” · “Top 5 types”
            </div>
          </div>
          <div className="farm-assistant-input">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && ask()}
              placeholder="Ask about any farm, layer or census statistic…"
            />
            <button onClick={ask}><Send size={14} /></button>
          </div>
        </div>
      )}

      <button className="farm-assistant-fab" onClick={() => setOpen((v) => !v)} aria-label="Open platform assistant" title="Open Platform Assistant">
        <Bot size={19} />
      </button>
    </div>
  );
}
