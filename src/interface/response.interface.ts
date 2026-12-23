import { ISlip2SureValidateResult } from "./validate.interface.js";

/** Credit balance around a verification call. */
export interface ISlip2SureCredit {
    /** Balance before this call was billed. */
    before: number;
    /** What this call cost. */
    usage: number;
    /** Balance once this call was billed. */
    after: number;
}

/** Fields every verification response carries. */
export interface ISlip2SureResponse {
    credit: ISlip2SureCredit;
    /**
     * Whether this slip had already been verified before, which is how
     * duplicate slips are detected.
     */
    is_exist: boolean;
    /** The outcome of the call's `validate`; absent when it had none. */
    validate_result?: ISlip2SureValidateResult;
}
