# Slip2Sure JS
SDK for integrating with the [Slip2Sure](https://slip2sure.com) slip verification service. (NodeJS)

For the full API documentation, see:
- [API documentation index](https://app.slip2sure.com/user/api/docs)
- [Authentication](https://app.slip2sure.com/user/api/docs/authenticate) — Application API Key vs User API Token
- [TrueMoney slip](https://app.slip2sure.com/user/api/docs/truemoney/by-image)
- [Auto-detect slip](https://docs.slip2sure.com/api/verify-slip-by-file) — bank or TrueMoney, detected for you
- Bank slip — [by payload](https://app.slip2sure.com/user/api/docs/bankslip/by-payload), [by image](https://app.slip2sure.com/user/api/docs/bankslip/by-image), [by base64](https://app.slip2sure.com/user/api/docs/bankslip/by-base64)
- [Transactions](https://app.slip2sure.com/user/api/docs/transaction/get-all-transaction)
- [Credit balance](https://app.slip2sure.com/user/api/docs/user/credit-remaining)
- [Application management](https://app.slip2sure.com/user/api/docs/application/get-all-application)
- [Error codes](https://app.slip2sure.com/user/api/docs/errorcode)

## Install
```sh
npm i slip2sure
yarn add slip2sure
pnpm add slip2sure
```

Until 2.3.0 this package was called `slip2sure-js`. That name still works: from
2.4.0 it only re-exports this one. To move, install `slip2sure` and change the
import; nothing else is different.

Requires Node 18 or newer. The package has no runtime dependencies, ships its
own TypeScript declarations, and works from both ES modules and CommonJS:

```js
import { Slip2SureAPI } from "slip2sure"      // ESM
const { Slip2SureAPI } = require("slip2sure")  // CommonJS
```

## Example
### Truemoney
```js
import { Slip2SureAPI } from "slip2sure"
import fs from "fs"

async function main() {
    // Or you can use expressJS (Multer, express-fileupload) for integration
    const file = fs.readFileSync("FILE_PATH")

    const client = new Slip2SureAPI("YOUR_API_KEY")
    const result = await client.scanTruemoneySlip(file)

    console.log(result.info.amount, result.info.paid_at)
}

main()
```

### Bank Slip
```js
import { Slip2SureAPI } from "slip2sure"

async function main() {
    const client = new Slip2SureAPI("YOUR_API_KEY")
    const result = await client.scanBankSlipByPayload("YOUR_QR_CODE")

    console.log(result.info.amount, result.info.sender.displayName)
}

main()
```

### Any slip (auto-detect)
Don't know whether the customer sent a bank slip or a TrueMoney slip? Let the
API read the QR code and tell you. `kind` says which it found and narrows
`info` to that slip's shape; credit is charged for the detected type.

```ts
import { Slip2SureAPI, SlipKind } from "slip2sure"
import fs from "fs"

const client = new Slip2SureAPI("YOUR_API_KEY")
const result = await client.scanSlipByFile(fs.readFileSync("FILE_PATH"))

if (result.kind === SlipKind.BANK) {
    console.log("bank", result.info.amount, result.info.sender.displayName)
} else {
    console.log("truemoney", result.info.amount, result.info.account_from_name)
}
```

A QR code that is neither type is rejected with `ErrorCode.SLIP_INVALID`.

For a TrueMoney slip sent as an image, the API reads both parties' names off
it. Pass `{ includeNames: false }` to `scanSlipByFile`, `scanSlipByBase64` or
`scanSlipByImage` to skip that for a faster answer; `account_from_name` and
`account_to_name` are then `null`. Bank slips ignore the option.

### Check the amount, time, receiver and duplicates

Pass `validate` to any `scan*` method (except `scanTruemoneySlipV1`) and the API
compares the slip with your order:

```ts
const slip = await client.scanSlipByFile(image, {
    validate: {
        amount: order.total,          // or { op: "gte", value: 100 }
        max_age: order.createdAt,     // a Date, or a number of minutes
        receivers: [                  // any one may match
            { account: "1234556780", bank: "KBANK" },
            { promptpay: "0881112222" },
        ],
        check_duplicate: true,        // already verified by your application
    },
})

if (!slip.validate_result?.passed) {
    console.log(slip.validate_result?.failed)  // e.g. ["amount", "duplicate"]
}
```

It only reports. A slip that does not pass is still returned and charged, so
check `passed` yourself. Without `check_duplicate`, `passed: true` does not mean
the slip is unused. Keep `transRef` / `transaction_id` with the order as well:
two requests for the same slip at the same moment can both say it is new.

A condition set to `undefined` (say, a missing `order.total`) is refused with
`VALIDATE_ERROR` rather than skipped. When the API refuses one, `error.details.fields`
says which. All conditions: [docs](https://docs.slip2sure.com/validate).

The default export is still the client class, so `import Slip2SureAPI from
"slip2sure"` keeps working.

## Endpoints

### Slip verification — needs the Application API Key

| Method | API |
| --- | --- |
| `scanTruemoneySlip(image, opts?)` | `POST /truemoney/v3/verifyByFile` |
| `scanTruemoneySlipV1(image, opts?)` | `POST /truemoney/v1/verify` (deprecated) |
| `scanBankSlipByPayload(payload, opts?)` | `POST /bank/v0/verifyByPayload` |
| `scanBankSlipByFile(image, opts?)` | `POST /bank/v0/verifyByFile` |
| `scanBankSlipByBase64(encoded, opts?)` | `POST /bank/v0/verifyByBase64` |
| `scanBankSlipByImage(image, opts?)` | same, base64 encoding the image for you |
| `scanSlipByFile(image, opts?)` | `POST /slip/v1/verifyByFile` (auto-detect) |
| `scanSlipByPayload(payload, opts?)` | `POST /slip/v1/verifyByPayload` (auto-detect) |
| `scanSlipByBase64(encoded, opts?)` | `POST /slip/v1/verifyByBase64` (auto-detect) |
| `scanSlipByImage(image, opts?)` | same, base64 encoding the image for you |
| `getAllTransactions(params?, opts?)` | `GET /transaction/getAllTransactions` |
| `generateQr(input, opts?)` | `POST /qr/v1/generate` |
| `generateQrPng(input, opts?)` | same, returning the PNG file |
| `disableQrLink(id, opts?)` | `DELETE /qr/v1/:id` |

### Account and management — needs the User API Token

| Method | API |
| --- | --- |
| `getUserCredit(opts?)` | `GET /user/credit` |
| `getApplications(opts?)` | `GET /management/application` |
| `getApplication(appId, opts?)` | `GET /management/application/:id` |
| `createApplication(input, opts?)` | `POST /management/application` |
| `updateApplication(appId, input, opts?)` | `PUT /management/application/:id` |
| `deleteApplication(appId, opts?)` | `DELETE /management/application/:id` |
| `getApplicationApiKey(appId, opts?)` | `GET /management/application/:id/api_key` |
| `rotateApplicationApiKey(appId, opts?)` | `POST /management/application/:id/api_key/rotate` |

The two credentials are different things: the Application API Key verifies
slips, and the User API Token manages applications and reads your credit.
Configure both if you use both.

```ts
const client = new Slip2SureAPI("YOUR_API_KEY", {
    userApiToken: "YOUR_USER_API_TOKEN",
})
```

### Bank slip from an image

```ts
const result = await client.scanBankSlipByFile(fs.readFileSync("FILE_PATH"))
```

### Receiving QR codes

Generate a Thai QR Payment code for a customer to pay, optionally with the
amount filled in. It costs no credit: accounts with credit left, a top-up in
the last 30 days, or a post-paid plan are unlimited, and other accounts get 100
free a day.

```ts
import { QrOutput, QrType } from "slip2sure"

// PromptPay to a phone number, with the image as a data URL
const qr = await client.generateQr({
    type: QrType.PROMPTPAY,
    data: { phone: "0812345678" },  // or national_id / ewallet_id
    amount: 150,
    output: QrOutput.BASE64,
})
console.log(qr.payload, qr.image, qr.free_remaining)

// A shop's existing QR code (as text, or a picture of it) with the amount added
const clone = await client.generateQr({
    type: QrType.CLONE,
    data: { image: fs.readFileSync("shop-qr.jpg") },  // or { payload: "000201..." }
    amount: "150.00",
})

// A permanent link for <img src>, closed later with disableQrLink
const link = await client.generateQr({
    type: QrType.TRUEMONEY,
    data: { phone: "0812345678", message: "Order #42" },
    output: QrOutput.URL,
})
await client.disableQrLink(link.id!)

// The image as a PNG file
const { png, payload } = await client.generateQrPng({
    type: QrType.KSHOP,
    data: { shop_id: "KB000000000001" },
    size: 512,
})
fs.writeFileSync("qr.png", png)
```

`QrType` also has `BILLER`, `MAE_MANEE` and `TUNGNGERN`; see the
[API reference](https://docs.slip2sure.com/api/generate-qr) for which `data`
fields each takes. `output: QrOutput.URL` is never retried automatically, so a
gateway error cannot leave a second live link behind.

### Transaction history

```ts
import { SlipType, TransactionStatus } from "slip2sure"

const page = await client.getAllTransactions({
    page: 0,
    size: 50,
    status: TransactionStatus.COMPLETED,
    slip_type: SlipType.BANK_SLIP_VERIFY,
})
for (const item of page.items) {
    console.log(item.id, item.amount, item.status)
}
console.log("last page:", page.pagination.is_end_page)
```

`from`, `to` and `paid_at` accept a `Date` or an ISO 8601 string. Page 0 is a
real page, so passing `page: 0` still sends the filter.

### Credit and applications

```ts
const { credit } = await client.getUserCredit()  // a number, parsed from the
                                                 // API's string

const app = await client.createApplication({
    name: "My store",
    whitelist_ips: ["203.0.113.10"],             // ["*"] allows every IP
})
// app.api_key is returned in full only here, so store it now.
```

## Configuration

```ts
const client = new Slip2SureAPI("YOUR_API_KEY", {
    userApiToken: "",     // needed by the credit and management endpoints
    baseUrl: "https://api.slip2sure.com/api/v0",
    timeout: 30_000,      // ms for the whole call, retries included; 0 disables
    maxRetries: 2,        // 0 disables
    retryBackoff: 500,    // base delay for exponential backoff
    fetch: myFetch,       // your own fetch implementation
    apiVersion: "2026-12-08", // x-api-version; the default is API_VERSION
})
```

### API version

Every request sends `x-api-version: 2026-12-08` (`API_VERSION`), so the answer
does not depend on the version set on the application. Pass
`apiVersion: "2025-02-07"` to keep the old error names. See
[API versions](https://docs.slip2sure.com/api-versions).

The version an application uses for requests *without* the header (other
clients, curl) is its `api_version`: returned by `getApplications()` /
`getApplication()` and set with `createApplication({ ..., api_version })` or
`updateApplication(id, { ..., api_version })`.

Each call takes per-request options too, so one slip can be cancelled or given
its own deadline:

```ts
const controller = new AbortController()
const result = await client.scanBankSlipByPayload("YOUR_QR_CODE", {
    signal: controller.signal,
    timeout: 5_000,
})
```

### Retries

Transient failures are retried with exponential backoff and full jitter, and a
`Retry-After` response header is honoured when present.

Only `408`, `429`, `502`, `503` and `504` are retried, along with connection
errors. `500` is deliberately **not** retried: verification costs credit, and a
request that failed after being processed could otherwise be billed twice.

With `validate.check_duplicate`, only `429` and `503` are retried. After a
connection error, `408`, `502` or `504` the slip may already have been verified,
and a retry would report the customer's new slip as a duplicate. The call fails
instead; if you send the slip again, `is_duplicate` can be `true` because of
your own first attempt.

`createApplication` and `rotateApplicationApiKey` are never retried at all,
whatever the status: a retried gateway error could create a second application
or rotate the key twice and discard the key the first attempt returned.

## Error handling

Every API failure is a `Slip2SureError` carrying `.code`, `.serverMessage` and
`.statusCode`:

```ts
import { Slip2SureAPI, Slip2SureError, ErrorCode } from "slip2sure"

try {
    const result = await client.scanBankSlipByPayload("YOUR_QR_CODE")
} catch (error) {
    if (error instanceof Slip2SureError) {
        switch (error.code) {
            case ErrorCode.CREDIT_INSUFFICIENT:
                break // out of credit
            case ErrorCode.SLIP_PENDING:
                // not confirmed yet: retry the same slip after error.retryAfter seconds
                break
            case ErrorCode.SLIP_NOT_EXIST:
                break // not a real slip
            default:
                console.log(error.code, error.serverMessage, error.statusCode)
        }
    }
}
```

`ErrorCode` carries every documented code. A code this SDK predates still
arrives intact in `error.code` rather than being flattened to `UNKNOWN_ERROR`.

API version `2026-12-08` renamed two codes: `SLIP_BBL_PENDING` → `SLIP_PENDING`
and `CREDIT_INSUFFIENCT` → `CREDIT_INSUFFICIENT`. `error.is()` matches either
name, so `error.is(ErrorCode.SLIP_PENDING)` also catches the old one; a
`switch` on `error.code` sees the name the API sent.

Post-paid Partner accounts can get `ACCOUNT_SUSPENDED` (an invoice is
overdue) or `CREDIT_LIMIT_REACHED` (the credit limit is used up); neither is
charged. Generating QR codes can fail with `QR_FREE_LIMIT_REACHED` (today's
free quota is used up; `error.details` has `limit` and `reset_at`),
`RATE_LIMITED` (once the SDK's own retries run out; wait `error.retryAfter`
seconds), or, for `CLONE`, `QR_NOT_FOUND`, `QR_NOT_THAI_PAYMENT`,
`QR_AMOUNT_LOCKED` and `QR_CRC_INVALID`.

`SLIP_PENDING` (HTTP 404) is worth handling on its own: the bank or TrueMoney
has not confirmed the transfer yet, and the same slip succeeds on a later
attempt. The SDK does not retry it. Wait `error.retryAfter` seconds and send it
again; `error.details` holds `charged`, `next_check_at`, `checks_left` and, for
bank slips, `bank_code`. `error.isPending()` is a shortcut.

## Migrating from v1

- **The package now ships type declarations.** `declaration` was never enabled,
  so v1 published no `.d.ts` at all and every import resolved to `any`.
- **`Slip2SureError` and `ErrorCode` are exported.** v1 exported only the
  default class, so there was no way to catch the SDK's own error type.
- **`image-type` and `undici` are gone.** `image-type` v5 is ESM-only and the
  package compiled to CommonJS, so `require`ing it threw `ERR_REQUIRE_ESM` on
  Node below 22.12. Image detection is now built in and the package has no
  runtime dependencies.
- **`postinstall` became `prepare`.** v1 ran `tsc` on every consumer install,
  which fails wherever TypeScript is not a dependency.
- **`proxy.type` and `account.type` were swapped.** `proxy` is the PromptPay
  proxy (`NATID`, `MSISDN`, `EWALLETID`, `BILLERID`) and `account` is the bank
  account (`BANKAC`); v1 had the two unions the wrong way round.
- **Nullable fields are typed as nullable.** `ref1`, `ref2`, `ref3`,
  `paidLocalCurrency`, `countryCode`, `toMerchantId` and both account `type` and
  `value` fields can be `null`.
- **`ISlip2SureBankSlipAccount` gained `name`.** The Python SDK already
  modelled it, so some responses carry it, but it is not in the public bank
  slip docs; it is typed `string | null` and will simply be null when absent.
- **`scanTruemoneySlip` now calls the v2 endpoint**, which also returns
  `info.payload`, `info.account_from_name` and `info.account_to_name`. The v1
  endpoint is still reachable as `scanTruemoneySlipV1`.
- **Non-PNG/JPEG uploads now fail locally** with `FILE_NOT_SUPPORTED`.
- **There is now a 30 second default timeout.** v1 had none, so a hung
  connection blocked forever.

Interfaces and nested types are exported by name as well, so a response shape
can be referenced directly:

```ts
import type { ISlip2SureBankslip, ISlip2SureProxyType } from "slip2sure"
```

## Tests
```sh
npm test
```

## LICENSE
[MIT](./LICENSE)
