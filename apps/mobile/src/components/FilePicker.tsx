import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Image, View } from "react-native";
import { useT } from "@/lib/i18n";
import { pickImage, PickError, pickPdf, type PickedFile } from "@/lib/upload";
import { colors } from "@/theme/tokens";
import { Button, IconButton, Notice, Text } from "./ui";

/** Camera / gallery / PDF picker with preview and friendly errors. Images are compressed before upload. */
export function FilePicker({ value, onChange, pdf = true }: { value: PickedFile | null; onChange: (f: PickedFile | null) => void; pdf?: boolean }) {
  const { t } = useT();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<PickedFile | null>) => {
    setError(null);
    setBusy(true);
    try {
      const f = await fn();
      if (f) onChange(f);
    } catch (e) {
      const code = e instanceof PickError ? e.code : "x";
      setError(t(code === "permission" ? "errors.permissionCamera" : code === "size" ? "errors.fileTooLarge" : code === "type" ? "errors.fileType" : "errors.generic"));
    } finally {
      setBusy(false);
    }
  };

  if (value) {
    return (
      <View className="mb-4 flex-row items-center rounded-2xl border border-line bg-card p-3">
        {value.mimeType.startsWith("image/") ? (
          <Image source={{ uri: value.uri }} className="h-16 w-16 rounded-xl" accessibilityIgnoresInvertColors />
        ) : (
          <View className="h-16 w-16 items-center justify-center rounded-xl bg-danger-50">
            <Ionicons name="document-attach" size={28} color={colors.danger[600]} />
          </View>
        )}
        <View className="ml-3 flex-1">
          <Text variant="label" weight="semibold" numberOfLines={1}>{value.name}</Text>
          <Text variant="caption" tone="muted">{(value.size / 1024).toFixed(0)} KB</Text>
        </View>
        <IconButton icon="close-circle" label={t("common.delete")} onPress={() => onChange(null)} />
      </View>
    );
  }

  return (
    <View className="mb-4">
      {error ? <View className="mb-2"><Notice tone="danger">{error}</Notice></View> : null}
      <View className="flex-row gap-2">
        <Button title={t("records.takePhoto")} icon="camera-outline" className="flex-1" loading={busy} onPress={() => run(() => pickImage("camera"))} />
        <Button title={t("records.chooseImage")} icon="images-outline" variant="secondary" className="flex-1" disabled={busy} onPress={() => run(() => pickImage("library"))} />
      </View>
      {pdf ? <Button title={t("records.choosePdf")} icon="document-outline" variant="outline" className="mt-2" disabled={busy} onPress={() => run(pickPdf)} /> : null}
    </View>
  );
}
