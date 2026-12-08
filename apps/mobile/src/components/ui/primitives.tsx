import Ionicons from "@expo/vector-icons/Ionicons";
import { initials as toInitials } from "@medibox/shared";
import type { ComponentProps, ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text as RNText,
  View,
  type PressableProps,
  type TextProps as RNTextProps,
  type ViewProps,
} from "react-native";
import { colors } from "@/theme/tokens";

export type IconName = ComponentProps<typeof Ionicons>["name"];

// ------------------------------------------------------------------ Text
const FONTS = {
  regular: "HindSiliguri_400Regular",
  medium: "HindSiliguri_500Medium",
  semibold: "HindSiliguri_600SemiBold",
  bold: "HindSiliguri_700Bold",
} as const;

const VARIANTS = {
  display: { cls: "text-[28px] leading-[38px]", weight: "bold" },
  title: { cls: "text-[22px] leading-[32px]", weight: "bold" },
  heading: { cls: "text-[17px] leading-[26px]", weight: "semibold" },
  body: { cls: "text-[15px] leading-[24px]", weight: "regular" },
  label: { cls: "text-[14px] leading-[22px]", weight: "medium" },
  caption: { cls: "text-[12.5px] leading-[19px]", weight: "regular" },
} as const;

const TONES = {
  default: "text-ink-900",
  muted: "text-ink-500",
  brand: "text-brand-700",
  teal: "text-teal-700",
  danger: "text-danger-700",
  success: "text-success-700",
  warning: "text-warning-700",
  inverse: "text-white",
} as const;

export interface TextProps extends RNTextProps {
  variant?: keyof typeof VARIANTS;
  weight?: keyof typeof FONTS;
  tone?: keyof typeof TONES;
  className?: string;
}

/** All text goes through this component so Bangla renders in Hind Siliguri at readable sizes. */
export function Text({ variant = "body", weight, tone = "default", className = "", style, ...rest }: TextProps) {
  const v = VARIANTS[variant];
  return (
    <RNText
      maxFontSizeMultiplier={1.6}
      className={`${v.cls} ${TONES[tone]} ${className}`}
      style={[{ fontFamily: FONTS[weight ?? v.weight] }, style]}
      {...rest}
    />
  );
}

// ------------------------------------------------------------------ Button
const BTN = {
  primary: { box: "bg-brand-700 active:bg-brand-800", text: "inverse", spinner: "#fff" },
  secondary: { box: "bg-brand-50 active:bg-brand-100", text: "brand", spinner: colors.brand[700] },
  teal: { box: "bg-teal-600 active:bg-teal-700", text: "inverse", spinner: "#fff" },
  outline: { box: "border border-line bg-card active:bg-surface", text: "default", spinner: colors.ink[700] },
  ghost: { box: "active:bg-brand-50", text: "brand", spinner: colors.brand[700] },
  danger: { box: "bg-danger-50 active:bg-red-100", text: "danger", spinner: colors.danger[600] },
} as const;

export interface ButtonProps extends Omit<PressableProps, "children"> {
  title: string;
  variant?: keyof typeof BTN;
  size?: "md" | "lg" | "sm";
  icon?: IconName;
  loading?: boolean;
  className?: string;
  full?: boolean;
}

export function Button({ title, variant = "primary", size = "md", icon, loading, disabled, className = "", full, ...rest }: ButtonProps) {
  const s = BTN[variant];
  const h = size === "lg" ? "min-h-[54px] px-6" : size === "sm" ? "min-h-[40px] px-3" : "min-h-[48px] px-5";
  const isDisabled = disabled || loading;
  const iconColor = s.text === "inverse" ? "#fff" : s.text === "danger" ? colors.danger[700] : s.text === "brand" ? colors.brand[700] : colors.ink[700];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      disabled={isDisabled}
      className={`flex-row items-center justify-center rounded-xl ${h} ${s.box} ${isDisabled ? "opacity-50" : ""} ${full ? "w-full" : ""} ${className}`}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={s.spinner} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={size === "sm" ? 16 : 19} color={iconColor} style={{ marginRight: 8 }} /> : null}
          <Text variant={size === "sm" ? "label" : "heading"} weight="semibold" tone={s.text} numberOfLines={1}>
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, tone = "default", className = "" }: {
  icon: IconName; label: string; onPress?: () => void; tone?: "default" | "brand" | "inverse"; className?: string;
}) {
  const c = tone === "brand" ? colors.brand[700] : tone === "inverse" ? "#fff" : colors.ink[700];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      className={`h-11 w-11 items-center justify-center rounded-full active:bg-black/5 ${className}`}
    >
      <Ionicons name={icon} size={22} color={c} />
    </Pressable>
  );
}

