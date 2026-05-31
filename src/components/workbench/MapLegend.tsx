import { getCategoryLabel } from "../../map/featureStyles";
import expressPointIcon from "../../assets/legend/express-point.png";
import residentialCommunityIcon from "../../assets/legend/residential-community.png";
import { LEGEND_CATEGORIES } from "../../workbench/constants";
import { useWorkbenchStore } from "../../workbench/store";
import { MapSymbol } from "./MapSymbol";

const STATIC_LEGEND_ITEMS = [
  { label: "快递点", icon: expressPointIcon },
  { label: "住宅小区", icon: residentialCommunityIcon },
] as const;

export function MapLegend() {
  const filters = useWorkbenchStore((state) => state.filters);
  const workbenchMode = useWorkbenchStore((state) => state.workbenchMode);
  if (workbenchMode === "thematic") return null;
  return (
    <aside className="map-legend" data-capture-include="true">
      <div className="mb-1 text-[11px] font-semibold tracking-[0.2em] text-cyan-100/70">图例</div>
      {LEGEND_CATEGORIES.map((category) => (
        <div
          key={category}
          className={`legend-item ${filters[category] === false ? "legend-item--muted" : ""}`}
        >
          <span className="legend-item__icon">
            <MapSymbol category={category} size={32} />
          </span>
          <span className="legend-item__label">{getCategoryLabel(category)}</span>
        </div>
      ))}
      {STATIC_LEGEND_ITEMS.map((item) => (
        <div key={item.label} className="legend-item">
          <span className="legend-item__icon">
            <img className="legend-item__image" src={item.icon} alt="" aria-hidden="true" />
          </span>
          <span className="legend-item__label">{item.label}</span>
        </div>
      ))}
    </aside>
  );
}
