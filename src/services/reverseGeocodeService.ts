import type { SearchResultItem } from "../types";
import { wgs84ToGcj02 } from "../utils/coordTransform";
import { getQQMap } from "./qqMapSdk";

function formatPoiSummary(result: any): string {
  const pois = Array.isArray(result?.pois) ? result.pois.slice(0, 2) : [];
  const lines = pois
    .map((item: any) => item?.title || item?.address || "")
    .filter(Boolean);
  if (lines.length > 0) return lines.join(" / ");

  const addressComponent = result?.address_component;
  return [
    addressComponent?.province,
    addressComponent?.city,
    addressComponent?.district,
    addressComponent?.street,
    addressComponent?.street_number,
  ]
    .filter(Boolean)
    .join("");
}

export async function reverseGeocodeFromWgs84(lngLat: [number, number]): Promise<SearchResultItem> {
  const TMap = await getQQMap();
  const geocoder = new TMap.service.Geocoder();
  const [gcjLng, gcjLat] = wgs84ToGcj02(lngLat[0], lngLat[1]);
  const response = await geocoder.getAddress({
    location: new TMap.LatLng(gcjLat, gcjLng),
  });
  const result = response?.result ?? {};
  const address = String(result.address ?? "").trim();
  const subtitle = formatPoiSummary(result);

  return {
    id: `reverse_${lngLat[0].toFixed(6)}_${lngLat[1].toFixed(6)}`,
    title: address || `坐标 ${lngLat[0].toFixed(6)}, ${lngLat[1].toFixed(6)}`,
    subtitle,
    label: address || `坐标 ${lngLat[0].toFixed(6)}, ${lngLat[1].toFixed(6)}`,
    lngLat,
    kind: "reverse_geocode",
    source: "qq-reverse",
    address: address || undefined,
    needsConfirm: false,
  };
}
