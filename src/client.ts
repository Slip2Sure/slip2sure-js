import Slip2SureError, { ErrorCode, errorFromBody, bodyExcerpt } from "./exception/slip2sure.exception.js";
import { detectImage, toBytes, type ImageInput } from "./internal/image.js";
import { ISlip2SureTruemoney } from "./interface/response/truemoney.interface.js";
import { ISlip2SureBankslip } from "./interface/response/bankslip.interface.js";
import { ISlip2SureSlip } from "./interface/response/slip.interface.js";
import {
    ISlip2SureTransactionList,
    ITransactionListParams,
} from "./interface/response/transaction.interface.js";
import { ISlip2SureUserCredit } from "./interface/response/user.interface.js";
import {
    ISlip2SureApiKey,
    ISlip2SureApplication,
    ISlip2SureApplicationInput,
} from "./interface/response/application.interface.js";
import {
    IQrGenerateInput,
    ISlip2SureQr,
    ISlip2SureQrDisabled,
    ISlip2SureQrPng,
} from "./interface/response/qr.interface.js";
import { IValidateInput } from "./interface/validate.interface.js";

/** This SDK's version, reported in the User-Agent header. */
export const VERSION = "2.4.0";

/**
 * The API version this SDK is written for, sent as `x-api-version` on every
 * request. https://docs.slip2sure.com/api-versions
 */
export const API_VERSION = "2026-12-08";

/** Defaults applied to any option left unset. */
export const DEFAULT_BASE_URL = "https://api.slip2sure.com/api/v0";
export const DEFAULT_TIMEOUT = 30_000;
export const DEFAULT_MAX_RETRIES = 2;
export const DEFAULT_RETRY_BACKOFF = 500;

/** Caps exponential growth so a retry chain cannot stall a call indefinitely. */
const MAX_RETRY_BACKOFF = 10_000;

/**
 * Statuses worth retrying.
 *
 * Verification costs credits, so 500 is deliberately excluded: the request may
 * have been processed and billed before failing, and retrying it could bill
 * the caller twice. The statuses here all mean the request did not reach or
 * complete processing.
 */
const RETRYABLE_STATUS = new Set([408, 429, 502, 503, 504]);

/**
 * The retryable statuses that can also mean the API did the work and only its
 * answer was lost on the way back.
 */
const LOST_ANSWER_STATUS = new Set([408, 502, 504]);

/** Which credential a request authenticates with. */
type AuthMode = "api-key" | "user-token";

const MANAGEMENT_PATH = "/management/application";
const QR_PATH = "/qr/v1";

/**
 * The `data:image/png;base64,` preamble browsers prepend, which the API does
 * not accept.
 */
const DATA_URL_PREFIX = /^data:[^;,]*(;[^;,]*)*,/;

/** Request bodies this SDK sends. */
export type Slip2SureBody = FormData | string;

/** The subset of `fetch` this SDK relies on, so any shim can be injected. */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** Client-wide configuration. */
export interface Slip2SureOptions {
    /**
     * The User API Token, sent as an `Authorization` bearer token. Required
     * by the credit and application management endpoints, which the
     * Application API Key cannot authenticate.
     */
    userApiToken?: string;
    /** Override the API root, for staging or for a local mock. */
    baseUrl?: string;
    /**
     * Milliseconds bounding one whole call including retries. Pass 0 or a
     * negative number to disable.
     */
    timeout?: number;
    /** How many times a failed request is retried. */
    maxRetries?: number;
    /** Base delay in milliseconds for exponential backoff. */
    retryBackoff?: number;
    /** A `fetch` implementation to use instead of the global one. */
    fetch?: FetchLike;
    /**
     * The API version to request (`x-api-version`). Defaults to
     * {@link API_VERSION}; pass `"2025-02-07"` to keep the old error names.
     */
    apiVersion?: string;
}

