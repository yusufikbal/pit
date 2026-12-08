import type { Metadata } from "next";
import { LoginForm } from "@/components/LoginForm";
import { authConfigProblems } from "@/lib/auth/config";

export const metadata: Metadata = {
  title: "Sign in — PIT",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default function LoginPage() {
  return <LoginForm problems={authConfigProblems()} />;
}
