import type { RecordType } from "@medibox/shared";
import type { IconName } from "@/components/ui";

export const RECORD_ICON: Record<RecordType, IconName> = {
  prescription: "document-text",
  lab_report: "flask",
  imaging: "scan-circle",
  discharge_summary: "exit",
  vaccination: "shield-checkmark",
  invoice: "receipt",
  other: "document",
};
