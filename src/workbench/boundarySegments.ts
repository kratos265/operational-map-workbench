import type * as GeoJSON from "geojson";
import type { BoundarySegmentConfig, BusinessFeature } from "../types";
import { normalizeFeature } from "../utils/geojson";

export const BOUNDARY_SEGMENT_EDIT_MARKER = "__segment__";

export const BOUNDARY_SEGMENT_IDS = {
  demoLandA: "demo_land_a",
  demoLandB: "demo_land_b",
  demoRouteA: "demo_route_a",
  demoRouteB: "demo_route_hk",
} as const;

type LngLat = [number, number];

function squaredDistance(a: LngLat, b: LngLat): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
}

function firstPoint(points: LngLat[]): LngLat | null {
  return points[0] ?? null;
}

function lastPoint(points: LngLat[]): LngLat | null {
  return points[points.length - 1] ?? null;
}

function cloneCoordinates(points: LngLat[]): LngLat[] {
  return points.map((point) => [point[0], point[1]]);
}

function orientLine(points: LngLat[], preferredStart: LngLat | null): LngLat[] {
  if (!preferredStart || points.length < 2) return cloneCoordinates(points);
  const start = firstPoint(points);
  const end = lastPoint(points);
  if (!start || !end) return cloneCoordinates(points);
  return squaredDistance(start, preferredStart) <= squaredDistance(end, preferredStart)
    ? cloneCoordinates(points)
    : cloneCoordinates(points).reverse();
}

function appendLine(target: LngLat[], line: LngLat[]): void {
  line.forEach((point, index) => {
    const previous = lastPoint(target);
    if (index === 0 && previous && squaredDistance(previous, point) < 1e-10) return;
    target.push([point[0], point[1]]);
  });
}

function closeRing(points: LngLat[]): LngLat[] {
  if (points.length === 0) return points;
  const first = firstPoint(points);
  const last = lastPoint(points);
  if (!first || !last) return points;
  if (squaredDistance(first, last) < 1e-10) return points;
  return [...points, [first[0], first[1]]];
}

function findSegment(
  segments: BoundarySegmentConfig[],
  id: string,
  fallbackIndex: number,
): BoundarySegmentConfig | null {
  return segments.find((segment) => segment.id === id) ?? segments[fallbackIndex] ?? null;
}

export function createBoundarySegment(
  id: string,
  label: string,
  kind: BoundarySegmentConfig["kind"],
  coordinates: LngLat[],
): BoundarySegmentConfig {
  return {
    id,
    label,
    kind,
    coordinates: cloneCoordinates(coordinates),
  };
}

export function getBoundarySegments(feature: BusinessFeature | null | undefined): BoundarySegmentConfig[] {
  return feature?.properties.boundarySegments?.filter((segment) => segment.coordinates.length >= 2) ?? [];
}

export function selectBoundarySegment(
  feature: BusinessFeature,
  activeSegmentId: string | null | undefined,
): BoundarySegmentConfig | null {
  const segments = getBoundarySegments(feature);
  if (segments.length === 0) return null;
  return segments.find((segment) => segment.id === activeSegmentId) ?? segments[0] ?? null;
}

export function createBoundarySegmentEditFeature(
  parent: BusinessFeature,
  segment: BoundarySegmentConfig,
): BusinessFeature {
  const strokeColor = segment.kind === "coastline" ? "#facc15" : "#22d3ee";
  return normalizeFeature(
    {
      type: "Feature",
      id: `${parent.properties.id}${BOUNDARY_SEGMENT_EDIT_MARKER}${segment.id}`,
      geometry: {
        type: "LineString",
        coordinates: cloneCoordinates(segment.coordinates),
      },
      properties: {
        ...parent.properties,
        id: `${parent.properties.id}${BOUNDARY_SEGMENT_EDIT_MARKER}${segment.id}`,
        title: segment.label,
        desc: "示例边界分段编辑对象，保存后会回写到两个业务对象中。",
        category: "flow_arrow",
        style: {
          ...parent.properties.style,
          preset: "arrow_line",
          color: strokeColor,
          strokeColor,
          lineWidth: 4,
          lineDash: [],
          arrowKind: "none",
          textSize: 0,
        },
        boundarySegments: undefined,
      },
    },
    "flow_arrow",
  );
}

export function parseBoundarySegmentEditId(id: string): {
  parentId: string;
  segmentId: string;
} | null {
  const markerIndex = id.indexOf(BOUNDARY_SEGMENT_EDIT_MARKER);
  if (markerIndex === -1) return null;
  const parentId = id.slice(0, markerIndex);
  const segmentId = id.slice(markerIndex + BOUNDARY_SEGMENT_EDIT_MARKER.length);
  if (!parentId || !segmentId) return null;
  return { parentId, segmentId };
}

export function replaceBoundarySegment(
  parent: BusinessFeature,
  segmentId: string,
  coordinates: LngLat[],
): BusinessFeature {
  const nextSegments = getBoundarySegments(parent).map((segment) =>
    segment.id === segmentId
      ? {
          ...segment,
          coordinates: cloneCoordinates(coordinates),
        }
      : segment,
  );

  return normalizeFeature({
    ...parent,
    properties: {
      ...parent.properties,
      boundarySegments: nextSegments,
      updatedAt: new Date().toISOString(),
    },
  });
}

export function buildCoastlineGeometryFromSegments(
  segments: BoundarySegmentConfig[],
): GeoJSON.LineString | GeoJSON.MultiLineString {
  const lines = segments
    .filter((segment) => segment.kind === "coastline" && segment.coordinates.length >= 2)
    .map((segment) => cloneCoordinates(segment.coordinates));
  if (lines.length === 1) {
    return { type: "LineString", coordinates: lines[0] };
  }
  return { type: "MultiLineString", coordinates: lines };
}

export function buildJurisdictionAreaGeometryFromSegments(options: {
  landSegments: BoundarySegmentConfig[];
  coastlineSegments: BoundarySegmentConfig[];
  fallbackGeometry: BusinessFeature["geometry"];
}): GeoJSON.MultiPolygon | BusinessFeature["geometry"] {
  const demoLandA = findSegment(options.landSegments, BOUNDARY_SEGMENT_IDS.demoLandA, 0);
  const demoLandB = findSegment(options.landSegments, BOUNDARY_SEGMENT_IDS.demoLandB, 1);
  const demoRouteB = findSegment(options.coastlineSegments, BOUNDARY_SEGMENT_IDS.demoRouteB, 0);
  const demoRouteA = findSegment(options.coastlineSegments, BOUNDARY_SEGMENT_IDS.demoRouteA, 1);

  if (!demoLandA || !demoLandB || !demoRouteB || !demoRouteA) {
    return options.fallbackGeometry;
  }

  const demoRingA: LngLat[] = [];
  appendLine(demoRingA, cloneCoordinates(demoRouteA.coordinates));
  appendLine(demoRingA, orientLine(demoLandA.coordinates, lastPoint(demoRingA)));

  const demoRingB: LngLat[] = [];
  appendLine(demoRingB, cloneCoordinates(demoLandB.coordinates));
  appendLine(demoRingB, orientLine(demoRouteB.coordinates, lastPoint(demoRingB)));

  return {
    type: "MultiPolygon",
    coordinates: [[closeRing(demoRingA)], [closeRing(demoRingB)]],
  };
}
