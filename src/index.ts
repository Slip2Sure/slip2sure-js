import Slip2SureAPI from "./client.js";

export default Slip2SureAPI;

// Also exported by name, so `import { Slip2SureAPI }` works and so the error
// class and codes are reachable at all; previously only the default export
// existed and callers could not catch the SDK's error type.
export {
    default as Slip2SureAPI,
    VERSION,
    API_VERSION,
    DEFAULT_BASE_URL,
    DEFAULT_TIMEOUT,
    DEFAULT_MAX_RETRIES,
    DEFAULT_RETRY_BACKOFF,
} from "./client.js";
export type {
    Slip2SureOptions,
    RequestOptions,
    VerifyOptions,
    SlipScanOptions,
    FetchLike,
    Slip2SureBody,
} from "./client.js";

export { default as Slip2SureError, ErrorCode, canonicalCode } from "./exception/slip2sure.exception.js";
export type { ErrorCodeValue, ErrorResponseInfo } from "./exception/slip2sure.exception.js";

export type { ImageInput, DetectedImage } from "./internal/image.js";

export { SlipType, TransactionStatus } from "./interface/response/transaction.interface.js";
export { SlipKind } from "./interface/response/slip.interface.js";
export { QrType, QrKind, QrOutput } from "./interface/response/qr.interface.js";

export { AmountOp, ValidateFailure } from "./interface/validate.interface.js";
export type {
    IValidateInput,
    IValidateReceiver,
    ISlip2SureValidateResult,
    AmountOpValue,
    ValidateFailureValue,
} from "./interface/validate.interface.js";

export type { ISlip2SureResponse, ISlip2SureCredit } from "./interface/response.interface.js";
export type {
    ISlip2SureTransactionList,
    ISlip2SureTransaction,
    ISlip2SureTransactionParty,
    ISlip2SureTransactionBank,
    ISlip2SurePagination,
    ITransactionListParams,
    SlipTypeValue,
    TransactionStatusValue,
} from "./interface/response/transaction.interface.js";
export type { ISlip2SureUserCredit } from "./interface/response/user.interface.js";
export type {
    ISlip2SureApplication,
    ISlip2SureApplicationInput,
    ISlip2SureApiKey,
} from "./interface/response/application.interface.js";
export type {
    ISlip2SureTruemoney,
    ISlip2SureTruemoneyInfo,
} from "./interface/response/truemoney.interface.js";
export type {
    ISlip2SureBankslip,
    ISlip2SureBankSlipInfo,
    ISlip2SureBankSlipAccount,
    ISlip2SureAccountData,
    ISlip2SureProxyType,
    ISlip2SureAccountType,
} from "./interface/response/bankslip.interface.js";
export type {
    ISlip2SureSlip,
    ISlip2SureDetectedBankSlip,
    ISlip2SureDetectedTruemoneySlip,
    SlipKindValue,
} from "./interface/response/slip.interface.js";
export type {
    IQrData,
    IQrGenerateInput,
    ISlip2SureQr,
    ISlip2SureQrPng,
    ISlip2SureQrDisabled,
    QrTypeValue,
    QrKindValue,
    QrOutputValue,
} from "./interface/response/qr.interface.js";
