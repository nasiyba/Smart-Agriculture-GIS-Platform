import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from "recharts";
import { TREE_TYPE_COLORS, DEFAULT_TREE_TYPE_COLOR } from "@/config/gisConfig";
import type { FarmSummary } from "@/types";
import { formatSquareMeters } from "@/utils/areaUnits";

interface FarmInfoPanelProps {
  farm: FarmSummary | null;
  onClose: () => void;
}

export function FarmInfoPanel({ farm, onClose }: FarmInfoPanelProps) {
  if (!farm) {
    return (
      <div className="panel info-unified-panel panel-with-scroll-controls">
        <div className="panel-title">Farm / Area Information</div>
        <div className="panel-scroll-body">
          <p className="empty-state">Click a farm boundary or draw an area on the map to see its details here.</p>
        </div>
      </div>
    );
  }

  const metrics: [string, string][] = [
    ["Total Vegetation", farm.totalTrees.toLocaleString()],
    ["Vegetation Types", farm.treeTypeCount.toString()],
    ["Farm Area", formatSquareMeters(farm.farmAreaHa)],
    ["Dominant Vegetation", farm.dominantTreeType],
    ["Governorate", farm.governorate],
    ["Wilayat", farm.wilayat],
  ];

  const chartWidth = Math.min(320, Math.max(180, farm.treeTypeBreakdown.length * 58));

  return (
    <div className="panel info-unified-panel panel-with-scroll-controls">
      <div className="farm-panel-header">
        <span className="farm-panel-id">Farm / Area Information</span>
        <button className="farm-panel-close" onClick={onClose}>Clear</button>
      </div>

      <div className="panel-scroll-body">
        <div className="info-section-kicker">Selected Farm</div>
        <div className="info-section-title">Farm {farm.farmId}</div>

        <div className="farm-panel-metrics">
          {metrics.map(([label, value]) => (
            <div key={label}>
              <div className="farm-panel-metric-label">{label}</div>
              <div className="farm-panel-metric-value">{value}</div>
            </div>
          ))}
        </div>

        {farm.treeTypeBreakdown.length > 0 ? (
          <div className="farm-chart-block">
            <div className="farm-type-chart-scroll">
              <div className="farm-type-chart-inner" style={{ width: chartWidth, minWidth: chartWidth }}>
                <ResponsiveContainer width="100%" height={190}>
                  <BarChart
                    data={farm.treeTypeBreakdown}
                    margin={{ top: 8, right: 4, left: 4, bottom: 46 }}
                    barCategoryGap="12%"
                    barGap={3}
                  >
                    <XAxis
                      dataKey="treeType"
                      interval={0}
                      angle={-32}
                      textAnchor="end"
                      height={52}
                      tick={{ fontSize: 10, fill: "#697262" }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis hide />
                    <Tooltip cursor={false} formatter={(value: number) => value.toLocaleString()} />
                    <Bar dataKey="count" radius={[5, 5, 0, 0]} barSize={36} maxBarSize={36}>
                      {farm.treeTypeBreakdown.map((entry) => (
                        <Cell key={entry.treeType} fill={TREE_TYPE_COLORS[entry.treeType] ?? DEFAULT_TREE_TYPE_COLOR} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        ) : (
          <p className="empty-state" style={{ marginTop: 12 }}>No vegetation records are linked to this farm.</p>
        )}
      </div>
    </div>
  );
}
