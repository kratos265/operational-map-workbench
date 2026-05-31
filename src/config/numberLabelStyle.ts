export const NUMBER_LABEL_TEXT_COLOR = "#f8fafc";
export const NUMBER_LABEL_TEXT_SIZE = 24;
export const AREA_NUMBER_LABEL_TEXT_SIZE = 18;
export const NUMBER_LABEL_TEXT_HALO_COLOR = "rgba(0, 0, 0, 0.96)";
export const NUMBER_LABEL_TEXT_HALO_WIDTH = 2;
export const AREA_NUMBER_LABEL_TEXT_HALO_WIDTH = 1.8;
export const MAP_LABEL_TEXT_HALO_COLOR = "rgba(0, 0, 0, 0.96)";
export const MAP_LABEL_TEXT_HALO_WIDTH = 2.6;
export const MAP_NUMBER_LABEL_TEXT_HALO_WIDTH = 2.8;
export const MAP_AREA_NUMBER_LABEL_TEXT_HALO_WIDTH = 2.3;

const PREVIOUS_V9_NUMBER_TEXT_COLOR = "#ffffff";
const PREVIOUS_V9_NUMBER_TEXT_SIZE = 28;
const PREVIOUS_V9_NUMBER_HALO_COLOR = "rgba(2, 6, 23, 0.98)";
const PREVIOUS_V9_NUMBER_HALO_WIDTH = 3.2;

export function resolveNumberLabelTextColor(value?: string): string {
  return !value || value.toLowerCase() === PREVIOUS_V9_NUMBER_TEXT_COLOR
    ? NUMBER_LABEL_TEXT_COLOR
    : value;
}

export function resolveNumberLabelHaloColor(value?: string): string {
  return !value || value === PREVIOUS_V9_NUMBER_HALO_COLOR || value === "rgba(9, 15, 18, 0.96)"
    ? NUMBER_LABEL_TEXT_HALO_COLOR
    : value;
}

export function resolveNumberLabelTextSize(value?: number): number {
  return !value || value === PREVIOUS_V9_NUMBER_TEXT_SIZE ? NUMBER_LABEL_TEXT_SIZE : value;
}

export function resolveAreaNumberLabelTextSize(value?: number): number {
  return !value || value === NUMBER_LABEL_TEXT_SIZE || value === PREVIOUS_V9_NUMBER_TEXT_SIZE
    ? AREA_NUMBER_LABEL_TEXT_SIZE
    : value;
}

export function resolveNumberLabelHaloWidth(value?: number): number {
  return !value || value >= PREVIOUS_V9_NUMBER_HALO_WIDTH
    ? NUMBER_LABEL_TEXT_HALO_WIDTH
    : value;
}

export function resolveAreaNumberLabelHaloWidth(value?: number): number {
  return !value || value === NUMBER_LABEL_TEXT_HALO_WIDTH || value >= PREVIOUS_V9_NUMBER_HALO_WIDTH
    ? AREA_NUMBER_LABEL_TEXT_HALO_WIDTH
    : value;
}

export function resolveMapLabelHaloColor(): string {
  return MAP_LABEL_TEXT_HALO_COLOR;
}

export function resolveMapLabelHaloWidth(value?: number, minimum = MAP_LABEL_TEXT_HALO_WIDTH): number {
  return Math.max(minimum, value ?? 0);
}
