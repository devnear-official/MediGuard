import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { useState, type ComponentRef, type ReactNode, type Ref } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { type Control, Controller, type DefaultValues, type FieldValues, type Path, useForm } from "react-hook-form";
import type { z } from "zod";
import { Platform, Pressable, Switch, TextInput, View, type TextInputProps } from "react-native";
import { useT } from "@/lib/i18n";
import { colors } from "@/theme/tokens";
import { Text } from "./primitives";

/** react-hook-form + zod with correct input/output typing (inputs may be strings, outputs are parsed). */
export function useZodForm<S extends z.ZodTypeAny>(schema: S, defaultValues?: DefaultValues<z.input<S>>) {
  return useForm<z.input<S>, unknown, z.output<S>>({ resolver: zodResolver(schema), defaultValues, mode: "onTouched" });
}

// ------------------------------------------------------------------ Field shell
export function Field({ label, error, hint, optional, children }: {
  label?: string; error?: string; hint?: string; optional?: boolean; children: ReactNode;
}) {
  const { t } = useT();
  return (
    <View className="mb-4">
      {label ? (
        <Text variant="label" weight="medium" className="mb-1.5">
          {label}
          {optional ? <Text variant="caption" tone="muted">{`  (${t("common.optional")})`}</Text> : null}
        </Text>
      ) : null}
      {children}
      {error ? (
        <Text variant="caption" tone="danger" className="mt-1" accessibilityLiveRegion="polite">{t(error)}</Text>
      ) : hint ? (
        <Text variant="caption" tone="muted" className="mt-1">{hint}</Text>
      ) : null}
    </View>
  );
}

// ------------------------------------------------------------------ Input
export interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}

export function Input({ label, error, hint, optional, style, multiline, ref, ...rest }: InputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <Field label={label} error={error} hint={hint} optional={optional}>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        placeholderTextColor={colors.ink[400]}
        multiline={multiline}
        onFocus={(e) => { setFocused(true); rest.onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); rest.onBlur?.(e); }}
        className={`rounded-xl border bg-card px-4 text-[16px] text-ink-900 ${multiline ? "min-h-[96px] py-3" : "min-h-[50px]"} ${
          error ? "border-danger-600" : focused ? "border-brand-500" : "border-line"
        }`}
        style={[{ fontFamily: "HindSiliguri_400Regular", textAlignVertical: multiline ? "top" : "center" }, style]}
        {...rest}
      />
    </Field>
  );
}

/** react-hook-form bound text input. Values are strings; schemas coerce numbers. */
export function FormInput<T extends FieldValues>({ control, name, ...rest }: InputProps & { control: Control<T, any, any>; name: Path<T> }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { onChange, onBlur, value }, fieldState }) => (
        <Input
          value={value == null ? "" : String(value)}
          onChangeText={onChange}
          onBlur={onBlur}
          error={fieldState.error?.message}
          {...rest}
        />
      )}
    />
  );
}

// ------------------------------------------------------------------ Chips (single / multi select)
export interface ChipOption<V extends string | number> {
  value: V;
  label: string;
}

