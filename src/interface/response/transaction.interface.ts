import { ISlip2SureAccountData, ISlip2SureAccountType } from "./bankslip.interface.js";

/** The kind of slip a transaction verified. */
export const SlipType = {
    TRUEMONEY_P2P: "TRUEMONEY_P2P",
    BANK_SLIP_VERIFY: "BANK_SLIP_VERIFY",
} as const;
export type SlipTypeValue = (typeof SlipType)[keyof typeof SlipType];

/** The outcome of a verification. */
export const TransactionStatus = {
    COMPLETED: "COMPLETED",
    FAIL: "FAIL",
} as const;
export type TransactionStatusValue =
    (typeof TransactionStatus)[keyof typeof TransactionStatus];

/** The bank behind an account. */
export interface ISlip2SureTransactionBank {
    name: string | null;
    code: string | null;
    /** The PromptPay proxy type, such as `EWALLETID`. */
    proxy: string | null;
}

/** One side of a recorded transfer. */
export interface ISlip2SureTransactionParty {
    name: string | null;
    account: ISlip2SureAccountData<ISlip2SureAccountType>;
    bank: ISlip2SureTransactionBank;
}

/**
 * One verification the application performed.
 *
 * `type` and `status` widen to `string` so a value added to the API after this
 * release still arrives intact rather than breaking the type.
 */
export interface ISlip2SureTransaction {
    id: string;
    /** ISO 8601 timestamp of when the slip was scanned (UTC). */
    created_at: string;
    /** When the transfer was made (UTC+7); null for a failed scan. */
    paid_at: string | null;
    transfer_id: string | null;
    type: SlipTypeValue | (string & {});
    status: TransactionStatusValue | (string & {});
    amount: number;
    fee: number;
    /** Set when `status` is `FAIL`. */
    error_code: string | null;
    error_message: string | null;
    ref1: string | null;
    ref2: string | null;
    ref3: string | null;
    /** Null when the scan failed. */
    sender: ISlip2SureTransactionParty | null;
    receiver: ISlip2SureTransactionParty | null;
}

/** Which page of results was returned. */
export interface ISlip2SurePagination {
    /** Zero based. */
    current_page: number;
    current_size: number;
    total_page: number;
    total_size: number;
    is_end_page: boolean;
    is_start_page: boolean;
    is_empty_page: boolean;
}

/** A page of verification history. */
export interface ISlip2SureTransactionList {
    result: string;
    items: ISlip2SureTransaction[];
    pagination: ISlip2SurePagination;
}

/** Filters for a transaction listing. Every field is optional. */
export interface ITransactionListParams {
    /** Zero based page number. The API defaults to 0. */
    page?: number;
    /** Items per page. The API defaults to 20. */
    size?: number;
    /** Only slips scanned at or after this time. */
    from?: Date | string;
    /** Only slips scanned at or before this time. */
    to?: Date | string;
    /** Only transfers made at this time. */
    paid_at?: Date | string;
    slip_type?: SlipTypeValue | (string & {});
    status?: TransactionStatusValue | (string & {});
}
