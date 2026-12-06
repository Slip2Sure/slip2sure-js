/**
 * Slip2Sure error codes, as returned in a response's `result` field.
 *
 * Documented at https://app.slip2sure.com/user/api/docs/errorcode
 *
 * `CREDIT_INSUFFIENCT` keeps the misspelling the API actually sends.
 */
export const ErrorCode = {
    INVALID_HEADER: "INVALID_HEADER",
    UNAUTHORIZED: "UNAUTHORIZED",
    IP_NOT_ALLOWED: "IP_NOT_ALLOWED",
    VALIDATE_ERROR: "VALIDATE_ERROR",
    APPLICATION_LOCKED: "APPLICATION_LOCKED",
    CREDIT_INSUFFIENCT: "CREDIT_INSUFFIENCT",
    FILE_REQUIRED: "FILE_REQUIRED",
    FILE_TOO_LARGE: "FILE_TOO_LARGE",
    FILE_NOT_SUPPORTED: "FILE_NOT_SUPPORTED",
    SLIP_NOT_EXIST: "SLIP_NOT_EXIST",
    /** Auto-detect: the QR code is neither a bank slip nor a TrueMoney slip. */
    SLIP_INVALID: "SLIP_INVALID",
    SLIP_QRCODE_NOT_EXIST: "SLIP_QRCODE_NOT_EXIST",
    SLIP_BBL_PENDING: "SLIP_BBL_PENDING",
    TRANSACTION_NOT_EXIST: "TRANSACTION_NOT_EXIST",
    SERVER_ERROR: "SERVER_ERROR",
    SERVICE_ERROR: "SERVICE_ERROR",
    SERVICE_TIMEOUT: "SERVICE_TIMEOUT",
    UNKNOWN_ERROR: "UNKNOWN_ERROR",
} as const;

/** A known Slip2Sure error code. */
export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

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

    constructor(result: string, message: string, statusCode?: number) {
        super(`[${result}] ${message}`);
        this.name = "Slip2SureError";
        this.code = result;
        this.statusCode = statusCode;
        this.serverMessage = message;
        this.errorCode = result;
        this.errorMessage = message;

        // Without this, `instanceof` fails whenever the class is downlevelled
        // past native classes, because extending a built-in loses the chain.
        Object.setPrototypeOf(this, new.target.prototype);
    }

    /** Whether this error carries the given code. */
    is(code: string): boolean {
        return this.code === code;
    }
}

/**
 * Builds an error from a response body.
 *
 * Falls back to `UNKNOWN_ERROR` with an excerpt of the body when it is not the
 * expected JSON envelope, which is what a proxy serving an HTML error page
 * returns.
 */
export function errorFromBody(raw: string, statusCode: number): Slip2SureError {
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
    return new Slip2SureError(body.result, message, statusCode);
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