/** Describes one API call. */
interface RequestSpec {
    method: string;
    path: string;
    query?: URLSearchParams;
    contentType?: string;
    /**
     * Builds the request body. A factory rather than a value so each retry
     * sends a fresh body; a consumed one cannot be replayed.
     */
    body?: () => Slip2SureBody;
    auth?: AuthMode;
    /**
     * Gates automatic retries. Left off for calls whose side effect must not
     * happen twice, such as creating an application or rotating a key.
     */
    retryable?: boolean;
    /**
     * Narrows `retryable` to failures where the request was certainly not
     * processed, for calls whose answer changes when they are repeated.
     */
    noRetryIfLost?: boolean;
    /** Permits a success response with no body, as DELETE returns on 204. */
    allowEmptyBody?: boolean;
    /** Returns a success body as bytes rather than parsing it as JSON. */
    binary?: boolean;
}

/** A successful response: its parsed body and its headers. */
interface Sent<T> {
    data: T;
    headers: Headers;
}

/** Per-call configuration. */
export interface RequestOptions {
    /** Aborts the call, including any pending retry. */
    signal?: AbortSignal;
    /** Overrides the client's timeout for this call only. */
    timeout?: number;
}

/** Per-call configuration of the methods that verify a slip. */
export interface VerifyOptions extends RequestOptions {
    /**
     * Conditions to compare with the slip; the outcome is in
     * `validate_result`. https://docs.slip2sure.com/validate
     */
    validate?: IValidateInput;
}

/** Per-call configuration of `scanTruemoneySlip` and the auto-detect `scanSlip*` methods. */
export interface SlipScanOptions extends VerifyOptions {
    /**
     * TrueMoney slips only: whether the API reads the sender's and
     * recipient's names off the image (`account_from_name` /
     * `account_to_name`). The API defaults to `true`; pass `false` when the
     * names are not needed, for a faster answer. Bank slips ignore it, and
     * `scanSlipByPayload` has no image to read them from.
     */
    includeNames?: boolean;
}

/**
 * Client for the Slip2Sure slip verification API.
 *
 * ```ts
 * const client = new Slip2SureAPI("YOUR_API_KEY");
 * const result = await client.scanBankSlipByPayload("YOUR_QR_CODE");
 * ```
 */
export default class Slip2SureAPI {
    private readonly apiKey: string;
    private readonly userApiToken: string;
    private readonly baseUrl: string;
    private readonly timeout: number;
    private readonly maxRetries: number;
    private readonly retryBackoff: number;
    private readonly fetchImpl: FetchLike;
    private readonly apiVersion: string;

    constructor(apiKey: string, options: Slip2SureOptions = {}) {
        this.apiKey = apiKey;
        this.userApiToken = options.userApiToken ?? "";
        this.apiVersion = options.apiVersion ?? API_VERSION;
        this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
        this.timeout = options.timeout ?? DEFAULT_TIMEOUT;
        this.maxRetries = Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES);
        this.retryBackoff =
            options.retryBackoff && options.retryBackoff > 0
                ? options.retryBackoff
                : DEFAULT_RETRY_BACKOFF;

