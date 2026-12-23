/** Tests for `validate`, run with `npm test`. */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AmountOp, ErrorCode, Slip2SureAPI, Slip2SureError, type IValidateInput } from "../src/index";

const PNG = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(64),
]);
const RESULT = { passed: false, failed: ["amount"], receiver_index: 0, is_duplicate: null };
const OK = { credit: { before: 1, usage: 1, after: 0 }, is_exist: false, info: {}, validate_result: RESULT };

interface Call {
    path: string;
    body: FormData | string;
}

/** A client whose calls are recorded and answered by `answer`. */
function setup(answer: (attempt: number) => Response = () => Response.json(OK)) {
    const calls: Call[] = [];
    const client = new Slip2SureAPI("KEY", {
        baseUrl: "http://api.test",
        retryBackoff: 1,
        fetch: (async (url: string, init: { body: FormData | string }) => {
            calls.push({ path: url.replace("http://api.test", ""), body: init.body });
            return answer(calls.length);
        }) as never,
    });
    return { client, calls };
}

const sent = ({ body }: Call) =>
    typeof body === "string" ? JSON.parse(body).validate : JSON.parse(String(body.get("validate")));

describe("validate", () => {
    const validate: IValidateInput = {
        amount: { op: AmountOp.GTE, value: 100.5 },
        max_age: 30,
        receivers: [{ account: "1234556780", bank: "KBANK" }, { promptpay: "0881112222", name: ["ก ข", "A B"] }],
        check_duplicate: true,
    };

    it("is sent by every method and its result returned", async () => {
        const { client, calls } = setup();
        const results = [
            await client.scanBankSlipByPayload("QR", { validate }),
            await client.scanBankSlipByFile(PNG, { validate }),
            await client.scanBankSlipByBase64("QUJD", { validate }),
            await client.scanBankSlipByImage(PNG, { validate }),
            await client.scanTruemoneySlip(PNG, { validate }),
            await client.scanSlipByPayload("QR", { validate }),
            await client.scanSlipByFile(PNG, { validate }),
            await client.scanSlipByBase64("QUJD", { validate }),
            await client.scanSlipByImage(PNG, { validate }),
        ];
        assert.equal(calls.length, results.length);
        for (const call of calls) assert.deepEqual(sent(call), validate, call.path);
        for (const result of results) assert.deepEqual(result.validate_result, RESULT);
    });

    it("is left out when not given", async () => {
        const { client, calls } = setup();
        await client.scanSlipByPayload("QR");
        await client.scanSlipByFile(PNG);
        assert.equal(calls[0]!.body, '{"payload":"QR"}');
        assert.equal((calls[1]!.body as FormData).has("validate"), false);
    });

    it("sends a Date as a time with an offset", async () => {
        const { client, calls } = setup();
        const max_age = new Date("2026-12-22T14:00:00+07:00");
        await client.scanSlipByPayload("QR", { validate: { max_age } });
        assert.deepEqual(sent(calls[0]!), { max_age: "2026-12-22T07:00:00.000Z" });
    });

    it("refuses a condition that would silently disappear", async () => {
        const { client, calls } = setup();
        const order: { total?: number } = {};
        for (const bad of [{ amount: order.total, check_duplicate: true }, { max_age: new Date("nope") }]) {
            await assert.rejects(
                client.scanSlipByPayload("QR", { validate: bad }),
                (error: Slip2SureError) => error.is(ErrorCode.VALIDATE_ERROR),
            );
        }
        assert.equal(calls.length, 0);
    });
});

describe("retry with check_duplicate", () => {
    const failOnce = (failure: () => Response) => (attempt: number) => (attempt === 1 ? failure() : Response.json(OK));
    const status = (code: number) => () => Response.json({ result: "SERVICE_ERROR" }, { status: code });
    const lost = () => {
        throw new TypeError("socket hang up");
    };
    const failures: [string, () => Response, number][] = [
        ["connection error", lost, 1],
        ["408", status(408), 1],
        ["502", status(502), 1],
        ["504", status(504), 1],
        ["429", status(429), 2],
        ["503", status(503), 2],
    ];

    for (const [name, failure, attempts] of failures) {
        it(`${name}: ${attempts === 1 ? "not retried, the slip may be verified" : "retried"}`, async () => {
            for (const scan of ["payload", "file"] as const) {
                const { client, calls } = setup(failOnce(failure));
                const options = { validate: { check_duplicate: true } };
                const call = scan === "payload" ? client.scanSlipByPayload("QR", options) : client.scanSlipByFile(PNG, options);
                if (attempts === 1) await assert.rejects(call, Slip2SureError);
                else await call;
                assert.equal(calls.length, attempts);
            }
        });

        it(`${name}: still retried without check_duplicate`, async () => {
            const { client, calls } = setup(failOnce(failure));
            await client.scanSlipByPayload("QR", { validate: { amount: 100 } });
            assert.equal(calls.length, 2);
        });
    }
});
