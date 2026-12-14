export type HealthClass = "Good" | "Fair" | "Poor" | "No Data" | "—";

/** Uses only the Veg_Health value supplied by the latest vegetation dataset. */
export function classifyVegetationHealth(value: unknown): HealthClass {
  if (value === null || value === undefined) return "—";
  const health = String(value).trim();
  if (!health) return "—";
  const normalized = health.toLowerCase();
  if (normalized === "good") return "Good";
  if (normalized === "fair") return "Fair";
  if (normalized === "poor") return "Poor";
  if (normalized === "no data" || normalized === "nodata") return "No Data";
  return "—";
}

export function healthClassName(value: unknown): string {
  const health = classifyVegetationHealth(value);
  if (health === "—" || health === "No Data") return "health-badge health-badge--unknown";
  return `health-badge health-badge--${health.toLowerCase()}`;
}
