import type { CSSProperties } from "react";
import type { LegendItemConfig } from "../../types";
import {
  NUMBER_LABEL_TEXT_COLOR,
  NUMBER_LABEL_TEXT_HALO_COLOR,
  NUMBER_LABEL_TEXT_SIZE,
  resolveNumberLabelHaloColor,
  resolveNumberLabelTextColor,
  resolveNumberLabelTextSize,
} from "../../config/numberLabelStyle";
import { MapSymbol } from "./MapSymbol";

function buildTextHalo(color?: string | null): string | undefined {
  if (!color) return undefined;
  const halo = color ?? NUMBER_LABEL_TEXT_HALO_COLOR;
  return [
    `0 1px 0 ${halo}`,
    `0 -1px 0 ${halo}`,
    `1px 0 0 ${halo}`,
    `-1px 0 0 ${halo}`,
    `0 0 6px ${halo}`,
  ].join(", ");
}

function getAreaFillStyle(item: LegendItemConfig): CSSProperties {
  return {
    backgroundColor: item.fillColor ?? "#3b82f6",
    opacity: item.fillOpacity ?? 0.22,
  };
}

export function LegendItemPreview({
  item,
  compact = false,
}: {
  item: LegendItemConfig;
  compact?: boolean;
}) {
  if (item.type === "icon") {
    return <MapSymbol category={item.category ?? "target"} size={compact ? 22 : 28} />;
  }

  if (item.type === "number") {
    return (
      <span
        className="inline-flex min-w-[1.5rem] justify-center font-semibold tracking-[0.04em]"
        style={{
          color: resolveNumberLabelTextColor(item.textColor ?? NUMBER_LABEL_TEXT_COLOR),
          fontSize: `${Math.max(14, resolveNumberLabelTextSize(item.textSize ?? NUMBER_LABEL_TEXT_SIZE) * (compact ? 0.72 : 0.82))}px`,
          textShadow:
            item.textHaloEnabled === false
              ? undefined
              : buildTextHalo(resolveNumberLabelHaloColor(item.textHaloColor ?? NUMBER_LABEL_TEXT_HALO_COLOR)),
        }}
      >
        {item.sampleText ?? "1"}
      </span>
    );
  }

  if (item.type === "line") {
    const forceSolidLine = item.label.trim() === "示例路线";
    return (
      <span className="inline-flex h-6 w-14 items-center">
        <span
          className="block w-full rounded-full"
          style={{
            borderTopColor: item.strokeColor ?? "#3b82f6",
            borderTopWidth: `${item.lineWidth ?? 3}px`,
            borderTopStyle: !forceSolidLine && item.lineDash?.length ? "dashed" : "solid",
          }}
        />
      </span>
    );
  }

  return (
    <span
      className="relative inline-flex h-6 w-14 overflow-hidden rounded-[8px] border"
      style={{
        borderColor: item.strokeColor ?? "#3b82f6",
      }}
    >
      <span className="absolute inset-[2px] rounded-[5px]" style={getAreaFillStyle(item)} />
    </span>
  );
}
