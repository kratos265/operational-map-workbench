import type { FeatureCategory } from "../types";

type BasicRenderOptions = {
  color: string;
  selected?: boolean;
  size?: number;
  surface?: "map" | "dark-ui";
};

function renderGlyph(category: FeatureCategory, color: string, stroke: string, accent: string): string {
  if (category === "target" || category === "measure_distance") {
    return `
      <path d="M22 6.5V12.2M22 31.8V37.5M6.5 22H12.2M31.8 22H37.5" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round" />
      <circle cx="22" cy="22" r="6.1" fill="${color}" stroke="${stroke}" stroke-width="2.4" />
      <circle cx="22" cy="22" r="2.2" fill="${accent}" />
    `.trim();
  }

  if (category === "support_unit") {
    return `
      <path d="M22 7.2L31.8 11.3V20.1C31.8 26.9 27.6 32.2 22 35.1C16.4 32.2 12.2 26.9 12.2 20.1V11.3L22 7.2Z" fill="${color}" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round" />
      <path d="M18 21.5L20.8 24.3L26.8 17.8" stroke="${accent}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
    `.trim();
  }

  if (category === "dock" || category === "measure_area") {
    return `
      <path d="M22 8.4V26.6" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round" />
      <path d="M15.6 15.4H28.4" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round" />
      <path d="M13.6 26.6C15.5 29.8 18 31.4 22 31.4C26 31.4 28.5 29.8 30.4 26.6" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" />
      <path d="M15 26.8L11.2 22.8M29 26.8L32.8 22.8" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" />
      <circle cx="22" cy="8.5" r="3.8" fill="${color}" stroke="${stroke}" stroke-width="2" />
    `.trim();
  }

  if (category === "risk_high" || category === "risk_medium" || category === "risk_low") {
    const inner =
      category === "risk_high"
        ? `<path d="M22 16.2V23.5M22 28.4V29" stroke="${accent}" stroke-width="2.8" stroke-linecap="round" />`
        : category === "risk_medium"
          ? `<path d="M15.8 25.6C17.3 22.9 19 21.6 21 21.6C22.9 21.6 24.5 22.8 26.2 25.6" stroke="${accent}" stroke-width="2.4" stroke-linecap="round" />`
          : `<path d="M16.6 24.1L20 27.4L27.2 19.7" stroke="${accent}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />`;
    return `
      <path d="M22 8.7L34.3 31.1H9.7L22 8.7Z" fill="${color}" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round" />
      ${inner}
    `.trim();
  }

  if (category === "flow_arrow") {
    return `
      <path d="M9.2 28.6C9.4 18.2 14.8 12.8 25.8 12.8H30.8" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" />
      <path d="M25.6 8.7L34.8 12.8L25.6 17" fill="${color}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" />
    `.trim();
  }

  if (category === "own_unit") {
    return `
      <path d="M22 7.2L25.8 15.6L35 16.7L28.2 22.8L30.1 31.9L22 27.2L13.9 31.9L15.8 22.8L9 16.7L18.2 15.6L22 7.2Z" fill="${color}" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round" />
    `.trim();
  }

  if (category === "number_label") {
    return `
      <circle cx="22" cy="22" r="12" fill="${color}" fill-opacity="0.12" stroke="${stroke}" stroke-width="2.2" />
      <path d="M20.4 15.8H24.6V28.4" stroke="${accent}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M18.4 18.2L22.4 15.4" stroke="${accent}" stroke-width="2.6" stroke-linecap="round" />
    `.trim();
  }

  return `
    <path d="M12.1 11.4H31.9V27.6H12.1Z" fill="${color}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round" />
    <path d="M18.2 32.8L22 28.9L25.8 32.8" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M17 17.2H27M17 21.8H24.2" stroke="${accent}" stroke-width="2.4" stroke-linecap="round" />
  `.trim();
}

function resolvePalette(options: BasicRenderOptions): {
  stroke: string;
  accent: string;
  shadowBase: string;
  shadowActive: string;
} {
  const surface = options.surface ?? "map";
  if (surface === "dark-ui") {
    return {
      stroke: options.selected ? "#ffffff" : "#eaf6ff",
      accent: "#f8fbff",
      shadowBase: "rgba(3,8,12,0.18)",
      shadowActive: "rgba(2,6,10,0.28)",
    };
  }
  return {
    stroke: options.selected ? "#ffffff" : "#f8fbfd",
    accent: "#ffffff",
    shadowBase: "rgba(4,8,11,0.42)",
    shadowActive: "rgba(0,0,0,0.38)",
  };
}

function renderMarkerSvg(category: FeatureCategory, options: BasicRenderOptions): string {
  const size = options.size ?? 44;
  const palette = resolvePalette(options);

  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 44 44" fill="none">
      <g filter="url(#shadow-${options.selected ? "active" : "base"})">
        ${renderGlyph(category, options.color, palette.stroke, palette.accent)}
      </g>
      <defs>
        <filter id="shadow-base" x="0" y="0" width="44" height="44" color-interpolation-filters="sRGB">
          <feDropShadow dx="0" dy="1.4" stdDeviation="1.4" flood-color="${palette.shadowBase}" />
        </filter>
        <filter id="shadow-active" x="0" y="0" width="44" height="44" color-interpolation-filters="sRGB">
          <feDropShadow dx="0" dy="1.8" stdDeviation="1.8" flood-color="${palette.shadowActive}" />
        </filter>
      </defs>
    </svg>
  `.trim();
}

export const basicSvgAdapter = {
  render(category: FeatureCategory, options: BasicRenderOptions): string {
    return renderMarkerSvg(category, { ...options, size: options.size ?? 46 });
  },
};

export const basicUiSvgAdapter = {
  render(category: FeatureCategory, options: BasicRenderOptions): string {
    return renderMarkerSvg(category, { ...options, size: options.size ?? 30 });
  },
};

export const milsymbolAdapter = {
  async render(sidc: string, size = 42): Promise<string> {
    const mod = (await import("milsymbol")) as { default?: any };
    const ms = mod.default ?? mod;
    return new ms.Symbol(sidc, { size }).asSVG();
  },
};
