import { useEffect, useRef, useState } from "react";
import { createAgriMapView, type AgriMapHandle } from "@/map/mapViewFactory";
import type { AreaSelection, CensusFilters, FarmBoundary, TreePoint, TreePolygon, SelectedMapFeature } from "@/types";
import type { LayerVisibility } from "@/config/operationalLayers";
import "./mapView.css";

interface MapViewProps {
  farms: FarmBoundary[];
  treePoints: TreePoint[];
  treePolygons: TreePolygon[];
  /** Called when the user clicks a single farm boundary. */
  onFarmClick?: (farmId: string) => void;
  /** Called after a box/polygon draw selection resolves to exact intersecting features. */
  onAreaSelect?: (selection: AreaSelection) => void;
  /** Called when an individual tree or tree-area feature is clicked. */
  onTreeFeatureClick?: (feature: SelectedMapFeature) => void;
  /** Called when the editing tool adds a new individual tree. */
  onAddTree?: (tree: TreePoint) => void;
  /** Called when the editing tool adds a new tree-area polygon. */
  onAddTreeArea?: (area: TreePolygon) => void;
  layerVisibility: LayerVisibility;
  /** Imperative handle so parent pages (e.g. Farms table) can trigger zoomToFarm. */
  mapHandleRef?: React.MutableRefObject<AgriMapHandle | null>;
  /** Farm to zoom to — handled internally, safe to set before the map has finished loading. */
  focusFarmId?: string | null;
  /** Governorate/Wilayat/Farm/Tree Type filters — applied to what's drawn on the map. */
  filters?: CensusFilters;
  /** Previously added features (restored once when the map is created). */
  addedTrees?: TreePoint[];
  addedAreas?: TreePolygon[];
}

type OverlapChoice = { key:string; label:string; detail:string; graphic:any; feature:SelectedMapFeature; };
type OverlapMenuState = { x:number; y:number; choices:OverlapChoice[] } | null;

function operationalFeatureFromGraphic(graphic:any): SelectedMapFeature {
  const a=graphic?.attributes ?? {};
  const title=graphic?.layer?.title ?? "Map Feature";
  const idKey=Object.keys(a).find((key)=>(/(^|_)id$/i.test(key) && !/^objectid$/i.test(key))) ?? Object.keys(a).find((key)=>!/^objectid$/i.test(key));
  return { kind:"operational", id:idKey?String(a[idKey]??title):title, farmId:String(a.Farm_ID??a.Farm_ID_??""), treeType:title, governorate:String(a.Gov_Name??a.Governorate??a.Governorat??""), wilayat:String(a.Wil_Name??a.Wilayat??""), layerLabel:title, attributes:a };
}
function operationalChoiceDetail(graphic:any){ const a=graphic?.attributes??{}; const k=Object.keys(a).find((x)=>(/(^|_)id$/i.test(x)&&!/^objectid$/i.test(x))); if(k&&a[k]!=null&&a[k]!=="") return `${k.replace(/_/g," ")}: ${a[k]}`; if(a.Farm_ID??a.Farm_ID_) return `Farm: ${a.Farm_ID??a.Farm_ID_}`; return "Click to view this feature"; }