        const fetchImpl = options.fetch ?? (globalThis.fetch as FetchLike | undefined);
        if (!fetchImpl) {
            throw new Error(
                "No fetch implementation available. Use Node 18+ or pass options.fetch.",
            );
        }
        this.fetchImpl = fetchImpl;
    }

    // --- Slip verification -------------------------------------------

    /**
     * Verifies a TrueMoney Wallet slip image against the v3 endpoint, which
     * also returns the slip's payload and both parties' names.
     *
     * The image must be PNG or JPEG; its format is detected from its contents,
     * not from a filename.
     */
    async scanTruemoneySlip(
        image: ImageInput,
        options: SlipScanOptions = {},
    ): Promise<ISlip2SureTruemoney> {
        return this.scanImage("/truemoney/v3/verifyByFile", image, options);
    }

    /**
     * Verifies a TrueMoney Wallet slip image against the v1 endpoint.
     *
     * @deprecated Use {@link scanTruemoneySlip}, which calls v3. v1 omits
     * `payload`, `account_from_name` and `account_to_name`.
     */
    async scanTruemoneySlipV1(
        image: ImageInput,
        options: RequestOptions = {},
    ): Promise<ISlip2SureTruemoney> {
        return this.scanImage("/truemoney/v1/verify", image, options);
    }

    /** Verifies a bank slip from the payload encoded in its QR code. */
    async scanBankSlipByPayload(
        payload: string,
        options: VerifyOptions = {},
    ): Promise<ISlip2SureBankslip> {
        if (!payload) {
            throw new Slip2SureError(ErrorCode.VALIDATE_ERROR, "payload is empty");
        }
        return this.scanPayload("/bank/v0/verifyByPayload", payload, options);
    }

    /**
     * Verifies a bank slip from its image, for when the QR code has not been
     * decoded yet.
     *
     * The image must be PNG or JPEG.
     */
    async scanBankSlipByFile(
        image: ImageInput,
        options: VerifyOptions = {},
    ): Promise<ISlip2SureBankslip> {
        return this.scanImage("/bank/v0/verifyByFile", image, options);
    }

    /**
     * Verifies a bank slip from a base64 encoded image.
     *
     * A `data:image/png;base64,` prefix is stripped if present, since the API
     * expects the bare encoding.
     */
    async scanBankSlipByBase64(
        encoded: string,
        options: VerifyOptions = {},
    ): Promise<ISlip2SureBankslip> {
        const payload = encoded.trim().replace(DATA_URL_PREFIX, "").trim();
        if (!payload) {
            throw new Slip2SureError(
                ErrorCode.VALIDATE_ERROR,
                "base64 image is empty",
            );
        }
        return this.scanPayload("/bank/v0/verifyByBase64", payload, options);
    }

    /**
     * Verifies a bank slip by base64 encoding `image` for the caller.
     *
     * Prefer {@link scanBankSlipByFile}, which uploads the bytes directly and
     * avoids the roughly one third size increase of base64. This exists for
     * callers whose infrastructure cannot send multipart bodies.
     */
    async scanBankSlipByImage(
        image: ImageInput,
        options: VerifyOptions = {},
    ): Promise<ISlip2SureBankslip> {
        const bytes = this.validateImage(image);
        return this.scanBankSlipByBase64(encodeBase64(bytes), options);
    }

    // --- Auto-detect slip ---------------------------------------------
    //
    // The API reads the slip's QR code and decides whether it is a bank slip
    // or a TrueMoney Wallet slip, billing the credit for whichever it is.
    // Check `kind` on the result to narrow `info`.

    /** Verifies a bank or TrueMoney slip from the payload encoded in its QR code. */
    async scanSlipByPayload(
        payload: string,
        options: VerifyOptions = {},
    ): Promise<ISlip2SureSlip> {
        if (!payload) {
            throw new Slip2SureError(ErrorCode.VALIDATE_ERROR, "payload is empty");
        }
        return this.scanPayload("/slip/v1/verifyByPayload", payload, options);
    }

    /**
     * Verifies a bank or TrueMoney slip from its image.
     *
     * The image must be PNG or JPEG.
     */
    async scanSlipByFile(
        image: ImageInput,
        options: SlipScanOptions = {},
    ): Promise<ISlip2SureSlip> {
        return this.scanImage("/slip/v1/verifyByFile", image, options);
    }

    /**
     * Verifies a bank or TrueMoney slip from a base64 encoded image.
     *
     * A `data:image/png;base64,` prefix is stripped if present.
     */
    async scanSlipByBase64(
        encoded: string,
        options: SlipScanOptions = {},
    ): Promise<ISlip2SureSlip> {
        const payload = encoded.trim().replace(DATA_URL_PREFIX, "").trim();
        if (!payload) {
            throw new Slip2SureError(
                ErrorCode.VALIDATE_ERROR,
                "base64 image is empty",
            );
        }
        return this.scanPayload("/slip/v1/verifyByBase64", payload, options);
    }

    /**
     * Verifies a bank or TrueMoney slip by base64 encoding `image` for the
     * caller. Prefer {@link scanSlipByFile} unless multipart bodies are not an
     * option.
     */
    async scanSlipByImage(
        image: ImageInput,
        options: SlipScanOptions = {},
    ): Promise<ISlip2SureSlip> {
        const bytes = this.validateImage(image);
        return this.scanSlipByBase64(encodeBase64(bytes), options);
    }

    // --- Receiving QR codes ---------------------------------------------
    //
    // Generating a QR code costs no credit. Accounts with credit left, a
    // top-up in the last 30 days, or a post-paid plan are unlimited; others
    // get 100 free QR codes a day (`QR_FREE_LIMIT_REACHED` once used up).
    // Each application may call these 120 times a minute, 20 for a CLONE
    // sent as an image (`RATE_LIMITED`).

    /**
     * Creates a Thai QR Payment code to receive money, optionally with the
     * amount filled in.
     *
     * With `output: "url"` the image is stored and `url` is a permanent link
     * to it, which {@link disableQrLink} closes. That variant is never retried
     * automatically, since a retried gateway error could leave a second live
     * link the caller never learns about.
     */
    async generateQr(
        input: IQrGenerateInput,
        options: RequestOptions = {},
    ): Promise<ISlip2SureQr> {
        const { data, headers } = await this.send<ISlip2SureQr>(
            {
                method: "POST",
                path: `${QR_PATH}/generate`,
                body: this.qrBody(input, input.output),
                contentType: "application/json",
                retryable: input.output !== "url",
            },
            options,
        );
        const remaining = freeRemaining(headers);
        return remaining === undefined ? data : { ...data, free_remaining: remaining };
    }

    /**
     * Creates a receiving QR code as a PNG file. Takes the same input as
     * {@link generateQr}, without `output`.
     */
    async generateQrPng(
        input: Omit<IQrGenerateInput, "output">,
        options: RequestOptions = {},
    ): Promise<ISlip2SureQrPng> {
        const { data, headers } = await this.send<Uint8Array>(
            {
                method: "POST",
                path: `${QR_PATH}/generate`,
                body: this.qrBody(input, "png"),
                contentType: "application/json",
                retryable: true,
                binary: true,
            },
            options,
        );
        const result: ISlip2SureQrPng = {
            png: data,
            payload: headers.get("x-qr-payload") ?? "",
        };
        const remaining = freeRemaining(headers);
        if (remaining !== undefined) result.free_remaining = remaining;
        return result;
    }

    /**
     * Closes a link made by `generateQr` with `output: "url"`. The image is
     * deleted and the link shows a "QR disabled" picture from then on; it
     * cannot be reopened. Closing a closed link again succeeds.
     */
    async disableQrLink(
        id: string,
        options: RequestOptions = {},
    ): Promise<ISlip2SureQrDisabled> {
        if (!id) {
            throw new Slip2SureError(ErrorCode.VALIDATE_ERROR, "QR link ID is empty");
        }
        if (id.includes("/")) {
            throw new Slip2SureError(
                ErrorCode.VALIDATE_ERROR,
                "QR link ID must not contain '/'",
            );
        }
        return this.request<ISlip2SureQrDisabled>(
            {
                method: "DELETE",
                path: `${QR_PATH}/${encodeURIComponent(id)}`,
                retryable: true,
            },
            options,
        );
    }

    // --- Transactions -------------------------------------------------

    /** Lists the application's verification history. */
    async getAllTransactions(
        params: ITransactionListParams = {},
        options: RequestOptions = {},
    ): Promise<ISlip2SureTransactionList> {
        const query = new URLSearchParams();
        // Compared against undefined rather than truthiness so page 0, a real
        // page, is still sent.
        if (params.page !== undefined) query.set("page", String(params.page));
        if (params.size !== undefined) query.set("size", String(params.size));
        if (params.from !== undefined) query.set("from", formatTime(params.from));
        if (params.to !== undefined) query.set("to", formatTime(params.to));
        if (params.paid_at !== undefined) {
            query.set("paid_at", formatTime(params.paid_at));
        }
        if (params.slip_type !== undefined) query.set("slip_type", params.slip_type);
        if (params.status !== undefined) query.set("status", params.status);

        return this.request<ISlip2SureTransactionList>(
            {
                method: "GET",
                path: "/transaction/getAllTransactions",
                query,
                retryable: true,
            },
            options,
        );
    }

    // --- User ---------------------------------------------------------

    /**
     * Returns the account's remaining credit.
     *
     * Authenticates with the User API Token, so the client needs
     * `userApiToken`. The Application API Key was accepted here until
     * 3 October 2026 and no longer is.
     */
    async getUserCredit(options: RequestOptions = {}): Promise<ISlip2SureUserCredit> {
        // The API sends the balance as a string, so parse it for the caller.
        const raw = await this.request<{ credit: string | number }>(
            { method: "GET", path: "/user/credit", auth: "user-token", retryable: true },
            options,
        );
        const credit = Number(raw.credit);
        if (!Number.isFinite(credit)) {
            throw new Slip2SureError(
                ErrorCode.UNKNOWN_ERROR,
                `credit is not a number: ${JSON.stringify(raw.credit)}`,
            );
        }
        return { credit };
    }

    // --- Application management ---------------------------------------
    //
    // Every method below authenticates with the User API Token; the
    // Application API Key cannot authenticate them.

    /** Lists the user's active applications. */
    async getApplications(
        options: RequestOptions = {},
    ): Promise<ISlip2SureApplication[]> {
        return this.request<ISlip2SureApplication[]>(
            { method: "GET", path: MANAGEMENT_PATH, auth: "user-token", retryable: true },
            options,
        );
    }

    /** Returns one application by ID. */
    async getApplication(
        appId: string,
        options: RequestOptions = {},
    ): Promise<ISlip2SureApplication> {
        return this.request<ISlip2SureApplication>(
            {
                method: "GET",
                path: applicationPath(appId),
                auth: "user-token",
                retryable: true,
            },
            options,
        );
    }

    /**
     * Creates an application and returns it with its API key.
     *
     * The API key is returned in full only here, so store it before
     * discarding the result. This call is never retried automatically,
     * because a retried gateway error could create a second application.
     */
    async createApplication(
        input: ISlip2SureApplicationInput,
        options: RequestOptions = {},
    ): Promise<ISlip2SureApplication> {
        return this.request<ISlip2SureApplication>(
            {
                method: "POST",
                path: MANAGEMENT_PATH,
                body: applicationBody(input),
                contentType: "application/json",
                auth: "user-token",
            },
            options,
        );
    }

    /**
     * Replaces an application's name, description and IP whitelist, and its
     * API version when `api_version` is given.
     */
    async updateApplication(
        appId: string,
        input: ISlip2SureApplicationInput,
        options: RequestOptions = {},
    ): Promise<ISlip2SureApplication> {
        return this.request<ISlip2SureApplication>(
            {
                method: "PUT",
                path: applicationPath(appId),
                body: applicationBody(input),
                contentType: "application/json",
                auth: "user-token",
            },
            options,
        );
    }

    /** Deletes an application. It cannot be undone through the API. */
    async deleteApplication(appId: string, options: RequestOptions = {}): Promise<void> {
        // The API answers 204 with no body on success.
        await this.request<null>(
            {
                method: "DELETE",
                path: applicationPath(appId),
                auth: "user-token",
                allowEmptyBody: true,
            },
            options,
        );
    }

    /** Returns an application's current API key. */
    async getApplicationApiKey(
        appId: string,
        options: RequestOptions = {},
    ): Promise<ISlip2SureApiKey> {
        return this.request<ISlip2SureApiKey>(
            {
                method: "GET",
                path: applicationPath(appId, "/api_key"),
                auth: "user-token",
                retryable: true,
            },
            options,
        );
    }

    /**
     * Issues a new API key and invalidates the old one immediately. The new
     * key is returned in full only here.
     *
     * This call is never retried automatically: a retried gateway error could
     * rotate the key twice and discard the key the first attempt returned.
     */
    async rotateApplicationApiKey(
        appId: string,
        options: RequestOptions = {},
    ): Promise<ISlip2SureApiKey> {
        return this.request<ISlip2SureApiKey>(
            {
                method: "POST",
                path: applicationPath(appId, "/api_key/rotate"),
                auth: "user-token",
            },
            options,
        );
    }

    // --- Internals ----------------------------------------------------

    /** Rejects anything that is not a non-empty PNG or JPEG. */
    private validateImage(image: ImageInput): Uint8Array {
        const bytes = toBytes(image);
        if (bytes.byteLength === 0) {
            throw new Slip2SureError(ErrorCode.FILE_REQUIRED, "image is empty");
        }
        if (!detectImage(bytes)) {
            throw new Slip2SureError(
                ErrorCode.FILE_NOT_SUPPORTED,
                "file not supported (PNG/JPEG only)",
            );
        }
        return bytes;
    }

    /** Serialises a QR generation body, base64 encoding a CLONE image given as bytes. */
    private qrBody(input: IQrGenerateInput, output: string | undefined): () => string {
        if (!input?.type) {
            throw new Slip2SureError(ErrorCode.VALIDATE_ERROR, "QR type is empty");
        }
        const data: Record<string, unknown> = { ...(input.data ?? {}) };
        if (data.image !== undefined && typeof data.image !== "string") {
            const bytes = this.validateImage(data.image as ImageInput);
            data.image = `data:${detectImage(bytes)!.mime};base64,${encodeBase64(bytes)}`;
        }
        const body = JSON.stringify({
            type: input.type,
            data,
            ...(input.amount !== undefined ? { amount: input.amount } : {}),
            ...(output !== undefined ? { output } : {}),
            ...(input.size !== undefined ? { size: input.size } : {}),
        });
        return () => body;
    }

    /** Uploads an image to a verification endpoint, with the options it takes as form fields. */
    private async scanImage<T>(
        path: string,
        image: ImageInput,
        options: SlipScanOptions,
    ): Promise<T> {
        const bytes = this.validateImage(image);
        const detected = detectImage(bytes)!;
        const validate = validateBody(options.validate);

        return this.request<T>(
            {
                method: "POST",
                path,
                // Rebuilt per attempt so a retry sends a fresh body rather
                // than one the previous attempt already consumed.
                body: () => {
                    const form = new FormData();
                    form.append(
                        "image",
                        new Blob([bytes], { type: detected.mime }),
                        `${randomFilename()}.${detected.ext}`,
                    );
                    if (options.includeNames !== undefined) {
                        form.append("include_names", String(options.includeNames));
                    }
                    if (validate) form.append("validate", JSON.stringify(validate));
                    return form;
                },
                retryable: true,
                noRetryIfLost: options.validate?.check_duplicate === true,
            },
            options,
        );
    }

    /** Posts a JSON `{ payload }` body, with the options it takes, to a verification endpoint. */
    private async scanPayload<T>(
        path: string,
        payload: string,
        options: SlipScanOptions,
    ): Promise<T> {
        // JSON.stringify leaves out the options that are undefined.
        const body = JSON.stringify({
            payload,
            include_names: options.includeNames,
            validate: validateBody(options.validate),
        });
        return this.request<T>(
            {
                method: "POST",
                path,
                body: () => body,
                contentType: "application/json",
                retryable: true,
                noRetryIfLost: options.validate?.check_duplicate === true,
            },
            options,
        );
    }

    /** Sends a request, retrying transient failures, and parses its JSON. */
    private async request<T>(spec: RequestSpec, options: RequestOptions): Promise<T> {
        return (await this.send<T>(spec, options)).data;
    }

    /** Like {@link request}, also returning the response headers. */
    private async send<T>(spec: RequestSpec, options: RequestOptions): Promise<Sent<T>> {
        this.checkAuth(spec.auth ?? "api-key");

        const query = spec.query?.toString();
        const url = `${this.baseUrl}${spec.path}${query ? `?${query}` : ""}`;
        const timeout = options.timeout ?? this.timeout;
        const deadline = timeout > 0 ? Date.now() + timeout : undefined;
        // Retries are opt-in per call, so a request whose side effect must
        // not happen twice is never replayed behind the caller's back.
        const maxRetries = spec.retryable ? this.maxRetries : 0;

        let lastError: Slip2SureError | undefined;
        let retryAfter = 0;

        for (let attempt = 0; attempt <= maxRetries; attempt++) {
            if (attempt > 0) {
                const delay = this.backoffFor(attempt, retryAfter);
                if (deadline !== undefined && Date.now() + delay > deadline) break;
                await sleep(delay, options.signal);
            }
            retryAfter = 0;

            const remaining = deadline === undefined ? undefined : deadline - Date.now();
            if (remaining !== undefined && remaining <= 0) break;

            const isLast = attempt === maxRetries;
            const headers: Record<string, string> = {
                Accept: spec.binary ? "image/png, application/json" : "application/json",
                "User-Agent": `slip2sure-js/${VERSION}`,
                "x-api-version": this.apiVersion,
            };
            if (spec.auth === "user-token") {
                headers["Authorization"] = `Bearer ${this.userApiToken}`;
            } else {
                headers["x-api-key"] = this.apiKey;
            }
            if (spec.contentType) headers["Content-Type"] = spec.contentType;

            const { signal, dispose } = combineSignals(options.signal, remaining);

            let response: Response;
            let raw: string;
            let bytes: Uint8Array | undefined;
            try {
                response = await this.fetchImpl(url, {
                    method: spec.method,
                    body: spec.body?.(),
                    headers,
                    signal,
                });
                if (spec.binary && response.ok) {
                    bytes = new Uint8Array(await response.arrayBuffer());
                    raw = "";
                } else {
                    raw = await response.text();
                }
            } catch (cause) {
                // A caller-initiated abort is their decision, never something
                // to retry around.
                if (options.signal?.aborted) throw cause;

                const error = new Slip2SureError(
                    ErrorCode.UNKNOWN_ERROR,
                    `request failed: ${describe(cause)}`,
                );
                if (isLast || spec.noRetryIfLost) throw error;
                lastError = error;
                continue;
            } finally {
                dispose();
            }

            if (!response.ok) {
                const error = errorFromBody(raw, response.status, response.headers);
                const retry =
                    RETRYABLE_STATUS.has(response.status) &&
                    !(spec.noRetryIfLost && LOST_ANSWER_STATUS.has(response.status));
                if (isLast || !retry) throw error;
                lastError = error;
                retryAfter = parseRetryAfter(response.headers.get("Retry-After"));
                continue;
            }

            if (bytes) return { data: bytes as T, headers: response.headers };
            if (spec.allowEmptyBody && raw.trim() === "") {
                return { data: null as T, headers: response.headers };
            }

            try {
                return { data: JSON.parse(raw) as T, headers: response.headers };
            } catch {
                throw new Slip2SureError(
                    ErrorCode.UNKNOWN_ERROR,
                    bodyExcerpt(raw, response.status),
                    response.status,
                );
            }
        }

        throw (
            lastError ??
            new Slip2SureError(ErrorCode.UNKNOWN_ERROR, "request failed: timed out")
        );
    }

    /**
     * Fails locally when the credential a call needs is not configured, so a
     * missing token does not surface as an opaque 401.
     */
    private checkAuth(auth: AuthMode): void {
        if (auth === "user-token") {
            if (!this.userApiToken) {
                throw new Slip2SureError(
                    ErrorCode.UNAUTHORIZED,
                    "no User API Token configured; pass options.userApiToken",
                );
            }
            return;
        }
        if (!this.apiKey) {
            throw new Slip2SureError(
                ErrorCode.UNAUTHORIZED,
                "no Application API Key configured",
            );
        }
    }

    /** Delay before an attempt, honouring a server Retry-After hint. */
    private backoffFor(attempt: number, retryAfter: number): number {
        if (retryAfter > 0) return Math.min(retryAfter, MAX_RETRY_BACKOFF);

        const backoff = Math.min(
            this.retryBackoff * 2 ** (attempt - 1),
            MAX_RETRY_BACKOFF,
        );
        // Full jitter, so concurrent clients retrying after the same outage do
        // not line up into a second thundering herd.
        return backoff / 2 + Math.random() * (backoff / 2);
    }
}

