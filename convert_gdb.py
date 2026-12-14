"""
Converts the Final Agricultural Census file geodatabase (.gdb) into the
GeoJSON files the platform reads from public/data.

Usage (from the project folder):
    pip install geopandas pyogrio shapely
    python convert_gdb.py Final_Agricultural_Census_B1.gdb public/data

Writes:
    public/data/census/<Layer>.geojson   one file per layer (WGS84, 2D)
    public/data/farms.geojson            farm boundaries  (Farm_Area layer)
    public/data/tree_points.geojson      trees            (Vegetation layer)
    public/data/tree_polygons.geojson    empty (no tree-area polygons in this gdb)

Notes
  * The geodatabase calls the wilayat field "Wlyt_Name"; the platform expects
    "Wil_Name", so it is renamed here.
  * Z values are dropped and everything is reprojected to WGS84 (EPSG:4326).
  * Farm_ID on each tree is found by checking which farm polygon contains it
    (blank if the tree is outside every farm).
"""
import json
import math
import os
import sys

import geopandas as gpd
import pandas as pd
import shapely
from shapely.geometry import mapping

LAYERS = [
    "Agricultural_Field", "Animal_Pens", "Buildings_and_Facilities", "Farm_Area",
    "Farm_Land_Cover", "Greenhouses", "Shade_Houses", "Solar_Panels", "Streets",
    "Vegetation", "Wells", "Desalination_Units", "Desalination_Plants",
]
RENAME = {"Wlyt_Name": "Wil_Name"}


def clean(v):
    if v is None or v is pd.NaT:
        return None
    if isinstance(v, float) and math.isnan(v):
        return None
    if isinstance(v, float) and v.is_integer():
        return int(v)  # counts such as Tree_Count come out of pandas as 22.0
    if isinstance(v, pd.Timestamp):
        return int(v.timestamp() * 1000)  # epoch milliseconds, like ArcGIS exports
    if hasattr(v, "item"):
        v = v.item()
    return v


def geom_to_json(g):
    g = shapely.force_2d(g)
    g = shapely.set_precision(g, 1e-9)
    if hasattr(g, "geoms") and len(g.geoms) == 1:  # single-part Multi* -> plain geometry
        g = g.geoms[0]
    return mapping(g)


def layer_features(gdf):
    cols = [c for c in gdf.columns if c != "geometry"]
    feats = []
    for fid, row in gdf.iterrows():
        props = {"OBJECTID": int(fid)}
        for c in cols:
            props[RENAME.get(c, c)] = clean(row[c])
        feats.append({"type": "Feature", "geometry": geom_to_json(row.geometry), "properties": props})
    return feats


def write_fc(path, feats):
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": feats}, f, ensure_ascii=False, separators=(",", ":"))


def text(v):
    v = clean(v)
    return "" if v is None else str(v).strip()


def main(gdb, out):
    os.makedirs(os.path.join(out, "census"), exist_ok=True)
    available = set(gpd.list_layers(gdb)["name"])
    frames = {}
    for name in LAYERS:
        if name in available:
            gdf = gpd.read_file(gdb, layer=name, fid_as_index=True).to_crs(4326)
            frames[name] = gdf
            feats = layer_features(gdf)
        else:
            feats = []  # layer not in this geodatabase -> keep an empty file so the app does not 404
        write_fc(os.path.join(out, "census", f"{name}.geojson"), feats)
        print(f"census/{name}.geojson: {len(feats)} features")

    # ---- farms.geojson
    farms = frames["Farm_Area"]
    farm_feats, farm_shapes = [], []
    for _, r in farms.iterrows():
        area_m2 = float(r["Shape_Area"])
        farm_id = text(r["Farm_ID"])
        farm_feats.append({
            "type": "Feature", "geometry": geom_to_json(r.geometry),
            "properties": {
                "Farm_ID": farm_id, "Governorate": text(r["Gov_Name"]), "Wilayat": text(r["Wlyt_Name"]),
                "Farm_Area": area_m2 / 10000.0, "Shape_Area": area_m2,
                "Latitude": clean(r["Latitude"]), "Longitude": clean(r["Longitude"]),
            },
        })
        farm_shapes.append((farm_id, shapely.force_2d(r.geometry)))
    write_fc(os.path.join(out, "farms.geojson"), farm_feats)
    print(f"farms.geojson: {len(farm_feats)}")

    # ---- tree_points.geojson
    veg = frames["Vegetation"]
    tree_feats, outside = [], 0
    for _, r in veg.iterrows():
        pt = shapely.force_2d(r.geometry)
        farm_id = next((fid for fid, poly in farm_shapes if poly.covers(pt)), "")
        if not farm_id:
            outside += 1
        veg_id = text(r["Veg_ID"])
        vtype = text(r["VegType_EN"]) or "Unknown"
        tree_feats.append({
            "type": "Feature", "geometry": mapping(shapely.set_precision(pt, 1e-9)),
            "properties": {
                "Tree_ID": veg_id, "Vegetation_ID": veg_id, "Farm_ID": farm_id,
                "Tree_Type": vtype, "Vegetation_Type_EN": vtype, "Vegetation_Type_AR": text(r["VegType_AR"]),
                "Vegetation_Height": clean(r["Veg_Height"]), "Vegetation_Health": text(r["Veg_Health"]) or None,
                "Canopy_Diameter": clean(r["Canopy_Dia"]),
                "Latitude": clean(r["Latitude"]), "Longitude": clean(r["Longitude"]),
                "Governorate": text(r["Gov_Name"]), "Wilayat": text(r["Wlyt_Name"]),
            },
        })
    write_fc(os.path.join(out, "tree_points.geojson"), tree_feats)
    print(f"tree_points.geojson: {len(tree_feats)} ({outside} outside every farm)")

    write_fc(os.path.join(out, "tree_polygons.geojson"), [])
    print("tree_polygons.geojson: 0")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
