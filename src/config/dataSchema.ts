export const UPDATED_DATASET_SUMMARY = [
  { layer: "Farm Area", file: "Farm_Area.geojson", records: 23, geometry: "Polygon", fields: "Farm_ID, Gov_Name, Wil_Name, Shape_Area, Latitude, Longitude" },
  { layer: "Vegetation", file: "Vegetation.geojson", records: 14381, geometry: "Point", fields: "OBJECTID, Veg_ID, Gov_Name, Wil_Name, VegType_EN, VegType_AR, Veg_Height, Veg_Health, Canopy_Dia, Latitude, Longitude" },
  { layer: "Buildings & Facilities", file: "Buildings_and_Facilities.geojson", records: 207, geometry: "Polygon", fields: "Bldg_ID, Gov_Name, Wil_Name, Bldg_Type, Shape_Area, Latitude, Longitude" },
  { layer: "Animal Pens", file: "Animal_Pens.geojson", records: 87, geometry: "Polygon", fields: "Pen_ID, Gov_Name, Wil_Name, Shape_Area, Latitude, Longitude" },
  { layer: "Shade Houses", file: "Shade_Houses.geojson", records: 24, geometry: "Polygon", fields: "Shade_ID, Gov_Name, Wil_Name, Shape_Area, Latitude, Longitude" },
  { layer: "Greenhouses", file: "Greenhouses.geojson", records: 28, geometry: "Polygon", fields: "GrnHse_ID, Gov_Name, Wil_Name, Shape_Area, Latitude, Longitude" },
  { layer: "Solar Panels", file: "Solar_Panels.geojson", records: 10, geometry: "Polygon", fields: "Solar_ID, PanelCount, Gov_Name, Wil_Name, Shape_Area, Latitude, Longitude" },
  { layer: "Streets", file: "Streets.geojson", records: 105, geometry: "LineString", fields: "Street_ID, Gov_Name, Wil_Name, Shape_Length, Latitude, Longitude" },
  { layer: "Agricultural Fields", file: "Agricultural_Field.geojson", records: 342, geometry: "Polygon", fields: "Field_ID, Gov_Name, Wil_Name, Pl_Type_EN, Pl_Type_AR, Tree_Count, SurveyDate, Latitude, Longitude, Shape_Area" },
  { layer: "Farm Land Cover", file: "Farm_Land_Cover.geojson", records: 65, geometry: "Polygon", fields: "Farm_ID, LC_ID, Gov_Name, Wil_Name, LC_Type_EN, LC_Type_AR, Latitude, Longitude, Shape_Area" },
  { layer: "Desalination Plants", file: "Desalination_Plants.geojson", records: 0, geometry: "Empty", fields: "\u2014" },
  { layer: "Wells", file: "Wells.geojson", records: 0, geometry: "Empty", fields: "\u2014" },
] as const;
