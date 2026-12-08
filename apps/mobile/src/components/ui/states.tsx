import Ionicons from "@expo/vector-icons/Ionicons";
import { useNetInfo } from "@react-native-community/netinfo";
import { Stack } from "expo-router";
import type { ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { colors } from "@/theme/tokens";
import { Button, Text, type IconName } from "./primitives";

/** Standard screen: safe area, optional scroll + pull-to-refresh, keyboard avoidance, offline banner. */
export function Screen({ children, scroll = true, title, edges = ["bottom"], refreshing, onRefresh, padded = true, headerRight, footer }: {
  children: ReactNode; scroll?: boolean; title?: string; edges?: Edge[]; refreshing?: boolean; onRefresh?: () => void;
  padded?: boolean; headerRight?: () => ReactNode; footer?: ReactNode;
}) {
  const body = scroll ? (
    <ScrollView
      contentContainerClassName={padded ? "px-4 pb-10 pt-2" : "pb-10"}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.brand[700]} colors={[colors.brand[700]]} /> : undefined}
    >
      {children}
    </ScrollView>
  ) : (
    <View className={`flex-1 ${padded ? "px-4 pt-2" : ""}`}>{children}</View>
  );
  return (
    <SafeAreaView edges={edges} className="flex-1 bg-surface">
      {title !== undefined || headerRight ? <Stack.Screen options={{ ...(title !== undefined ? { title } : {}), ...(headerRight ? { headerRight } : {}) }} /> : null}
      <OfflineBanner />
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {body}
        {footer ? <View className="border-t border-line bg-card px-4 pb-4 pt-3">{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function OfflineBanner() {
  const net = useNetInfo();
  const { t } = useT();
  if (net.isConnected !== false) return null;
  return (
    <View className="flex-row items-center bg-warning-50 px-4 py-2" accessibilityLiveRegion="polite">
      <Ionicons name="cloud-offline-outline" size={16} color={colors.warning[700]} />
      <Text variant="caption" tone="warning" className="ml-2 flex-1">{t("common.offline")}</Text>
    </View>
  );
}

export function LoadingState({ label }: { label?: string }) {
  const { t } = useT();
  return (
    <View className="items-center justify-center py-16" accessibilityRole="progressbar">
      <ActivityIndicator size="large" color={colors.brand[700]} />
      <Text tone="muted" className="mt-3">{label ?? t("common.loading")}</Text>
    </View>
  );
}

export function EmptyState({ icon = "folder-open-outline", title, body, action, onAction }: {
  icon?: IconName; title: string; body?: string; action?: string; onAction?: () => void;
}) {
  return (
    <View className="items-center px-6 py-12">
      <View className="mb-4 h-16 w-16 items-center justify-center rounded-3xl bg-brand-50">
        <Ionicons name={icon} size={30} color={colors.brand[600]} />
      </View>
      <Text variant="heading" className="text-center">{title}</Text>
      {body ? <Text tone="muted" className="mt-1 text-center">{body}</Text> : null}
      {action && onAction ? <Button title={action} onPress={onAction} className="mt-5" icon="add" /> : null}
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useT();
  return (
    <View className="items-center px-6 py-12" accessibilityRole="alert">
      <View className="mb-4 h-16 w-16 items-center justify-center rounded-3xl bg-danger-50">
        <Ionicons name="alert-circle-outline" size={30} color={colors.danger[600]} />
      </View>
      <Text variant="heading" className="text-center">{t(errorKey(error))}</Text>
      {onRetry ? <Button title={t("common.retry")} variant="outline" onPress={onRetry} className="mt-5" icon="refresh" /> : null}
    </View>
  );
}

/** Renders loading / error / empty / content for a TanStack query. */
export function QueryView<T>({ query, empty, isEmpty, children }: {
  query: { data: T | undefined; isLoading: boolean; error: unknown; refetch: () => unknown };
  empty?: ReactNode;
  isEmpty?: (d: T) => boolean;
  children: (data: T) => ReactNode;
}) {
  if (query.isLoading && query.data === undefined) return <LoadingState />;
  if (query.error && query.data === undefined) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  if (query.data === undefined) return null;
  const emptyNow = isEmpty ? isEmpty(query.data) : Array.isArray(query.data) && query.data.length === 0;
  if (emptyNow && empty) return <>{empty}</>;
  return <>{children(query.data)}</>;
}

export function Notice({ tone = "info", icon, children }: { tone?: "info" | "warning" | "danger" | "success"; icon?: IconName; children: ReactNode }) {
  const bg = { info: "bg-brand-50", warning: "bg-warning-50", danger: "bg-danger-50", success: "bg-success-50" }[tone];
  const fg = { info: colors.brand[700], warning: colors.warning[700], danger: colors.danger[700], success: colors.success[700] }[tone];
  const textTone = { info: "brand", warning: "warning", danger: "danger", success: "success" } as const;
  const defaultIcon: IconName = { info: "information-circle-outline", warning: "warning-outline", danger: "alert-circle-outline", success: "checkmark-circle-outline" }[tone] as IconName;
  return (
    <View className={`flex-row rounded-xl p-3 ${bg}`} accessibilityRole={tone === "danger" ? "alert" : undefined}>
      <Ionicons name={icon ?? defaultIcon} size={20} color={fg} style={{ marginTop: 2 }} />
      <Text variant="label" tone={textTone[tone]} className="ml-2 flex-1">{children}</Text>
    </View>
  );
}

export function Disclaimer() {
  const { t } = useT();
  return (
    <View className="mt-4 flex-row items-start rounded-xl border border-line bg-card p-3">
      <Ionicons name="medkit-outline" size={16} color={colors.ink[500]} style={{ marginTop: 3 }} />
      <Text variant="caption" tone="muted" className="ml-2 flex-1">{`${t("common.notMedicalAdvice")} ${t("common.emergency999")}`}</Text>
    </View>
  );
}
