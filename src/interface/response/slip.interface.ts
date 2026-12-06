import { ISlip2SureResponse } from "../response.interface.js";
import { ISlip2SureBankSlipInfo } from "./bankslip.interface.js";
import { ISlip2SureTruemoneyInfo } from "./truemoney.interface.js";

/** Slip types the auto-detect endpoints can recognise. */
export const SlipKind = {
    BANK: "bank",
    TRUEMONEY: "truemoney",
} as const;

export type SlipKindValue = (typeof SlipKind)[keyof typeof SlipKind];

/** An auto-detected bank slip; `info` is the same as {@link ISlip2SureBankslip}'s. */
export interface ISlip2SureDetectedBankSlip extends ISlip2SureResponse {
    kind: typeof SlipKind.BANK;
    info: ISlip2SureBankSlipInfo;
}

/** An auto-detected TrueMoney Wallet slip; `info` is the same as {@link ISlip2SureTruemoney}'s. */
export interface ISlip2SureDetectedTruemoneySlip extends ISlip2SureResponse {
    kind: typeof SlipKind.TRUEMONEY;
    info: ISlip2SureTruemoneyInfo;
}

/**
 * Response of an auto-detect slip verification. Check `kind` to narrow `info`
 * to the bank slip or TrueMoney shape.
 *
 * A slip that is neither is rejected by the API with `SLIP_INVALID`, so a
 * successful response is always one of these two.
 */
export type ISlip2SureSlip = ISlip2SureDetectedBankSlip | ISlip2SureDetectedTruemoneySlip;
