declare global {
  interface Window {
    TMap?: any;
    __qqMapSdkLoadingPromise__?: Promise<any>;
  }
}

const SDK_URL = "https://map.qq.com/api/gljs";

export function getQQMapKey(): string {
  const key = import.meta.env.VITE_QQ_MAP_KEY?.trim();
  if (!key) {
    throw new Error("未配置腾讯地图 Key，请在 v9/.env.local 中设置 VITE_QQ_MAP_KEY。");
  }
  return key;
}

export async function loadQQMapSdk(): Promise<any> {
  if (typeof window === "undefined") {
    throw new Error("腾讯地图 SDK 仅能在浏览器环境中加载。");
  }

  if (window.TMap?.Map && window.TMap?.service) {
    return window.TMap;
  }

  if (!window.__qqMapSdkLoadingPromise__) {
    window.__qqMapSdkLoadingPromise__ = new Promise<any>((resolve, reject) => {
      const key = getQQMapKey();
      const existing = document.querySelector<HTMLScriptElement>("script[data-qq-map-sdk='true']");
      if (existing) {
        existing.addEventListener("load", () => resolve(window.TMap), { once: true });
        existing.addEventListener("error", () => reject(new Error("腾讯地图 SDK 加载失败。")), { once: true });
        return;
      }

      const script = document.createElement("script");
      script.dataset.qqMapSdk = "true";
      script.async = true;
      script.src = `${SDK_URL}?v=1.exp&key=${encodeURIComponent(key)}&libraries=service,tools,geometry`;
      script.onload = () => {
        if (window.TMap?.Map && window.TMap?.service) {
          resolve(window.TMap);
          return;
        }
        reject(new Error("腾讯地图 SDK 已加载，但未检测到可用的 TMap 对象。"));
      };
      script.onerror = () => reject(new Error("腾讯地图 SDK 加载失败。"));
      document.head.appendChild(script);
    });
  }

  return window.__qqMapSdkLoadingPromise__;
}

export async function getQQMap(): Promise<any> {
  return loadQQMapSdk();
}