/** The conditions `validate` can hold. */
const VALIDATE_CONDITIONS = ["amount", "max_age", "receivers", "check_duplicate"] as const;

/**
 * Turns `validate` into what the API takes.
 *
 * A condition set to undefined, such as a missing order total, would vanish
 * from the JSON and the slip pass without it being checked, so it is refused.
 * Everything else is the API's to judge (`VALIDATE_ERROR`, not charged).
 */
function validateBody(validate: IValidateInput | undefined): IValidateInput | undefined {
    if (!validate) return undefined;
    for (const name of VALIDATE_CONDITIONS) {
        if (name in validate && validate[name] === undefined) {
            throw new Slip2SureError(
                ErrorCode.VALIDATE_ERROR,
                `validate.${name} is undefined; leave it out if it should not be checked`,
            );
        }
    }
    if (!(validate.max_age instanceof Date)) return validate;
    if (Number.isNaN(validate.max_age.getTime())) {
        throw new Slip2SureError(ErrorCode.VALIDATE_ERROR, "validate.max_age is an invalid Date");
    }
    return { ...validate, max_age: validate.max_age.toISOString() };
}

/** Builds a management path, rejecting an empty or path-bearing ID. */
function applicationPath(appId: string, suffix = ""): string {
    if (!appId) {
        throw new Slip2SureError(ErrorCode.VALIDATE_ERROR, "application ID is empty");
    }
    if (appId.includes("/")) {
        throw new Slip2SureError(
            ErrorCode.VALIDATE_ERROR,
            "application ID must not contain '/'",
        );
    }
    return `${MANAGEMENT_PATH}/${encodeURIComponent(appId)}${suffix}`;
}

