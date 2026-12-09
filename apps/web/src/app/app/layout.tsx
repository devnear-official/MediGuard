import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { Providers } from "@/lib/hooks";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Providers>
      <AppShell>{children}</AppShell>
    </Providers>
  );
}