export function MapView({
  farms,
  treePoints,
  treePolygons,
  onFarmClick,
  onAreaSelect,
  onTreeFeatureClick,
  onAddTree,
  onAddTreeArea,
  layerVisibility,
  mapHandleRef,
  focusFarmId,
  filters,
  addedTrees,
  addedAreas,
}: MapViewProps) {
  // Read through a ref so adding a feature never re-creates the whole map.
  const addedRef = useRef({ trees: addedTrees ?? [], areas: addedAreas ?? [] });
  addedRef.current = { trees: addedTrees ?? [], areas: addedAreas ?? [] };
  const containerRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<AgriMapHandle | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [overlapMenu, setOverlapMenu] = useState<OverlapMenuState>(null);

  useEffect(() => {
    let cancelled = false;
    if (!containerRef.current) return;
    setStatus("loading");

    createAgriMapView(containerRef.current, { farms, treePoints, treePolygons }, { onAreaSelect, onAddTree, onAddTreeArea })
      .then((handle) => {
        if (cancelled) {
          handle.destroy();
          return;
        }
        handleRef.current = handle;
        handle.restoreAdded(addedRef.current.trees, addedRef.current.areas);
        if (mapHandleRef) mapHandleRef.current = handle;

        handle.view.on("click", async (event) => {
          setOverlapMenu(null);
          const genericLayers = Object.values(handle.operationalLayers).filter((layer) =>
            layer && layer !== handle.treePointLayer && layer !== handle.treePolygonLayer && layer !== handle.farmLayer && layer !== handle.imageryLayer
          );
          const response = await handle.view.hitTest(event, { include: [handle.treePointLayer, handle.treePolygonLayer, handle.farmLayer, ...genericLayers] as any });

          const treePointHit = response.results.find((r:any)=>r.graphic?.layer===handle.treePointLayer) as any;
          if(treePointHit?.graphic){
            handle.highlightFeature(treePointHit.graphic);
            const a=treePointHit.graphic.attributes??{}; const g=treePointHit.graphic.geometry as any;
            onTreeFeatureClick?.({kind:"point",id:a.Tree_ID??a.Veg_ID??a.Vegetation_ID??a.OBJECTID?.toString?.()??"Tree",farmId:a.Farm_ID??"",treeType:a.Tree_Type??a.VegType_EN??a.Vegetation_Type_EN??"Unknown",governorate:a.Gov_Name??a.Governorate??a.Governorat??"",wilayat:a.Wil_Name??a.Wilayat??"",longitude:a.Longitude??g?.longitude,latitude:a.Latitude??g?.latitude,treeTypeAr:a.VegType_AR??a.Vegetation_Type_AR??undefined,vegetationHeight:a.Veg_Height??a.Vegetation_Height??null,vegetationHealth:a.Veg_Health??null,canopyDiameter:a.Canopy_Dia??a.Canopy_Diameter??null,attributes:a});
            return;
          }

          const treePolygonHit = response.results.find((r:any)=>r.graphic?.layer===handle.treePolygonLayer) as any;
          if(treePolygonHit?.graphic){
            handle.highlightFeature(treePolygonHit.graphic); const a=treePolygonHit.graphic.attributes??{};
            onTreeFeatureClick?.({kind:"polygon",id:a.Area_ID??a.OBJECTID?.toString?.()??"Tree Area",farmId:a.Farm_ID??"",treeType:a.Tree_Type??"Unknown",governorate:a.Gov_Name??a.Governorate??a.Governorat??"",wilayat:a.Wil_Name??a.Wilayat??"",count:a.Tree_Count??undefined,grassPointCount:a.Grass_Point_Count??undefined,areaHa:a.Area_Ha??undefined,attributes:a});
            return;
          }

          const candidates=new Map<string,OverlapChoice>();
          const addCandidate=(graphic:any,layer:any,index=0)=>{
            if(!graphic)return; if(!graphic.layer)graphic.layer=layer; const a=graphic.attributes??{}; const oidField=layer?.objectIdField; const oid=oidField?a[oidField]:(a.OBJECTID??a.FID??index); const key=`${layer?.id??layer?.title??"layer"}:${oid??index}`; if(candidates.has(key))return; const feature=operationalFeatureFromGraphic(graphic); candidates.set(key,{key,label:feature.layerLabel??"Map Feature",detail:operationalChoiceDetail(graphic),graphic,feature});
          };
          response.results.forEach((r:any,i:number)=>{const layer=r.graphic?.layer;if(r.graphic&&genericLayers.includes(layer))addCandidate(r.graphic,layer,i);});
          if(event.mapPoint){
            for(const layer of genericLayers as any[]){
              if(!layer?.visible||typeof layer?.createQuery!=="function")continue;
              try{ await layer.when?.(); const q=layer.createQuery(); q.geometry=event.mapPoint; q.spatialRelationship="intersects"; q.returnGeometry=true; q.outFields=["*"]; q.num=10; const result=await layer.queryFeatures(q); (result?.features??[]).forEach((g:any,i:number)=>addCandidate(g,layer,i)); }
              catch(error){ console.warn(`Operational layer click query failed for ${layer?.title??"layer"}`,error); }
            }
          }
          const choices=[...candidates.values()];
          if(choices.length>1){ const width=containerRef.current?.clientWidth??1000; const height=containerRef.current?.clientHeight??700; setOverlapMenu({x:Math.max(10,Math.min(event.x+12,width-270)),y:Math.max(10,Math.min(event.y+12,height-Math.min(choices.length*58+52,360))),choices}); return; }
          if(choices.length===1){ const c=choices[0]; handle.highlightFeature(c.graphic); onTreeFeatureClick?.(c.feature); return; }

          const farmHit=response.results.find((r:any)=>r.graphic?.layer===handle.farmLayer) as any;
          if(farmHit?.graphic?.attributes?.Farm_ID){handle.highlightFeature(farmHit.graphic);onFarmClick?.(farmHit.graphic.attributes.Farm_ID);}else{handle.clearFeatureHighlight();}
        });

        // Ready — the effects below (watching `status`) pick up any
        // focusFarmId/filters that were already set, so nothing needs to
        // happen here beyond flipping the status flag.
        setStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        console.error(err);
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to initialize the map."
        );
        setStatus("error");
      });

    return () => {
      cancelled = true;
      handleRef.current?.destroy();
      handleRef.current = null;
    };
    // Intentionally only re-init on mount / dataset identity change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [farms, treePoints, treePolygons]);

  // Fires whenever the map finishes loading OR the requested farm changes —
  // covers both orderings (navigated here before vs after the map was ready)
  // without relying on a stale value captured inside the async .then() above.
  useEffect(() => {
    if (status === "ready" && focusFarmId && handleRef.current) {
      handleRef.current.zoomToFarm(focusFarmId);
    }
  }, [status, focusFarmId]);

  // Same pattern for filters — re-applies whenever the map becomes ready or
  // the dashboard's filter selections change.
  useEffect(() => {
    if (status === "ready" && filters && handleRef.current) {
      handleRef.current.applyFilters(filters);
    }
  }, [status, filters]);

  useEffect(() => {
    const handle = handleRef.current;
    if (!handle) return;
    (Object.entries(layerVisibility) as [keyof LayerVisibility, boolean][]).forEach(([key, visible]) => {
      handle.setLayerVisible(key, visible);
    });
  }, [layerVisibility]);

  return (
    <div className="agri-map-shell" style={{ position: "relative" }}>
      <div ref={containerRef} className="agri-map-container" />
      {overlapMenu && (
        <div style={{position:"absolute",left:overlapMenu.x,top:overlapMenu.y,width:255,maxHeight:330,overflowY:"auto",zIndex:90,background:"rgba(248,250,242,.97)",border:"1px solid rgba(81,96,69,.18)",borderRadius:16,boxShadow:"0 12px 34px rgba(38,48,34,.22)",padding:8,backdropFilter:"blur(14px)"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"5px 7px 8px"}}><strong style={{fontSize:12,color:"#384433"}}>Choose feature</strong><button onClick={()=>setOverlapMenu(null)} style={{border:0,background:"transparent",cursor:"pointer",color:"#7a8372",fontSize:16}}>×</button></div>
          {overlapMenu.choices.map((c)=><button key={c.key} onClick={()=>{handleRef.current?.highlightFeature(c.graphic);onTreeFeatureClick?.(c.feature);setOverlapMenu(null);}} style={{display:"block",width:"100%",textAlign:"left",border:"1px solid rgba(81,96,69,.10)",background:"rgba(255,255,255,.78)",borderRadius:11,padding:"9px 10px",marginBottom:6,cursor:"pointer",color:"#394335"}}><span style={{display:"block",fontSize:12.5,fontWeight:700}}>{c.label}</span><span style={{display:"block",marginTop:2,fontSize:10.5,color:"#7b8475"}}>{c.detail}</span></button>)}
        </div>
      )}
      {status === "loading" && (
        <div className="agri-map-overlay">
          <div className="agri-map-spinner" />
          <p>Loading map…</p>
        </div>
      )}
      {status === "error" && (
        <div className="agri-map-overlay agri-map-overlay--error">
          <p>Couldn't load the map.</p>
          <p className="agri-map-overlay-detail">{errorMessage}</p>
        </div>
      )}
    </div>
  );
}
