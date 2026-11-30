import { AlertCircle, Clock, KeyRound, SearchX, ServerCrash, Hash } from "lucide-react";
import type { ApiErrorBody, ApiErrorCode } from "@/lib/types";

const COPY: Record<ApiErrorCode, { title: string; hint: string; Icon: typeof AlertCircle }> = {
  INVALID_PATENT_NUMBER: {
    title: "Invalid patent number",
    hint: "Use an EP publication number, e.g. EP3689365B1, EP3689365 or EP 3689365 B1.",
    Icon: Hash,
  },
  PATENT_NOT_FOUND: {
    title: "Patent not found",
    hint: "Check the number. PIT covers EP publications recorded in the European Patent Register.",
    Icon: SearchX,
  },
  EPO_API_UNAVAILABLE: {
    title: "EPO service unavailable",
    hint: "The EPO Open Patent Services could not be reached or returned an error. Please try again later.",
    Icon: ServerCrash,
  },
  TIMEOUT: {
    title: "EPO service did not respond",
    hint: "The request to the EPO timed out. Please try again.",
    Icon: Clock,
  },
  RATE_LIMIT_EXCEEDED: {
    title: "Usage limit reached",
    hint: "The EPO fair-use limit for this service has been reached. Please wait before searching again.",
    Icon: Clock,
  },
  AUTHENTICATION_ERROR: {
    title: "Authentication error",
    hint: "The server could not authenticate with EPO OPS. Check the configured EPO credentials.",
    Icon: KeyRound,
  },
  CREDENTIALS_MISSING: {
    title: "EPO credentials not configured",
    hint: "Set EPO_CONSUMER_KEY and EPO_CONSUMER_SECRET on the server (see README).",
    Icon: KeyRound,
  },
  INTERNAL_ERROR: {
    title: "Something went wrong",
    hint: "An unexpected error occurred. Please try again.",
    Icon: AlertCircle,
  },
};

export function ErrorState({ error, onRetry }: { error: ApiErrorBody; onRetry?: () => void }) {
  const copy = COPY[error.code] ?? COPY.INTERNAL_ERROR;
  const retryable = ["EPO_API_UNAVAILABLE", "TIMEOUT", "RATE_LIMIT_EXCEEDED", "INTERNAL_ERROR"].includes(error.code);
  return (
    <div role="alert" className="mx-auto mt-10 max-w-xl rounded-lg border border-line px-6 py-6 pit-fade-up">
      <div className="flex items-start gap-3">
        <copy.Icon className="mt-0.5 size-5 shrink-0 text-slate-500" aria-hidden />
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-navy">{copy.title}</h2>
          <p className="mt-1 text-[14px] text-slate-700">{error.message}</p>
          <p className="mt-2 text-[13px] text-slate-500">{copy.hint}</p>
          {error.retryAfterSeconds ? (
            <p className="mt-2 text-[13px] text-slate-500">Retry after approx. {error.retryAfterSeconds} s.</p>
          ) : null}
          <p className="mt-3 text-[12px] text-slate-400">No data is shown because none could be verified from the EPO.</p>
          {retryable && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 rounded-md border border-line px-3 py-1.5 text-[13px] font-medium text-navy hover:bg-surface"
            >
              Try again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
