import type { Metadata } from "next";
import { HablaShell } from "./shell";

export const metadata: Metadata = {
  title: "Habla — Spanish coach",
  description: "Ten minutes a day of real conversation practice.",
  appleWebApp: { capable: true, title: "Habla" },
};

export default function HablaLayout({ children }: { children: React.ReactNode }) {
  return <HablaShell>{children}</HablaShell>;
}
