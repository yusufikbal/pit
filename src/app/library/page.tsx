import type { Metadata } from "next";
import { PatentLibraryPage } from "@/components/PatentLibraryPage";

export const metadata: Metadata = { title: "Patent library — PIT", robots: { index: false, follow: false } };

export default function Page() {
  return <PatentLibraryPage />;
}
