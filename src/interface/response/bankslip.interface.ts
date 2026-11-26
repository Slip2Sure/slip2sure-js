import { ISlip2SureResponse } from "../response.interface.js";

/** Type of a PromptPay proxy identifier. */
export type ISlip2SureProxyType = "NATID" | "MSISDN" | "EWALLETID" | "BILLERID";

/** Type of an underlying bank account identifier. */
export type ISlip2SureAccountType = "BANKAC";

/**
 * A typed account identifier.
 *
 * Both fields are nullable because a slip carries either a proxy or an
 * account, not both.
 */
export interface ISlip2SureAccountData<T extends string> {
    type: T | null;
    value: string | null;
}

/** One side of a transfer. */
export interface ISlip2SureBankSlipAccount {
    displayName: string;
    /** The account holder's name, when the bank discloses it. */
    name: string | null;
    /** The PromptPay proxy the transfer was addressed to. */
    proxy: ISlip2SureAccountData<ISlip2SureProxyType>;
    /** The underlying bank account. */
    account: ISlip2SureAccountData<ISlip2SureAccountType>;
}

/** A verified bank transfer. */
export interface ISlip2SureBankSlipInfo {
    payload: string;
    transRef: string;
    ref1: string | null;
    ref2: string | null;
    ref3: string | null;
    transDate: string;
    transTime: string;
    /** ISO 8601 timestamp. */
    transDateTime: string;
    sender: ISlip2SureBankSlipAccount;
    receiver: ISlip2SureBankSlipAccount;
    amount: number;
    transFeeAmount: number;
    paidLocalAmount: number;
    paidLocalCurrency: string | null;
    countryCode: string | null;
    toMerchantId: string | null;
}

/** Response of a bank slip verification. */
export interface ISlip2SureBankslip extends ISlip2SureResponse {
    info: ISlip2SureBankSlipInfo;
}
