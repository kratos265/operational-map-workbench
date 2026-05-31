import type { DistrictOption } from "../types";
import { gcj02ToWgs84 } from "../utils/coordTransform";
import { getQQMap } from "./qqMapSdk";

function flattenDistrictRows(result: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(result)) return [];
  if (result.length > 0 && Array.isArray(result[0])) {
    return (result[0] as Array<Record<string, unknown>>) ?? [];
  }
  return result as Array<Record<string, unknown>>;
}

function normalizeLevel(level: unknown, id: string): 1 | 2 | 3 {
  if (typeof level === "number") {
    if (level <= 1) return 1;
    if (level === 2) return 2;
    return 3;
  }
  if (id.endsWith("0000")) return 1;
  if (id.endsWith("00")) return 2;
  return 3;
}

function mapDistrictRow(row: Record<string, unknown>): DistrictOption | null {
  const id = String(row.id ?? "");
  const location = row.location as { lng?: number; lat?: number } | undefined;
  if (!id || !location || typeof location.lng !== "number" || typeof location.lat !== "number") {
    return null;
  }

  const [lng, lat] = gcj02ToWgs84(location.lng, location.lat);
  const fullname = String(row.fullname ?? row.name ?? "");
  const address = typeof row.address === "string" ? row.address : undefined;
  return {
    id,
    name: String(row.name ?? fullname),
    fullname,
    level: normalizeLevel(row.level, id),
    lngLat: [lng, lat],
    address,
    bounds: null,
  };
}

export async function listRootDistricts(): Promise<DistrictOption[]> {
  const TMap = await getQQMap();
  const district = new TMap.service.District();
  const response = await district.list();
  return flattenDistrictRows(response?.result).map(mapDistrictRow).filter(Boolean) as DistrictOption[];
}

export async function listDistrictChildren(id: string): Promise<DistrictOption[]> {
  if (!id) return [];
  const TMap = await getQQMap();
  const district = new TMap.service.District();
  const response = await district.getChildren({ id });
  return flattenDistrictRows(response?.result).map(mapDistrictRow).filter(Boolean) as DistrictOption[];
}

export async function searchDistrictOptions(keyword: string): Promise<DistrictOption[]> {
  const normalized = keyword.trim();
  if (!normalized) return [];
  const TMap = await getQQMap();
  const district = new TMap.service.District();
  const response = await district.search({ keyword: normalized });
  return flattenDistrictRows(response?.result).map(mapDistrictRow).filter(Boolean) as DistrictOption[];
}

export async function getDistrictBoundary(_id: string): Promise<[number, number, number, number] | null> {
  return null;
}
