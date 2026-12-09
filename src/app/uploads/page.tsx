import type { Metadata } from "next";
import { UploadsPage } from "@/components/UploadsPage";

export const metadata: Metadata = { title: "Uploads — PIT", robots: { index: false, follow: false } };

export default function Page() {
  return <UploadsPage />;
}
