import { ISlip2SureResponse } from "../response.interface.js";

/**
 * A verified TrueMoney Wallet transfer.
 *
 * `payload`, `account_from_name` and `account_to_name` are not returned by
 * the old v1 endpoint, so they are absent or null for a response from
 * `scanTruemoneySlipV1`.
 */
export interface ISlip2SureTruemoneyInfo {
    /** The slip's QR code data. */
    payload?: string;
    transaction_id: string;
    /** ISO 8601 timestamp. */
    paid_at: string;
    amount: number;
    /** Null when the sender's number is withheld. */
    account_from_mobile: string | null;
    /** The sender's name. */
    account_from_name?: string | null;
    account_to_mobile: string;
    /** The recipient's name. */
    account_to_name?: string | null;
}

/** Response of a TrueMoney Wallet slip verification. */
export interface ISlip2SureTruemoney extends ISlip2SureResponse {
    info: ISlip2SureTruemoneyInfo;
}
