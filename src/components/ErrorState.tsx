import { TextButton } from "./Section";
import type { ApiErrorBody, ApiErrorCode } from "@/lib/types";

const COPY: Record<ApiErrorCode, { title: string; hint: string }> = {
  INVALID_PATENT_NUMBER: {
    title: "Invalid patent number",
    hint: "Use an EP publication number, e.g. EP3689365B1, EP3689365 or EP 3689365 B1.",
  },
  PATENT_NOT_FOUND: {
    title: "Patent not found",
    hint: "Check the number. PIT covers EP publications recorded in the European Patent Register.",
  },
  EPO_API_UNAVAILABLE: {
    title: "EPO service unavailable",
    hint: "The EPO Open Patent Services could not be reached or returned an error. Please try again later.",
  },
  TIMEOUT: {
    title: "EPO service did not respond",
    hint: "The request to the EPO timed out. Please try again.",
  },
  RATE_LIMIT_EXCEEDED: {
    title: "Usage limit reached",
    hint: "The EPO fair-use limit for this service has been reached. Please wait before searching again.",
  },
  AUTHENTICATION_ERROR: {
    title: "Authentication error",
    hint: "The server could not authenticate with EPO OPS. Check the configured EPO credentials.",
  },
  CREDENTIALS_MISSING: {
    title: "Live data is not available yet",
    hint: "The connection to the EPO has not been set up on this server. Until it is, you can enter the dates manually or look at the demo data.",
  },
  NOT_IN_DEMO: {
    title: "Not in demo data",
    hint: "Demo mode only contains the sample patents listed on the start page. Switch to Live mode for real Register data.",
  },
  DEMO_DISABLED: {
    title: "Demo mode disabled",
    hint: "Demo mode has been switched off on this server.",
  },
  INTERNAL_ERROR: {
    title: "Something went wrong",
    hint: "An unexpected error occurred. Please try again.",
  },
};

export function ErrorState({
  error,
  onRetry,
  onManual,
  onDemo,
}: {
  error: ApiErrorBody;
  onRetry?: () => void;
  onManual?: () => void;
  onDemo?: () => void;
}) {
  const copy = COPY[error.code] ?? COPY.INTERNAL_ERROR;
  const retryable = ["EPO_API_UNAVAILABLE", "TIMEOUT", "RATE_LIMIT_EXCEEDED", "INTERNAL_ERROR"].includes(error.code);
  const offerManual = onManual && error.code !== "INVALID_PATENT_NUMBER";
  const offerDemo = onDemo && ["CREDENTIALS_MISSING", "AUTHENTICATION_ERROR", "EPO_API_UNAVAILABLE"].includes(error.code);
  return (
    <div role="alert" className="mx-auto mt-6 max-w-2xl border-l-[3px] border-stone-400 py-1 pl-5 pit-fade-up">
      <h2 className="font-serif text-[22px] font-semibold text-navy">{copy.title}</h2>
      {error.code !== "CREDENTIALS_MISSING" && <p className="mt-2 text-[15px] text-stone-700">{error.message}</p>}
      <p className="mt-1 text-[14px] text-stone-500">{copy.hint}</p>
      {error.retryAfterSeconds ? (
        <p className="mt-1 text-[14px] text-stone-500">You can try again in about {error.retryAfterSeconds} seconds.</p>
      ) : null}
      {(offerManual || offerDemo || (retryable && onRetry)) && (
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
          {offerManual && (
            <button
              type="button"
              onClick={onManual}
              className="rounded-sm bg-orange px-5 py-2.5 text-[13.5px] font-semibold text-white hover:bg-orange-strong"
            >
              Enter dates manually
            </button>
          )}
          {offerDemo && <TextButton onClick={onDemo!}>Switch to demo data</TextButton>}
          {retryable && onRetry && <TextButton onClick={onRetry}>Try again</TextButton>}
        </div>
      )}
      {offerManual && (
        <p className="mt-4 text-[13px] text-stone-500">
          With manual entry you type in the procedural dates and PIT calculates the opposition and appeal time limits.
        </p>
      )}
    </div>
  );
}
