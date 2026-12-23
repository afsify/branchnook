import { useEffect, useState } from "react";

export type DemoPalette = "forest" | "indigo" | "terracotta";

const PALETTE_STORAGE_KEY = "branchnook-demo-palette";

function isDemoPalette(value: string | null): value is DemoPalette {
  return value === "forest" || value === "indigo" || value === "terracotta";
}

function readStoredPalette(): DemoPalette {
  if (typeof window === "undefined") return "forest";
  try {
    const stored = window.localStorage.getItem(PALETTE_STORAGE_KEY);
    return isDemoPalette(stored) ? stored : "forest";
  } catch {
    return "forest";
  }
}

export function useDemoPalette() {
  const [palette, setPalette] = useState<DemoPalette>(readStoredPalette);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.demoPalette = palette;
    }
  }, [palette]);

  const updatePalette = (next: DemoPalette) => {
    setPalette(next);
    try {
      window.localStorage.setItem(PALETTE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors.
    }
  };

  return { palette, setPalette: updatePalette };
}
