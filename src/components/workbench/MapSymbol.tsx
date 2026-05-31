import { renderCategoryIconSvg } from "../../map/featureStyles";
import type { FeatureCategory } from "../../types";

export function MapSymbol({
  category,
  size = 22,
  selected = false,
  variant = "dark-ui",
}: {
  category: FeatureCategory;
  size?: number;
  selected?: boolean;
  variant?: "map" | "dark-ui";
}) {
  return (
    <span
      className="inline-flex shrink-0"
      aria-hidden="true"
      dangerouslySetInnerHTML={{
        __html: renderCategoryIconSvg(category, size, selected, variant),
      }}
    />
  );
}
