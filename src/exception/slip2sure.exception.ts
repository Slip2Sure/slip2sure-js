/**
 * Slip2Sure error codes, as returned in a response's `result` field.
 *
 * Documented at https://docs.slip2sure.com/error-codes
 *
 * The names follow API version `2026-12-08`, which this SDK requests. The
 * `2025-02-07` names (`SLIP_BBL_PENDING`, `CREDIT_INSUFFIENCT`) stay for
 * clients pinned to that version; {@link Slip2SureError.is} treats each old
 * name and its new one as the same code.
 */
export const ErrorCode = {
    INVALID_HEADER: "INVALID_HEADER",
    UNAUTHORIZED: "UNAUTHORIZED",
    IP_NOT_ALLOWED: "IP_NOT_ALLOWED",
    VALIDATE_ERROR: "VALIDATE_ERROR",
    APPLICATION_LOCKED: "APPLICATION_LOCKED",
    APPLICATION_NOT_EXIST: "APPLICATION_NOT_EXIST",
    /**
     * A post-paid Partner account is suspended for an overdue invoice. Every
     * application of the account gets this, uncharged, until it is paid.
     */
    ACCOUNT_SUSPENDED: "ACCOUNT_SUSPENDED",
    PARAMETER_ERROR: "PARAMETER_ERROR",
    CREDIT_INSUFFICIENT: "CREDIT_INSUFFICIENT",
    /** @deprecated API version `2025-02-07` name of {@link ErrorCode.CREDIT_INSUFFICIENT}. */
    CREDIT_INSUFFIENCT: "CREDIT_INSUFFIENCT",
    /** A post-paid Partner account has used up its credit limit. Not charged. */
    CREDIT_LIMIT_REACHED: "CREDIT_LIMIT_REACHED",
    FILE_REQUIRED: "FILE_REQUIRED",
    FILE_TOO_LARGE: "FILE_TOO_LARGE",
    FILE_NOT_SUPPORTED: "FILE_NOT_SUPPORTED",
    SLIP_NOT_EXIST: "SLIP_NOT_EXIST",
    /** Auto-detect: the QR code is neither a bank slip nor a TrueMoney slip. */
    SLIP_INVALID: "SLIP_INVALID",
    SLIP_QRCODE_NOT_EXIST: "SLIP_QRCODE_NOT_EXIST",
    /**
     * The bank or TrueMoney has not confirmed the transfer yet. Retry the same
     * slip after {@link Slip2SureError.retryAfter} seconds; the SDK does not.
     */
    SLIP_PENDING: "SLIP_PENDING",
    /** @deprecated API version `2025-02-07` name of {@link ErrorCode.SLIP_PENDING}. */
    SLIP_BBL_PENDING: "SLIP_BBL_PENDING",
    TRANSACTION_NOT_EXIST: "TRANSACTION_NOT_EXIST",
    /** QR CLONE: no QR code was found in the image. */
    QR_NOT_FOUND: "QR_NOT_FOUND",
    /** QR CLONE: the QR code is not a Thai QR Payment (PromptPay) code. */
    QR_NOT_THAI_PAYMENT: "QR_NOT_THAI_PAYMENT",
    /** QR CLONE: the shop's QR code already has an amount in it. */
    QR_AMOUNT_LOCKED: "QR_AMOUNT_LOCKED",
    /** QR CLONE: the QR code's CRC does not match; it is damaged or was edited. */
    QR_CRC_INVALID: "QR_CRC_INVALID",
    /**
     * The account's free QR codes for today are used up. `details` has
     * `limit` and `reset_at` (midnight, Thai time); topping up lifts the cap.
     */
    QR_FREE_LIMIT_REACHED: "QR_FREE_LIMIT_REACHED",
    /** `disableQrLink`: no link with this ID belongs to the application. */
    QR_NOT_EXIST: "QR_NOT_EXIST",
    /**
     * Too many QR requests this minute. The SDK retries after
     * {@link Slip2SureError.retryAfter} seconds; this arrives once retries run out.
     */
    RATE_LIMITED: "RATE_LIMITED",
    SERVER_ERROR: "SERVER_ERROR",
    SERVICE_ERROR: "SERVICE_ERROR",
    SERVICE_TIMEOUT: "SERVICE_TIMEOUT",
    UNKNOWN_ERROR: "UNKNOWN_ERROR",
} as const;

/** A known Slip2Sure error code. */
export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

/** Codes renamed between API versions: old name → current name. */
const RENAMED: Record<string, string> = {
    [ErrorCode.SLIP_BBL_PENDING]: ErrorCode.SLIP_PENDING,
    [ErrorCode.CREDIT_INSUFFIENCT]: ErrorCode.CREDIT_INSUFFICIENT,
};