export function ChipGroup<V extends string | number>({ options, value, onChange, multiple, label, error, wrap = true }: {
  options: ChipOption<V>[];
  value: V | V[] | null | undefined;
  onChange: (v: V | V[]) => void;
  multiple?: boolean;
  label?: string;
  error?: string;
  wrap?: boolean;
}) {
  const selected = (v: V) => (multiple ? Array.isArray(value) && value.includes(v) : value === v);
  const toggle = (v: V) => {
    if (!multiple) return onChange(v);
    const arr = Array.isArray(value) ? value : [];
    onChange(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  };
  return (
    <Field label={label} error={error}>
      <View className={`flex-row gap-2 ${wrap ? "flex-wrap" : ""}`} accessibilityRole={multiple ? undefined : "radiogroup"}>
        {options.map((o) => {
          const on = selected(o.value);
          return (
            <Pressable
              key={String(o.value)}
              accessibilityRole={multiple ? "checkbox" : "radio"}
              accessibilityState={{ checked: on }}
              onPress={() => toggle(o.value)}
              className={`min-h-[40px] justify-center rounded-full border px-4 ${on ? "border-brand-700 bg-brand-700" : "border-line bg-card active:bg-surface"}`}
            >
              <Text variant="label" weight="medium" tone={on ? "inverse" : "default"}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </Field>
  );
}

export function FormChips<T extends FieldValues, V extends string | number>({ control, name, ...rest }: {
  control: Control<T, any, any>; name: Path<T>; options: ChipOption<V>[]; multiple?: boolean; label?: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange }, fieldState }) => (
        <ChipGroup value={value} onChange={onChange} error={fieldState.error?.message} {...rest} />
      )}
    />
  );
}

// ------------------------------------------------------------------ Toggle
export function ToggleRow({ label, description, value, onChange, disabled }: {
  label: string; description?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      onPress={() => !disabled && onChange(!value)}
      className="min-h-[56px] flex-row items-center py-2"
    >
      <View className="flex-1 pr-3">
        <Text variant="label" weight="medium">{label}</Text>
        {description ? <Text variant="caption" tone="muted">{description}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: colors.brand[500], false: colors.line }}
        thumbColor={Platform.OS === "android" ? (value ? colors.brand[700] : "#fff") : undefined}
      />
    </Pressable>
  );
}

// ------------------------------------------------------------------ Date / time
const pad = (n: number) => String(n).padStart(2, "0");
export const toIsoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayIso = () => toIsoDate(new Date());

export function DateField({ label, value, onChange, error, optional, maximumDate, minimumDate, mode = "date" }: {
  label?: string; value?: string | null; onChange: (v: string | undefined) => void; error?: string; optional?: boolean;
  maximumDate?: Date; minimumDate?: Date; mode?: "date" | "time";
}) {
  const { t, date, time } = useT();
  const [open, setOpen] = useState(false);
  const current = value
    ? mode === "date" ? new Date(`${value}T00:00:00`) : new Date(`2000-01-01T${value}:00`)
    : new Date();
  const onPick = (e: DateTimePickerEvent, d?: Date) => {
    setOpen(Platform.OS === "ios");
    if (e.type === "set" && d) onChange(mode === "date" ? toIsoDate(d) : `${pad(d.getHours())}:${pad(d.getMinutes())}`);
  };
  return (
    <Field label={label} error={error} optional={optional}>
      <View className="flex-row items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={() => setOpen(true)}
          className={`min-h-[50px] flex-1 justify-center rounded-xl border bg-card px-4 ${error ? "border-danger-600" : "border-line"}`}
        >
          <Text tone={value ? "default" : "muted"}>{value ? (mode === "date" ? date(value) : time(value)) : mode === "date" ? "—/—/——" : "--:--"}</Text>
        </Pressable>
        {optional && value ? (
          <Pressable accessibilityRole="button" onPress={() => onChange(undefined)} className="min-h-[44px] justify-center px-2">
            <Text variant="label" tone="muted">{t("common.close")}</Text>
          </Pressable>
        ) : null}
      </View>
      {open ? (
        <DateTimePicker value={current} mode={mode} onChange={onPick} maximumDate={maximumDate} minimumDate={minimumDate} is24Hour={false} />
      ) : null}
    </Field>
  );
}

export function FormDate<T extends FieldValues>({ control, name, ...rest }: {
  control: Control<T, any, any>; name: Path<T>; label?: string; optional?: boolean; maximumDate?: Date; minimumDate?: Date; mode?: "date" | "time";
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange }, fieldState }) => (
        <DateField value={value} onChange={onChange} error={fieldState.error?.message} {...rest} />
      )}
    />
  );
}

export function FormToggle<T extends FieldValues>({ control, name, label, description }: {
  control: Control<T, any, any>; name: Path<T>; label: string; description?: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange }, fieldState }) => (
        <View>
          <ToggleRow label={label} description={description} value={!!value} onChange={onChange} />
          {fieldState.error?.message ? <FieldError message={fieldState.error.message} /> : null}
        </View>
      )}
    />
  );
}

function FieldError({ message }: { message: string }) {
  const { t } = useT();
  return <Text variant="caption" tone="danger">{t(message)}</Text>;
}
