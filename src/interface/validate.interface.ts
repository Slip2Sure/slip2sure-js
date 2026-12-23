/** How a slip's amount is compared: greater, less, at least, at most, equal. */
export const AmountOp = {
    GT: "gt",
    LT: "lt",
    GTE: "gte",
    LTE: "lte",
    EQ: "eq",
} as const;

export type AmountOpValue = (typeof AmountOp)[keyof typeof AmountOp];

/** Why a slip did not pass, as listed in `validate_result.failed`. */
export const ValidateFailure = {
    AMOUNT: "amount",
    MAX_AGE: "max_age",
    RECEIVER: "receiver",
    DUPLICATE: "duplicate",
} as const;

export type ValidateFailureValue = (typeof ValidateFailure)[keyof typeof ValidateFailure];

/**
 * One acceptable receiver. Every field the slip shows must match, and at least
 * one number or ref of those given.
 *
 * Send numbers as strings so a leading 0 is kept; `x` or `*` may stand for
 * hidden digits. Do not rely on `name` alone: a slip shows only the first
 * letter of the surname.
 */
export interface IValidateReceiver {
    /** Bank account number. */
    account?: string;
    /**
     * PromptPay id: a 10-digit phone, 13-digit national id or 15-digit
     * e-Wallet id. To compare only the last digits, name the type too.
     */
    promptpay?: string | { type?: "MSISDN" | "NATID" | "EWALLETID"; value: string };
    /** TrueMoney Wallet phone number, 10 digits. */
    mobile?: string;
    ref1?: string;
    ref2?: string;
    ref3?: string;
    /** The receiver's name, or up to 10 spellings of it. */
    name?: string | string[];
    /** Bank code (`"004"`) or short name (`"KBANK"`); needs another field with it. */
    bank?: string;
}

/**
 * Conditions the API compares with the slip. At least one is needed.
 *
 * It only reports, in `validate_result`: a slip that does not pass is still a
 * successful, charged answer. https://docs.slip2sure.com/validate
 */
export interface IValidateInput {
    /** The exact amount in baht, or a comparison such as `{ op: "gte", value: 100 }`. */
    amount?: number | { op: AmountOpValue; value: number };
    /**
     * The oldest transfer accepted: a number of minutes, or the time the
     * transfer must not be before (a `Date`, or ISO 8601 with an offset).
     */
    max_age?: number | Date | string;
    /** Up to 10 acceptable receivers; matching any one passes. */
    receivers?: IValidateReceiver[];
    /**
     * Fail a slip this application already verified; unlike `is_exist`, other
     * applications do not count.
     *
     * With this on, the SDK does not retry a call whose answer was lost (a
     * connection error, 408, 502, 504): the first attempt may have been
     * verified, and the second would then report a new slip as a duplicate.
     */
    check_duplicate?: boolean;
}

/** The outcome of `validate`. */
export interface ISlip2SureValidateResult {
    /** Whether every condition sent was met. */
    passed: boolean;
    /** The conditions that were not met. */
    failed: ValidateFailureValue[];
    /** Index in `receivers` of the first that matched, else null. */
    receiver_index: number | null;
    /** Whether this application verified the slip before; null unless `check_duplicate` was on. */
    is_duplicate: boolean | null;
}