/** The current name of a code, whichever API version sent it. */
export function canonicalCode(code: string): string {
    return RENAMED[code] ?? code;
}

/** What else the response carried, besides `result` and `message`. */
export interface ErrorResponseInfo {
    /** Every other field of the error body (`retry_after`, `checks_left`, ...). */
    details?: Record<string, unknown>;
    /** The `Retry-After` response header, used when the body has no `retry_after`. */
    retryAfterHeader?: string | null;
    /** The `x-api-version` response header. */
    apiVersion?: string | null;
}

/**
 * An error returned by the Slip2Sure API.
 *
 * `code` is left as a plain string rather than narrowed to
 * {@link ErrorCodeValue} so a code introduced after this release still arrives
 * intact instead of being coerced to `UNKNOWN_ERROR`.
 */
export default class Slip2SureError extends Error {
    /** The API error code, from the response's `result` field. */
    readonly code: string;
    /** The HTTP status code, or `undefined` for a client-side failure. */
    readonly statusCode?: number;

    /** @deprecated Use {@link code}. */
    readonly errorCode: string;
    /** @deprecated Use {@link serverMessage}. */
    readonly errorMessage: string;
    /** The raw message from the API, without the `[CODE]` prefix. */
    readonly serverMessage: string;
    /**
     * Every other field of the error body. For `SLIP_PENDING`: `charged`,
     * `retry_after`, `next_check_at`, `checks_left` and, for bank slips,
     * `bank_code`.
     */
    readonly details: Record<string, unknown>;
    /**
     * Seconds to wait before retrying, from the body's `retry_after` or the
     * `Retry-After` header; `undefined` when the API gave neither.
     */
    readonly retryAfter?: number;
    /** The API version that answered (`x-api-version` response header). */
    readonly apiVersion?: string;

    constructor(result: string, message: string, statusCode?: number, info: ErrorResponseInfo = {}) {
        super(`[${result}] ${message}`);
        this.name = "Slip2SureError";
        this.code = result;
        this.statusCode = statusCode;
        this.serverMessage = message;
        this.errorCode = result;
        this.errorMessage = message;
        this.details = info.details ?? {};
        this.retryAfter = retryAfterSeconds(this.details.retry_after, info.retryAfterHeader);
        this.apiVersion = info.apiVersion ?? undefined;

        // Without this, `instanceof` fails whenever the class is downlevelled
        // past native classes, because extending a built-in loses the chain.
        Object.setPrototypeOf(this, new.target.prototype);
    }

    /**
     * Whether this error carries the given code. A code renamed between API
     * versions matches under either name, so `is(ErrorCode.SLIP_PENDING)` and
     * `is(ErrorCode.SLIP_BBL_PENDING)` agree.
     */
    is(code: string): boolean {
        return canonicalCode(this.code) === canonicalCode(code);
    }

    /** Whether the bank or TrueMoney has not confirmed the slip yet (retry later). */
    isPending(): boolean {
        return this.is(ErrorCode.SLIP_PENDING);
    }
}

function retryAfterSeconds(body: unknown, header: string | null | undefined): number | undefined {
    if (typeof body === "number" && Number.isFinite(body) && body >= 0) return body;
    if (header && /^\d+$/.test(header.trim())) return Number(header.trim());
    return undefined;
}

/**
 * Builds an error from a response body.
 *
 * Falls back to `UNKNOWN_ERROR` with an excerpt of the body when it is not the
 * expected JSON envelope, which is what a proxy serving an HTML error page
 * returns.
 */
export function errorFromBody(
    raw: string,
    statusCode: number,
    headers?: { get(name: string): string | null },
): Slip2SureError {
    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return new Slip2SureError(
            ErrorCode.UNKNOWN_ERROR,
            bodyExcerpt(raw, statusCode),
            statusCode,
        );
    }

    const body = parsed as { result?: unknown; message?: unknown } | null;
    if (!body || typeof body.result !== "string" || body.result === "") {
        return new Slip2SureError(
            ErrorCode.UNKNOWN_ERROR,
            bodyExcerpt(raw, statusCode),
            statusCode,
        );
    }

    const message = typeof body.message === "string" ? body.message : "";
    const { result, message: _message, ...details } = body as Record<string, unknown>;
    return new Slip2SureError(body.result, message, statusCode, {
        details,
        retryAfterHeader: headers?.get("Retry-After"),
        apiVersion: headers?.get("x-api-version"),
    });
}

/** Describes a body that is not a Slip2Sure envelope, keeping an excerpt. */
export function bodyExcerpt(raw: string, statusCode: number): string {
    const excerpt = raw.trim();
    if (excerpt === "") return `HTTP ${statusCode} with empty body`;
    const max = 200;
    return `HTTP ${statusCode}: ${
        excerpt.length > max ? `${excerpt.slice(0, max)}...` : excerpt
    }`;
}
