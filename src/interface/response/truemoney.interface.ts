import { ISlip2SureResponse } from "../response.interface.js";

/**
 * A verified TrueMoney Wallet transfer.
 *
 * `payload`, `account_from_name` and `account_to_name` are returned by the v2
 * endpoint only, so they are absent or null for a response from
 * `scanTruemoneySlipV1`.
 */
export interface ISlip2SureTruemoneyInfo {
    /** The slip's QR code data. v2 only. */
    payload?: string;
    transaction_id: string;
    /** ISO 8601 timestamp. */
    paid_at: string;
    amount: number;
    /** Null when the sender's number is withheld. */
    account_from_mobile: string | null;
    /** The sender's name. v2 only. */
    account_from_name?: string | null;
    account_to_mobile: string;
    /** The recipient's name. v2 only. */
    account_to_name?: string | null;
}

/** Response of a TrueMoney Wallet slip verification. */
export interface ISlip2SureTruemoney extends ISlip2SureResponse {
    info: ISlip2SureTruemoneyInfo;
}
