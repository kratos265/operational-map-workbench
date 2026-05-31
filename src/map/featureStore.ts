import type { BusinessFeature, BusinessFeatureCollection } from "../types";

export function getFeatureById(
  collection: BusinessFeatureCollection,
  id: string | null,
): BusinessFeature | null {
  if (!id) return null;
  return collection.features.find((feature) => feature.properties.id === id) ?? null;
}

export function getFeaturesByIds(
  collection: BusinessFeatureCollection,
  ids: string[],
): BusinessFeature[] {
  if (ids.length === 0) return [];
  const idSet = new Set(ids);
  return collection.features.filter((feature) => idSet.has(feature.properties.id));
}

export function upsertFeature(
  collection: BusinessFeatureCollection,
  feature: BusinessFeature,
): BusinessFeatureCollection {
  const features = [...collection.features];
  const index = features.findIndex((item) => item.properties.id === feature.properties.id);

  if (index === -1) {
    features.push(feature);
  } else {
    features[index] = feature;
  }

  return {
    type: "FeatureCollection",
    features,
  };
}

export function upsertFeatures(
  collection: BusinessFeatureCollection,
  incoming: BusinessFeature[],
): BusinessFeatureCollection {
  return incoming.reduce((current, feature) => upsertFeature(current, feature), collection);
}

export function removeFeature(
  collection: BusinessFeatureCollection,
  id: string,
): BusinessFeatureCollection {
  return {
    type: "FeatureCollection",
    features: collection.features.filter((feature) => feature.properties.id !== id),
  };
}

export function removeFeatures(
  collection: BusinessFeatureCollection,
  ids: string[],
): BusinessFeatureCollection {
  if (ids.length === 0) return collection;
  const idSet = new Set(ids);
  return {
    type: "FeatureCollection",
    features: collection.features.filter((feature) => !idSet.has(feature.properties.id)),
  };
}

export function clearFeatureCollection(): BusinessFeatureCollection {
  return {
    type: "FeatureCollection",
    features: [],
  };
}
