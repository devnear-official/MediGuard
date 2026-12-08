import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import { useT } from "@/lib/i18n";
import { colors } from "@/theme/tokens";

type Icon = keyof typeof Ionicons.glyphMap;
const TABS: { name: string; label: "tabs.home" | "tabs.records" | "tabs.medicines" | "tabs.explore" | "tabs.profile"; icon: Icon; active: Icon }[] = [
  { name: "index", label: "tabs.home", icon: "home-outline", active: "home" },
  { name: "records", label: "tabs.records", icon: "folder-outline", active: "folder" },
  { name: "medicines", label: "tabs.medicines", icon: "medkit-outline", active: "medkit" },
  { name: "explore", label: "tabs.explore", icon: "grid-outline", active: "grid" },
  { name: "profile", label: "tabs.profile", icon: "person-circle-outline", active: "person-circle" },
];

export default function TabsLayout() {
  const { t } = useT();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brand[700],
        tabBarInactiveTintColor: colors.ink[500],
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.line, minHeight: 60 },
        tabBarLabelStyle: { fontFamily: "HindSiliguri_500Medium", fontSize: 12 },
        sceneStyle: { backgroundColor: colors.surface },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: t(tab.label),
            tabBarAccessibilityLabel: t(tab.label),
            tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? tab.active : tab.icon} size={24} color={color as string} />,
          }}
        />
      ))}
    </Tabs>
  );
}
