import { useState } from "react";
import { View } from "react-native";
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { useT } from "@/lib/i18n";
import { colors } from "@/theme/tokens";
import { Text } from "./ui";

export interface Point {
  x: number; // epoch ms
  y: number;
  y2?: number | null; // second series (e.g. diastolic)
}

/** Lightweight SVG trend chart (no charting library — keeps the bundle small for low-end phones). */
export function LineChart({ points, height = 180, band, unit }: {
  points: Point[]; height?: number; band?: { low?: number | null; high?: number | null }; unit?: string;
}) {
  const { num, date } = useT();
  const [width, setWidth] = useState(0);
  if (points.length === 0) return null;
  const sorted = [...points].sort((a, b) => a.x - b.x);
  const ys = sorted.flatMap((p) => [p.y, p.y2 ?? p.y]).concat([band?.low ?? NaN, band?.high ?? NaN].filter(Number.isFinite));
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const pad = (maxY - minY) * 0.15 || Math.abs(maxY) * 0.1 || 1;
  const lo = minY - pad;
  const hi = maxY + pad;
  const left = 36;
  const right = 10;
  const top = 10;
  const bottom = 22;
  const w = Math.max(1, width - left - right);
  const h = height - top - bottom;
  const minX = sorted[0]!.x;
  const spanX = Math.max(1, sorted[sorted.length - 1]!.x - minX);
  const sx = (x: number) => left + (sorted.length === 1 ? w / 2 : ((x - minX) / spanX) * w);
  const sy = (y: number) => top + h - ((y - lo) / (hi - lo)) * h;
  const path = (key: "y" | "y2") =>
    sorted.filter((p) => p[key] != null).map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.x).toFixed(1)},${sy(p[key]!).toFixed(1)}`).join(" ");
  const last = sorted[sorted.length - 1]!;

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessibilityRole="image"
      accessibilityLabel={`${num(last.y)}${last.y2 != null ? `/${num(last.y2)}` : ""} ${unit ?? ""}`}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          {band && (band.low != null || band.high != null) ? (
            <Rect x={left} width={w} y={sy(band.high ?? hi)} height={Math.max(0, sy(band.low ?? lo) - sy(band.high ?? hi))} fill={colors.teal[50]} />
          ) : null}
          {[lo + (hi - lo) * 0.1, (lo + hi) / 2, hi - (hi - lo) * 0.1].map((v) => (
            <Line key={v} x1={left} x2={left + w} y1={sy(v)} y2={sy(v)} stroke={colors.line} strokeWidth={1} />
          ))}
          {[lo + (hi - lo) * 0.1, hi - (hi - lo) * 0.1].map((v) => (
            <SvgText key={`l${v}`} x={left - 6} y={sy(v) + 4} fontSize={10} fill={colors.ink[500]} textAnchor="end">{num(v, 0)}</SvgText>
          ))}
          <Path d={path("y")} stroke={colors.brand[600]} strokeWidth={2.5} fill="none" strokeLinejoin="round" />
          {sorted.some((p) => p.y2 != null) ? <Path d={path("y2")} stroke={colors.teal[500]} strokeWidth={2.5} fill="none" strokeLinejoin="round" /> : null}
          {sorted.map((p) => (
            <Circle key={`a${p.x}`} cx={sx(p.x)} cy={sy(p.y)} r={3.5} fill={colors.brand[600]} />
          ))}
          {sorted.filter((p) => p.y2 != null).map((p) => (
            <Circle key={`b${p.x}`} cx={sx(p.x)} cy={sy(p.y2!)} r={3.5} fill={colors.teal[500]} />
          ))}
        </Svg>
      ) : <View style={{ height }} />}
      <View className="flex-row justify-between" style={{ paddingLeft: left }}>
        <Text variant="caption" tone="muted">{date(new Date(sorted[0]!.x).toISOString())}</Text>
        {sorted.length > 1 ? <Text variant="caption" tone="muted">{date(new Date(last.x).toISOString())}</Text> : null}
      </View>
    </View>
  );
}
