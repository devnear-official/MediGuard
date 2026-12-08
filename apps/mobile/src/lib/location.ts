import * as Location from "expo-location";
import { useQuery } from "@tanstack/react-query";
import { Linking, Platform } from "react-native";

export interface Coords {
  latitude: number;
  longitude: number;
}

/** Coarse (balanced) accuracy is enough to find nearby places and uses less battery. */
export function useCurrentLocation(enabled = true) {
  return useQuery({
    queryKey: ["location"],
    enabled,
    staleTime: 5 * 60_000,
    networkMode: "always",
    queryFn: async (): Promise<Coords> => {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) throw Object.assign(new Error("permission"), { code: "location_permission" });
      const last = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60_000 });
      const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      return { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
    },
  });
}

/** Opens turn-by-turn directions in the phone's maps app (no heavy in-app map SDK needed). */
export function openDirections(lat: number, lng: number, label: string) {
  const q = encodeURIComponent(label);
  const url = Platform.select({
    ios: `maps:0,0?q=${q}&ll=${lat},${lng}`,
    default: `geo:${lat},${lng}?q=${lat},${lng}(${q})`,
  });
  Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`));
}

export function callNumber(phone: string) {
  Linking.openURL(`tel:${phone.replace(/[^+0-9]/g, "")}`);
}
