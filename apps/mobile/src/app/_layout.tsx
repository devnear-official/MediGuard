import "../global.css";
import { HindSiliguri_400Regular } from "@expo-google-fonts/hind-siliguri/400Regular";
import { HindSiliguri_500Medium } from "@expo-google-fonts/hind-siliguri/500Medium";
import { HindSiliguri_600SemiBold } from "@expo-google-fonts/hind-siliguri/600SemiBold";
import { HindSiliguri_700Bold } from "@expo-google-fonts/hind-siliguri/700Bold";
import { onlineManager } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { useFonts } from "expo-font";
import * as Notifications from "expo-notifications";
import { router, Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { flushDoseQueue } from "@/api/medications";
import { Text } from "@/components/ui";
import { persister, queryClient } from "@/lib/query";
import { isSupabaseConfigured } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { useAuth } from "@/stores/auth";
import { colors } from "@/theme/tokens";

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ HindSiliguri_400Regular, HindSiliguri_500Medium, HindSiliguri_600SemiBold, HindSiliguri_700Bold });
  const { session, initialized, init } = useAuth();
  const onboardingDone = useAppStore((s) => s.onboardingDone);
  const hydrated = useAppStore.persist.hasHydrated();

  useEffect(() => (isSupabaseConfigured ? init() : undefined), [init]);

  // Sync offline dose check-offs whenever we come back online.
  useEffect(() => onlineManager.subscribe((online) => { if (online) flushDoseQueue(); }), []);

  // Tapping a dose reminder opens the medicines screen.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const kind = r.notification.request.content.data?.kind;
      if (kind === "dose") router.push("/(app)/(tabs)/medicines");
      else router.push("/(app)/notifications");
    });
    return () => sub.remove();
  }, []);

  const ready = fontsLoaded && (initialized || !isSupabaseConfigured) && hydrated;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return null;

  if (!isSupabaseConfigured) return <SetupRequired />;

  return (
    <SafeAreaProvider>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister, maxAge: 7 * 24 * 60 * 60 * 1000, buster: "v1" }}
      >
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.surface },
            headerShadowVisible: false,
            headerTintColor: colors.brand[700],
            headerTitleStyle: { fontFamily: "HindSiliguri_600SemiBold", color: colors.ink[900], fontSize: 18 },
            contentStyle: { backgroundColor: colors.surface },
            headerBackButtonDisplayMode: "minimal",
          }}
        >
          <Stack.Protected guard={!onboardingDone}>
            <Stack.Screen name="onboarding" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Protected guard={onboardingDone && !session}>
            <Stack.Screen name="(auth)" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Protected guard={!!session}>
            <Stack.Screen name="(app)" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Screen name="reset-password" options={{ title: "" }} />
        </Stack>
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}

function SetupRequired() {
  return (
    <View className="flex-1 items-center justify-center bg-surface p-8">
      <Text variant="title" className="mb-2 text-center">MediBox</Text>
      <Text tone="muted" className="text-center">
        Supabase is not configured. Copy apps/mobile/.env.example to .env, set EXPO_PUBLIC_SUPABASE_URL and
        EXPO_PUBLIC_SUPABASE_ANON_KEY, then restart Expo. See docs/DEPLOYMENT.md.
      </Text>
    </View>
  );
}
