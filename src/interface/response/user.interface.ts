/**
 * The account's remaining credit.
 *
 * The API sends the balance as a JSON string ("36.85"); the SDK parses it, so
 * `credit` is a number here.
 */
export interface ISlip2SureUserCredit {
    credit: number;
}
