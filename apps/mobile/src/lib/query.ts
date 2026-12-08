import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { focusManager, onlineManager, QueryClient } from "@tanstack/react-query";
import { AppState, Platform } from "react-native";

// Online/focus awareness so queries pause offline and refetch on reconnect / app foreground.
onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((s) => setOnline(Boolean(s.isConnected && s.isInternetReachable !== false))),
);
AppState.addEventListener("change", (s) => {
  if (Platform.OS !== "web") focusManager.setFocused(s === "active");
});

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 7 * 24 * 60 * 60 * 1000, // keep a week of cache for offline use
      retry: (count, err) => count < 2 && (err as { status?: number })?.status !== 403,
      networkMode: "offlineFirst",
    },
    mutations: { networkMode: "online" },
  },
});

/**
 * Persists the query cache so the app opens instantly with the last known data on slow or
 * no connection. Only non-file data is cached; files are cached by the offline wallet.
 */
export const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: "medibox-query-cache", throttleTime: 2000 });

export async function clearPersistedCache() {
  queryClient.clear();
  await AsyncStorage.removeItem("medibox-query-cache");
}
