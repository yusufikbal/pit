import type { Metadata } from "next";
import { BatchPage } from "@/components/BatchPage";

export const metadata: Metadata = { title: "Batch lookup — PIT", robots: { index: false, follow: false } };

export default function Page() {
  return <BatchPage />;
}
