import type { FeatureCategory } from "../../types";
import type { DrawingCategory } from "../../workbench/constants";
import { cn } from "../../lib/utils";
import { MapSymbol } from "./MapSymbol";

type ColorOption = {
  label: string;
  value: string;
};

type LineWidthOption = {
  label: string;
  value: number;
};

type CategoryOption = {
  value: DrawingCategory;
  label: string;
};

export function ColorSwatchPicker({
  options,
  value,
  onChange,
  className,
}: {
  options: readonly ColorOption[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            title={option.label}
            aria-label={option.label}
            className={cn(
              "inline-flex h-10 w-10 items-center justify-center rounded-2xl border transition",
              active
                ? "border-cyan-300/40 bg-cyan-300/10 shadow-[0_0_0_1px_rgba(103,232,249,0.18)]"
                : "border-white/10 bg-white/[0.04] hover:border-white/16 hover:bg-white/[0.08]",
            )}
            onClick={() => onChange(option.value)}
          >
            <span
              className="h-5 w-5 rounded-full border border-slate-950/80 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18)]"
              style={{ backgroundColor: option.value }}
            />
          </button>
        );
      })}
    </div>
  );
}

export function LineWidthPicker({
  options,
  value,
  onChange,
  className,
}: {
  options: readonly LineWidthOption[];
  value: number;
  onChange: (value: number) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            title={option.label}
            aria-label={option.label}
            className={cn(
              "inline-flex h-10 min-w-[64px] items-center justify-center rounded-2xl border px-3 transition",
              active
                ? "border-cyan-300/40 bg-cyan-300/10 text-cyan-50"
                : "border-white/10 bg-white/[0.04] text-slate-200 hover:border-white/16 hover:bg-white/[0.08]",
            )}
            onClick={() => onChange(option.value)}
          >
            <span
              className="w-8 rounded-full bg-current"
              style={{ height: `${Math.max(2, option.value)}px` }}
            />
          </button>
        );
      })}
    </div>
  );
}

export function CategoryOptionList({
  options,
  value,
  onChange,
  className,
}: {
  options: readonly CategoryOption[];
  value: DrawingCategory;
  onChange: (value: DrawingCategory) => void;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-2", className)}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            className={cn(
              "flex items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition",
              active
                ? "border-cyan-300/30 bg-cyan-300/8"
                : "border-white/10 bg-white/[0.03] hover:border-white/16 hover:bg-white/[0.06]",
            )}
            onClick={() => onChange(option.value)}
          >
            <MapSymbol category={option.value as FeatureCategory} size={22} selected={active} />
            <span className="text-sm font-medium text-slate-100">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