/** Serialises an application body, defaulting the optional fields. */
function applicationBody(input: ISlip2SureApplicationInput): () => string {
    const body = JSON.stringify({
        name: input.name,
        description: input.description ?? "",
        whitelist_ips: input.whitelist_ips ?? [],
        ...(input.api_version ? { api_version: input.api_version } : {}),
    });
    return () => body;
}

/** Reads the `x-qr-free-remaining` header, absent for accounts without a daily quota. */
function freeRemaining(headers: Headers): number | undefined {
    const value = headers.get("x-qr-free-remaining")?.trim();
    return value && /^\d+$/.test(value) ? Number(value) : undefined;
}

/** Renders a filter timestamp as ISO 8601. */
function formatTime(value: Date | string): string {
    return value instanceof Date ? value.toISOString() : value;
}

/** Base64-encodes bytes without assuming a Node Buffer is available. */
function encodeBase64(bytes: Uint8Array): string {
    const nodeBuffer = (globalThis as { Buffer?: { from(b: Uint8Array): { toString(enc: string): string } } })
        .Buffer;
    if (nodeBuffer) return nodeBuffer.from(bytes).toString("base64");

    let binary = "";
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
}

/** A collision-resistant upload filename, without requiring `crypto`. */
function randomFilename(): string {
    const webcrypto = globalThis.crypto as { randomUUID?: () => string } | undefined;
    const uuid = webcrypto?.randomUUID?.();
    if (uuid) return uuid;
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Combines a caller's signal with a timeout into one signal.
 *
 * Written by hand rather than with `AbortSignal.any`, which needs Node 20.3,
 * so the SDK keeps working on Node 18. The returned `dispose` must be called
 * to clear the timer and listener.
 */
function combineSignals(
    signal: AbortSignal | undefined,
    timeout: number | undefined,
): { signal: AbortSignal; dispose: () => void } {
    const controller = new AbortController();
    const onAbort = () => controller.abort(signal?.reason);

    if (signal) {
        if (signal.aborted) controller.abort(signal.reason);
        else signal.addEventListener("abort", onAbort, { once: true });
    }

    const timer =
        timeout !== undefined && timeout > 0
            ? setTimeout(() => controller.abort(new Error("timeout")), timeout)
            : undefined;

    return {
        signal: controller.signal,
        dispose: () => {
            if (timer) clearTimeout(timer);
            signal?.removeEventListener("abort", onAbort);
        },
    };
}

/** Waits for `ms`, rejecting early if `signal` aborts. */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const onAbort = () => {
            clearTimeout(timer);
            reject(signal?.reason ?? new Error("aborted"));
        };
        const timer = setTimeout(() => {
            signal?.removeEventListener("abort", onAbort);
            resolve();
        }, ms);
        if (signal?.aborted) return onAbort();
        signal?.addEventListener("abort", onAbort, { once: true });
    });
}

/** Reads a Retry-After header given as a delay in seconds. */
function parseRetryAfter(value: string | null): number {
    if (!value) return 0;
    const seconds = Number(value.trim());
    if (!Number.isFinite(seconds) || seconds <= 0) return 0;
    return seconds * 1000;
}

function describe(cause: unknown): string {
    return cause instanceof Error ? cause.message : String(cause);
}
