import type { ImageInput } from "../../internal/image.js";

/** Kinds of receiving QR code `generateQr` can create. */
export const QrType = {
    /** PromptPay: `data.phone`, `data.national_id` or `data.ewallet_id` (one of them). */
    PROMPTPAY: "PROMPTPAY",
    /** TrueMoney Wallet: `data.phone`, optionally `data.message`. */
    TRUEMONEY: "TRUEMONEY",
    /** Bill Payment: `data.biller_id`, `data.ref1`, ... */
    BILLER: "BILLER",
    /** K SHOP: `data.shop_id`. */
    KSHOP: "KSHOP",
    /** แม่มณี: `data.shop_id`. */
    MAE_MANEE: "MAE_MANEE",
    /** ถุงเงิน: `data.shop_id`, `data.merchant_name`. */
    TUNGNGERN: "TUNGNGERN",
    /**
     * A shop's existing QR code, given as `data.payload` (its text) or
     * `data.image` (a picture of it), with the amount filled in.
     */
    CLONE: "CLONE",
} as const;

export type QrTypeValue = (typeof QrType)[keyof typeof QrType];

/** What a generated QR code pays into, as the API identified it. */
export const QrKind = {
    PROMPTPAY_PHONE: "PROMPTPAY_PHONE",
    PROMPTPAY_NATIONAL_ID: "PROMPTPAY_NATIONAL_ID",
    PROMPTPAY_EWALLET: "PROMPTPAY_EWALLET",
    TRUEMONEY: "TRUEMONEY",
    KSHOP: "KSHOP",
    MAE_MANEE: "MAE_MANEE",
    TUNGNGERN: "TUNGNGERN",
    BILLER: "BILLER",
    UNKNOWN: "UNKNOWN",
} as const;

export type QrKindValue = (typeof QrKind)[keyof typeof QrKind];

/**
 * What `generateQr` returns besides the QR text. `"png"` is served by
 * `generateQrPng` instead, since its response is an image rather than JSON.
 */
export const QrOutput = {
    /** The QR text only. */
    PAYLOAD: "payload",
    /** Also a PNG as a data URL, in `image`. */
    BASE64: "base64",
    /** Also a permanent link to the image, in `url`, closable by `id`. */
    URL: "url",
} as const;

export type QrOutputValue = (typeof QrOutput)[keyof typeof QrOutput];

/** Who the QR code pays. Which fields apply depends on {@link IQrGenerateInput.type}. */
export interface IQrData {
    /** PROMPTPAY / TRUEMONEY: mobile number (`081-234-5678` and `+66...` are accepted). */
    phone?: string;
    /** PROMPTPAY: 13-digit national ID or tax ID. */
    national_id?: string;
    /** PROMPTPAY: 15-digit e-Wallet ID. */
    ewallet_id?: string;
    /** TRUEMONEY: a message to the payer, at most 24 characters. */
    message?: string;
    /** BILLER: 15-digit Biller ID. */
    biller_id?: string;
    /** BILLER: Reference 1 (1-20 ASCII characters). */
    ref1?: string;
    /** BILLER: Reference 2. */
    ref2?: string;
    /** BILLER / MAE_MANEE: Terminal ID (tag 62/07). */
    terminal_id?: string;
    /** BILLER: Reference label (tag 62/05). */
    reference_label?: string;
    /** KSHOP: `KB` + 12 digits, MAE_MANEE: 15 digits, TUNGNGERN: shop code. */
    shop_id?: string;
    /** TUNGNGERN: the shop's name in English. */
    merchant_name?: string;
    /** CLONE: the text of the shop's existing QR code. */
    payload?: string;
    /**
     * CLONE: a picture of the shop's existing QR code, as base64, a data URL,
     * or raw PNG / JPEG bytes (which the SDK base64 encodes). Under 5 MiB.
     */
    image?: string | ImageInput;
}

/** Input of `generateQr` and `generateQrPng`. */
export interface IQrGenerateInput {
    type: QrTypeValue;
    data: IQrData;
    /**
     * Amount in baht, at most 2 decimal places. Omit to let the payer enter
     * it. A string such as `"150.00"` is sent as is, avoiding float rounding.
     */
    amount?: number | string;
    /**
     * What to return besides the QR text; the API's default when omitted.
     * Not taken by `generateQrPng`, which always returns a PNG.
     */
    output?: QrOutputValue;
    /** Width of the image in pixels for `base64` / PNG output: 128-2048, default 512. */
    size?: number;
}

/** A generated receiving QR code. */
export interface ISlip2SureQr {
    /** The QR text (Thai QR Payment / EMVCo). */
    payload: string;
    kind: QrKindValue;
    /** The amount in the QR, such as `"150.00"`, or null when the payer enters it. */
    amount: string | null;
    /** Who is paid: phone, national ID, e-Wallet ID or the shop's ref1. */
    target: string | null;
    /** CLONE: the shop's original QR text as read. */
    source_payload?: string;
    /** `output: "base64"`: the PNG as a data URL. */
    image?: string;
    /** `output: "url"`: the link's ID, for `disableQrLink`. */
    id?: string;
    /**
     * `output: "url"`: permanent image link (WebP, 1024 px), usable as an
     * `<img src>`; append `.png` for a PNG.
     */
    url?: string;
    /**
     * Free QR codes left today (`x-qr-free-remaining` header). Only accounts
     * on the free daily quota get this; it is absent for unlimited accounts.
     */
    free_remaining?: number;
}

/** A generated receiving QR code as a PNG file. */
export interface ISlip2SureQrPng {
    /** The PNG file's bytes. */
    png: Uint8Array;
    /** The QR text (`x-qr-payload` header). */
    payload: string;
    /** Free QR codes left today, as in {@link ISlip2SureQr.free_remaining}. */
    free_remaining?: number;
}

/** Response of `disableQrLink`. */
export interface ISlip2SureQrDisabled {
    id: string;
    disabled: true;
}
