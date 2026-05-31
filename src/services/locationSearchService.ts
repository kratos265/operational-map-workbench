import type { SearchResultItem } from "../types";
import { gcj02ToWgs84 } from "../utils/coordTransform";
import { getQQMap } from "./qqMapSdk";

function sortResults(results: SearchResultItem[]): SearchResultItem[] {
  const kindOrder: Record<SearchResultItem["kind"], number> = {
    coordinate: 0,
    geocode: 1,
    poi: 2,
    reverse_geocode: 3,
    district: 4,
  };

  return [...results].sort((left, right) => {
    const reliabilityDelta = (right.reliability ?? 0) - (left.reliability ?? 0);
    if (reliabilityDelta !== 0) return reliabilityDelta;
    const confirmDelta = Number(left.needsConfirm) - Number(right.needsConfirm);
    if (confirmDelta !== 0) return confirmDelta;
    return kindOrder[left.kind] - kindOrder[right.kind];
  });
}

function uniqueResults(results: SearchResultItem[]): SearchResultItem[] {
  const seen = new Set<string>();
  return results.filter((item) => {
    const key = `${item.kind}|${item.title}|${item.lngLat[0].toFixed(5)}|${item.lngLat[1].toFixed(5)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function searchLocationCandidates(query: string): Promise<SearchResultItem[]> {
  const normalized = query.trim();
  if (!normalized) return [];

  const TMap = await getQQMap();
  const geocoder = new TMap.service.Geocoder();
  const search = new TMap.service.Search({ pageSize: 8 });

  const [geocodeResult, poiResult] = await Promise.allSettled([
    geocoder.getLocation({ address: normalized }),
    search.searchRegion({ keyword: normalized, region: "全国" }),
  ]);

  const results: SearchResultItem[] = [];

  if (geocodeResult.status === "fulfilled") {
    const geocode = geocodeResult.value?.result;
    const location = geocode?.location;
    if (location && typeof location.lng === "number" && typeof location.lat === "number") {
      const [lng, lat] = gcj02ToWgs84(location.lng, location.lat);
      const addressText = [
        geocode?.address_components?.province,
        geocode?.address_components?.city,
        geocode?.address_components?.district,
        geocode?.address_components?.street,
        geocode?.address_components?.street_number,
      ]
        .filter(Boolean)
        .join("");
      const reliability = typeof geocode?.reliability === "number" ? geocode.reliability : undefined;
      const level = typeof geocode?.level === "number" ? geocode.level : undefined;
      const needsConfirm = (reliability ?? 0) < 7 || (level ?? 0) < 11;
      const title = String(geocode?.title ?? normalized);
      results.push({
        id: `geocode_${title}_${lng.toFixed(6)}_${lat.toFixed(6)}`,
        title,
        subtitle: `${addressText || "地址解析结果"}${needsConfirm ? " · 需确认" : ""}`,
        label: title,
        lngLat: [lng, lat],
        kind: "geocode",
        source: "qq-geocoder",
        address: addressText || undefined,
        reliability,
        level,
        needsConfirm,
      });
    }
  }

  if (poiResult.status === "fulfilled" && Array.isArray(poiResult.value?.data)) {
    results.push(
      ...poiResult.value.data
        .map((item: any, index: number) => {
          const location = item?.location;
          if (!location || typeof location.lng !== "number" || typeof location.lat !== "number") {
            return null;
          }
          const [lng, lat] = gcj02ToWgs84(location.lng, location.lat);
          const address = String(item.address ?? "").trim();
          const adInfo = item.ad_info
            ? [item.ad_info.province, item.ad_info.city, item.ad_info.district].filter(Boolean).join(" / ")
            : "";
          return {
            id: `poi_${index}_${item.id ?? item.title}`,
            title: String(item.title ?? "POI"),
            subtitle: address || adInfo || String(item.category ?? "地点搜索结果"),
            label: String(item.title ?? "POI"),
            lngLat: [lng, lat] as [number, number],
            kind: "poi" as const,
            source: "qq-search" as const,
            address: address || undefined,
            adcode: item?.ad_info?.adcode ? String(item.ad_info.adcode) : undefined,
            needsConfirm: false,
          } satisfies SearchResultItem;
        })
        .filter((item: SearchResultItem | null): item is SearchResultItem => Boolean(item)),
    );
  }

  const deduped = sortResults(uniqueResults(results));
  if (deduped.length === 0) {
    throw new Error("腾讯搜索暂时没有返回结果，请换个关键词或直接输入 lng,lat。");
  }
  return deduped;
}
