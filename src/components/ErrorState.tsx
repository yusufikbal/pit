import { Button } from "./Section";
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
  AUTH_REQUIRED: {
    title: "Signed out",
    hint: "Your session has ended. Sign in again to continue.",
  },
  CLAIMS_NOT_AVAILABLE: {
    title: "Claims not available",
    hint: "The EPO full-text service has no claims for this publication.",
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
    <div role="alert" className="mx-auto max-w-xl text-center pit-fade-up">
      <h2 className="text-[32px] leading-tight font-medium tracking-[-0.01em] text-ink">{copy.title}</h2>
      {error.code !== "CREDENTIALS_MISSING" && <p className="mt-4 text-[15px] text-ink/80">{error.message}</p>}
      <p className="mt-3 text-[15px] text-mute">{copy.hint}</p>
      {error.retryAfterSeconds ? (
        <p className="mt-2 text-[14px] text-mute">You can try again in about {error.retryAfterSeconds} seconds.</p>
      ) : null}
      {(offerManual || offerDemo || (retryable && onRetry)) && (
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {offerManual && <Button onClick={onManual}>Enter dates manually</Button>}
          {offerDemo && (
            <Button variant="secondary" onClick={onDemo}>
              View demo data
            </Button>
          )}
          {retryable && onRetry && (
            <Button variant="secondary" onClick={onRetry}>
              Try again
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