// ------------------------------------------------------------------ Card & layout
export function Card({ className = "", children, ...rest }: ViewProps & { className?: string }) {
  return (
    <View className={`rounded-2xl border border-line bg-card p-4 ${className}`} {...rest}>
      {children}
    </View>
  );
}

export function PressableCard({ className = "", children, ...rest }: PressableProps & { className?: string; children: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" className={`rounded-2xl border border-line bg-card p-4 active:bg-surface ${className}`} {...rest}>
      {children}
    </Pressable>
  );
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View className="mb-2 mt-5 flex-row items-center justify-between">
      <Text variant="heading">{title}</Text>
      {action ? (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button">
          <Text variant="label" tone="brand">{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// ------------------------------------------------------------------ Badge
const BADGE = {
  neutral: "bg-surface border border-line",
  brand: "bg-brand-50",
  teal: "bg-teal-50",
  success: "bg-success-50",
  warning: "bg-warning-50",
  danger: "bg-danger-50",
} as const;
const BADGE_TEXT = { neutral: "muted", brand: "brand", teal: "teal", success: "success", warning: "warning", danger: "danger" } as const;

export function Badge({ label, tone = "neutral", icon }: { label: string; tone?: keyof typeof BADGE; icon?: IconName }) {
  const c = { neutral: colors.ink[500], brand: colors.brand[700], teal: colors.teal[700], success: colors.success[700], warning: colors.warning[700], danger: colors.danger[700] }[tone];
  return (
    <View className={`flex-row items-center self-start rounded-full px-2.5 py-0.5 ${BADGE[tone]}`}>
      {icon ? <Ionicons name={icon} size={12} color={c} style={{ marginRight: 4 }} /> : null}
      <Text variant="caption" weight="medium" tone={BADGE_TEXT[tone]}>{label}</Text>
    </View>
  );
}

// ------------------------------------------------------------------ Avatar
const AVATAR_BG = ["bg-brand-100", "bg-teal-100", "bg-warning-50", "bg-info-50", "bg-success-50"];
export function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  const idx = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_BG.length;
  return (
    <View style={{ width: size, height: size }} className={`items-center justify-center rounded-full ${AVATAR_BG[idx]}`}>
      <Text variant={size > 50 ? "title" : "label"} weight="semibold" tone="brand">{toInitials(name) || "•"}</Text>
    </View>
  );
}

// ------------------------------------------------------------------ List row
export function ListRow({ icon, iconTone = "brand", title, subtitle, right, onPress, danger }: {
  icon?: IconName; iconTone?: "brand" | "teal" | "danger" | "warning"; title: string; subtitle?: string; right?: ReactNode;
  onPress?: () => void; danger?: boolean;
}) {
  const bg = { brand: "bg-brand-50", teal: "bg-teal-50", danger: "bg-danger-50", warning: "bg-warning-50" }[iconTone];
  const fg = { brand: colors.brand[700], teal: colors.teal[700], danger: colors.danger[700], warning: colors.warning[700] }[iconTone];
  const content = (
    <>
      {icon ? (
        <View className={`mr-3 h-10 w-10 items-center justify-center rounded-xl ${bg}`}>
          <Ionicons name={icon} size={20} color={fg} />
        </View>
      ) : null}
      <View className="flex-1">
        <Text variant="label" weight="semibold" tone={danger ? "danger" : "default"} numberOfLines={2}>{title}</Text>
        {subtitle ? <Text variant="caption" tone="muted" numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={colors.ink[400]} /> : null)}
    </>
  );
  if (!onPress) return <View className="min-h-[56px] flex-row items-center py-2">{content}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-[56px] flex-row items-center py-2 active:opacity-70">
      {content}
    </Pressable>
  );
}

export function Divider() {
  return <View className="h-px bg-line" />;
}
