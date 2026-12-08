import { Stack } from "expo-router";
import { useEffect } from "react";
import { useProfile } from "@/api/misc";
import { useReminderSync } from "@/features/reminders";
import { useAuth } from "@/stores/auth";
import { colors } from "@/theme/tokens";

export default function AppLayout() {
  useReminderSync();
  const profile = useProfile();
  const signOut = useAuth((s) => s.signOut);

  // Suspended accounts are signed out (RLS still protects data server-side).
  useEffect(() => {
    if (profile.data?.status === "suspended") signOut();
  }, [profile.data?.status, signOut]);

  return (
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
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="emergency" options={{ presentation: "card" }} />
    </Stack>
  );
}
