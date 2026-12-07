/** Tests for the endpoints added in 2.0, run with `npm test`. */

import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { AddressInfo } from "node:net";
import { after, describe, it } from "node:test";

import Slip2SureAPI, {
    API_VERSION,
    ErrorCode,
    Slip2SureError,
    SlipKind,
    SlipType,
    TransactionStatus,
} from "../src/index";

type Handler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;
const servers: Server[] = [];
after(() => {
    for (const server of servers) server.close();
});

interface Seen {
    method?: string;
    path?: string;
    query?: URLSearchParams;
    auth?: string;
    apiKey?: string;
    apiVersion?: string;
    body?: string;
}

async function serve(handler: Handler): Promise<{ url: string; seen: Seen }> {
    const seen: Seen = {};
    const server = createServer((req, res) => {
        const parsed = new URL(req.url ?? "/", "http://localhost");
        seen.method = req.method;
        seen.path = parsed.pathname;
        seen.query = parsed.searchParams;
        seen.auth = req.headers.authorization;
        seen.apiKey = req.headers["x-api-key"] as string | undefined;
        seen.apiVersion = req.headers["x-api-version"] as string | undefined;
        void (async () => {
            const chunks: Buffer[] = [];
            for await (const chunk of req) chunks.push(chunk as Buffer);
            seen.body = Buffer.concat(chunks).toString("latin1");
            try {
                await handler(req, res);
            } catch (cause) {
                res.statusCode = 599;
                res.end(String(cause));
            }
        })();
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    return { url: `http://127.0.0.1:${port}`, seen };
}

function json(res: ServerResponse, status: number, body: unknown): void {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(body));
}

function client(url: string, options: Record<string, unknown> = {}): Slip2SureAPI {
    return new Slip2SureAPI("KEY", { baseUrl: url, retryBackoff: 1, ...options });
}

/** A minimal valid PNG header, enough for magic-byte detection. */
const PNG = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(64),
]);

const BANK_OK = {
    credit: { before: 10, usage: 1, after: 9 },
    is_exist: false,
    info: {
        payload: "P",
        transRef: "R1",
        ref1: null,
        ref2: null,
        ref3: null,
        transDate: "20250101",
        transTime: "10:00",
        transDateTime: "2025-02-07T14:00:30+07:00",
        sender: {
            displayName: "A",
            name: null,
            proxy: { type: null, value: null },
            account: { type: "BANKAC", value: "1234" },
        },
        receiver: {
            displayName: "B",
            name: null,
            proxy: { type: "BILLERID", value: "0107536999999999" },
            account: { type: null, value: null },
        },
        amount: 100.5,
        transFeeAmount: 0,
        paidLocalAmount: 100,
        paidLocalCurrency: "764",
        countryCode: "TH",
        toMerchantId: "",
    },
};

const TRUEMONEY_V2_OK = {
    credit: { before: 1000, usage: 1, after: 999 },
    is_exist: false,
    info: {
        payload: "00441999",
        transaction_id: "50099999999999",
        paid_at: "2025-02-07T14:00:30+07:00",
        amount: 1000.25,
        account_from_mobile: "XXXXXX8888",
        account_from_name: "นายสหกิจ สม***",
        account_to_mobile: "XXXXXX9999",
        account_to_name: "นายกรมยัก นาระ",
    },
};

const TRANSACTIONS_OK = {
    result: "SUCCESS",
    items: [
        {
            id: "id-1",
            created_at: "2026-07-08T17:38:39.744917",
            paid_at: "2026-07-08T11:49:55",
            transfer_id: "004.0X",
            type: "BANK_SLIP_VERIFY",
            status: "COMPLETED",
            amount: 70,
            error_code: null,
            error_message: null,
            fee: 0,
            ref1: "REF001",
            ref2: "REF002",
            ref3: "",
            receiver: {
                account: { type: null, value: null },
                name: "คุณมานี มีสุข",
                bank: { name: null, code: null, proxy: "EWALLETID" },
            },
            sender: {
                account: { type: "BANKAC", value: "xxx-x-x1234-x" },
                name: "นาย สมชาย ใ.",
                bank: { name: "ธนาคารกสิกรไทย", code: "004", proxy: null },
            },
        },
        {
            id: "id-2",
            created_at: "2026-07-08T16:43:30.666779",
            paid_at: null,
            transfer_id: null,
            type: "BANK_SLIP_VERIFY",
            status: "FAIL",
            amount: 0,
            error_code: "SLIP_INVALID",
            error_message: "Slip invalid",
            fee: 0,
            ref1: null,
            ref2: null,
            ref3: null,
            sender: null,
            receiver: null,
        },
    ],
    pagination: {
        current_page: 0,
        current_size: 20,
        total_page: 0,
        total_size: 2,
        is_end_page: true,
        is_start_page: true,
        is_empty_page: false,
    },
};

const APP_OK = {
    id: "app-1",
    name: "My store stop (V2)",
    description: "",
    usage: 50,
    whitelist_ips: ["203.0.113.10"],
    api_version: "2026-12-08",
    created_at: "2025-02-14T16:14:30.322Z",
    updated_at: "2025-02-14T16:14:30.322Z",
};

describe("truemoney versions", () => {
    it("defaults to v2 and exposes the fields v1 lacks", async () => {
        const { url, seen } = await serve((_req, res) => json(res, 200, TRUEMONEY_V2_OK));
        const result = await client(url).scanTruemoneySlip(PNG);

        assert.equal(seen.path, "/truemoney/v2/verify");
        assert.equal(result.info.payload, "00441999");
        assert.equal(result.info.account_from_name, "นายสหกิจ สม***");
        assert.equal(result.info.account_to_name, "นายกรมยัก นาระ");
        assert.equal(result.info.amount, 1000.25);
        assert.match(seen.body ?? "", /Content-Type: image\/png/);
    });

    it("still exposes v1", async () => {
        const { url, seen } = await serve((_req, res) =>
            json(res, 200, {
                credit: { before: 2, usage: 1, after: 1 },
                is_exist: false,
                info: {
                    transaction_id: "T1",
                    paid_at: "2025-01-01T10:00:00Z",
                    amount: 25,
                    account_from_mobile: null,
                    account_to_mobile: "08x",
                },
            }),
        );
        const result = await client(url).scanTruemoneySlipV1(PNG);
        assert.equal(seen.path, "/truemoney/v1/verify");
        assert.equal(result.info.payload, undefined);
    });
});

describe("bank slip variants", () => {
    it("uploads a file to verifyByFile", async () => {
        const { url, seen } = await serve((_req, res) => json(res, 200, BANK_OK));
        const result = await client(url).scanBankSlipByFile(PNG);

        assert.equal(seen.path, "/bank/v0/verifyByFile");
        assert.match(seen.body ?? "", /name="image"/);
        assert.equal(result.info.amount, 100.5);
        // The docs show proxy on the receiver and account on the sender.
        assert.equal(result.info.receiver.proxy.type, "BILLERID");
        assert.equal(result.info.sender.account.type, "BANKAC");
    });

    it("sends base64 and strips a data URL prefix", async () => {
        const { url, seen } = await serve((_req, res) => json(res, 200, BANK_OK));
        const api = client(url);

        await api.scanBankSlipByBase64("QUJD");
        assert.equal(seen.path, "/bank/v0/verifyByBase64");
        assert.deepEqual(JSON.parse(seen.body ?? "{}"), { payload: "QUJD" });

        await api.scanBankSlipByBase64("data:image/png;base64,QUJD");
        assert.deepEqual(JSON.parse(seen.body ?? "{}"), { payload: "QUJD" });

        await assert.rejects(
            () => api.scanBankSlipByBase64("   "),
            (error: Slip2SureError) => error.code === ErrorCode.VALIDATE_ERROR,
        );
    });

    it("encodes an image for the caller", async () => {
        const { url, seen } = await serve((_req, res) => json(res, 200, BANK_OK));
        const api = client(url);

        await api.scanBankSlipByImage(PNG);
        const sent = JSON.parse(seen.body ?? "{}").payload as string;
        assert.ok(sent.startsWith("iVBORw0KGgo"), sent.slice(0, 20));
        assert.equal(sent, PNG.toString("base64"));

        await assert.rejects(
            () => api.scanBankSlipByImage(Buffer.from("%PDF-1.4 not an image")),
            (error: Slip2SureError) => error.code === ErrorCode.FILE_NOT_SUPPORTED,
        );
    });
});

describe("user credit", () => {
    it("parses the string balance and uses a bearer token", async () => {
        const { url, seen } = await serve((_req, res) =>
            json(res, 200, { credit: "36.85" }),
        );
        const result = await client(url, { userApiToken: "USER_TOKEN" }).getUserCredit();

        assert.equal(seen.path, "/user/credit");
        assert.equal(seen.auth, "Bearer USER_TOKEN");
        // The API key must not leak onto a user-token call.
        assert.equal(seen.apiKey, undefined);
        assert.equal(result.credit, 36.85);
        assert.equal(typeof result.credit, "number");
    });

    it("requires a user token", async () => {
        const { url } = await serve(() => assert.fail("should not have been called"));
        await assert.rejects(
            () => client(url).getUserCredit(),
            (error: Slip2SureError) => error.code === ErrorCode.UNAUTHORIZED,
        );
    });

    it("rejects a non-numeric balance", async () => {
        const { url } = await serve((_req, res) => json(res, 200, { credit: "oops" }));
        await assert.rejects(() =>
            client(url, { userApiToken: "T" }).getUserCredit(),
        );
    });
});

describe("transactions", () => {
    it("parses offsetless timestamps and null parties", async () => {
        const { url, seen } = await serve((_req, res) =>
            json(res, 200, TRANSACTIONS_OK),
        );
        const result = await client(url).getAllTransactions();

        assert.equal(seen.path, "/transaction/getAllTransactions");
        assert.equal(seen.query?.toString(), "");
        assert.equal(result.items.length, 2);

        const [first, second] = result.items;
        assert.equal(first.status, TransactionStatus.COMPLETED);
        assert.equal(first.type, SlipType.BANK_SLIP_VERIFY);
        assert.equal(first.sender?.bank.code, "004");
        assert.equal(first.receiver?.bank.proxy, "EWALLETID");
        assert.equal(second.sender, null);
        assert.equal(second.paid_at, null);
        assert.equal(second.error_code, "SLIP_INVALID");
        assert.equal(result.pagination.is_end_page, true);
        assert.equal(result.pagination.total_size, 2);
    });

    it("sends filters including page 0 and omits unset ones", async () => {
        const { url, seen } = await serve((_req, res) =>
            json(res, 200, TRANSACTIONS_OK),
        );
        await client(url).getAllTransactions({
            page: 0,
            size: 50,
            from: new Date("2026-07-01T00:00:00Z"),
            slip_type: SlipType.TRUEMONEY_P2P,
            status: TransactionStatus.FAIL,
        });

        // Page 0 is a real page, so a zero must still be sent.
        assert.equal(seen.query?.get("page"), "0");
        assert.equal(seen.query?.get("size"), "50");
        assert.equal(seen.query?.get("from"), "2026-07-01T00:00:00.000Z");
        assert.equal(seen.query?.get("slip_type"), "TRUEMONEY_P2P");
        assert.equal(seen.query?.get("status"), "FAIL");
        assert.equal(seen.query?.has("to"), false);
        assert.equal(seen.query?.has("paid_at"), false);
    });
});

describe("application management", () => {
    const start = async () =>
        serve((req, res) => {
            const path = new URL(req.url ?? "/", "http://x").pathname;
            if (req.method === "DELETE") {
                res.statusCode = 204;
                res.end(); // no body at all
                return;
            }
            if (path.endsWith("/api_key") || path.endsWith("/rotate")) {
                json(res, 200, { api_key: "NEW_KEY" });
                return;
            }
            if (req.method === "GET" && path === "/management/application") {
                json(res, 200, [APP_OK]);
                return;
            }
            if (req.method === "POST") {
                json(res, 200, { ...APP_OK, api_key: "CREATED_KEY" });
                return;
            }
            json(res, 200, APP_OK);
        });

    it("runs the full lifecycle", async () => {
        const { url, seen } = await start();
        const api = client(url, { userApiToken: "USER_TOKEN" });

        const apps = await api.getApplications();
        assert.equal(apps.length, 1);
        assert.equal(apps[0].id, "app-1");
        assert.deepEqual(apps[0].whitelist_ips, ["203.0.113.10"]);
        assert.equal(apps[0].api_version, "2026-12-08");
        assert.equal(seen.auth, "Bearer USER_TOKEN");

        const app = await api.getApplication("app-1");
        assert.equal(seen.path, "/management/application/app-1");
        assert.equal(app.usage, 50);

        const created = await api.createApplication({
            name: "My store stop (V2)",
            whitelist_ips: ["203.0.113.10"],
        });
        assert.equal(seen.method, "POST");
        assert.equal(created.api_key, "CREATED_KEY");
        // description defaults rather than being omitted.
        assert.deepEqual(JSON.parse(seen.body ?? "{}"), {
            name: "My store stop (V2)",
            description: "",
            whitelist_ips: ["203.0.113.10"],
        });

        await api.updateApplication("app-1", { name: "My store stop (V3)" });
        assert.equal(seen.method, "PUT");
        assert.equal(seen.path, "/management/application/app-1");
        // api_version is sent only when given (left out = unchanged).
        assert.equal("api_version" in JSON.parse(seen.body ?? "{}"), false);

        await api.updateApplication("app-1", { name: "V4", api_version: "2025-02-07" });
        assert.equal(JSON.parse(seen.body ?? "{}").api_version, "2025-02-07");

        const key = await api.getApplicationApiKey("app-1");
        assert.equal(key.api_key, "NEW_KEY");
        assert.equal(seen.path, "/management/application/app-1/api_key");

        const rotated = await api.rotateApplicationApiKey("app-1");
        assert.equal(rotated.api_key, "NEW_KEY");
        assert.equal(seen.path, "/management/application/app-1/api_key/rotate");

        // 204 with no body must not be treated as a parse failure.
        assert.equal(await api.deleteApplication("app-1"), undefined);
        assert.equal(seen.method, "DELETE");
    });

    it("rejects a bad application ID", async () => {
        const { url } = await start();
        const api = client(url, { userApiToken: "T" });
        for (const bad of ["", "a/b"]) {
            await assert.rejects(
                () => api.getApplication(bad),
                (error: Slip2SureError) => error.code === ErrorCode.VALIDATE_ERROR,
            );
        }
    });

    it("requires a user token", async () => {
        const { url } = await serve(() => assert.fail("should not have been called"));
        await assert.rejects(
            () => client(url).getApplications(),
            (error: Slip2SureError) => error.code === ErrorCode.UNAUTHORIZED,
        );
    });
});

describe("retry safety for mutating calls", () => {
    const countCalls = async (
        call: (api: Slip2SureAPI) => Promise<unknown>,
    ): Promise<number> => {
        let calls = 0;
        const { url } = await serve((_req, res) => {
            calls++;
            json(res, 502, { result: "SERVER_ERROR", message: "gateway" });
        });
        await assert.rejects(() => call(client(url, { userApiToken: "T" })));
        return calls;
    };

    it("never retries create or rotate", async () => {
        // A retried gateway error could duplicate the application or discard
        // the key the first attempt issued.
        assert.equal(await countCalls((api) => api.createApplication({ name: "n" })), 1);
        assert.equal(
            await countCalls((api) => api.rotateApplicationApiKey("app-1")),
            1,
        );
    });

    it("retries reads", async () => {
        assert.equal(await countCalls((api) => api.getApplications()), 3);
        assert.equal(await countCalls((api) => api.getUserCredit()), 3);
    });
});

describe("error codes added in 2.0", () => {
    it("surfaces each new code", async () => {
        for (const code of [
            ErrorCode.IP_NOT_ALLOWED,
            ErrorCode.SLIP_QRCODE_NOT_EXIST,
            ErrorCode.SLIP_BBL_PENDING,
            ErrorCode.TRANSACTION_NOT_EXIST,
        ]) {
            const { url } = await serve((_req, res) =>
                json(res, 403, { result: code, message: "m" }),
            );
            await assert.rejects(
                () => client(url).scanBankSlipByPayload("QR"),
                (error: Slip2SureError) => {
                    assert.equal(error.code, code);
                    assert.equal(error.statusCode, 403);
                    return true;
                },
            );
        }
    });
});

describe("auto-detect slip", () => {
    const DETECTED_BANK = { kind: "bank", ...BANK_OK };
    const DETECTED_TMN = { kind: "truemoney", ...TRUEMONEY_V2_OK };

    it("uploads a file to /slip/v1/verifyByFile and narrows a bank slip", async () => {
        const { url, seen } = await serve((_req, res) => json(res, 200, DETECTED_BANK));
        const result = await client(url).scanSlipByFile(PNG);

        assert.equal(seen.method, "POST");
        assert.equal(seen.path, "/slip/v1/verifyByFile");
        assert.match(seen.body ?? "", /name="image"/);
        assert.equal(result.kind, SlipKind.BANK);
        if (result.kind !== SlipKind.BANK) throw new Error("unreachable");
        assert.equal(result.info.transRef, "R1");
        assert.equal(result.credit.usage, 1);
    });

    it("sends a payload and narrows a TrueMoney slip", async () => {
        const { url, seen } = await serve((_req, res) => json(res, 200, DETECTED_TMN));
        const result = await client(url).scanSlipByPayload("QR");

        assert.equal(seen.path, "/slip/v1/verifyByPayload");
        assert.deepEqual(JSON.parse(seen.body ?? "{}"), { payload: "QR" });
        assert.equal(result.kind, SlipKind.TRUEMONEY);
        if (result.kind !== SlipKind.TRUEMONEY) throw new Error("unreachable");
        assert.equal(result.info.account_from_name, "นายสหกิจ สม***");
    });

    it("sends base64, strips a data URL prefix and encodes images", async () => {
        const { url, seen } = await serve((_req, res) => json(res, 200, DETECTED_BANK));
        const api = client(url);

        await api.scanSlipByBase64("data:image/jpeg;base64,QUJD");
        assert.equal(seen.path, "/slip/v1/verifyByBase64");
        assert.deepEqual(JSON.parse(seen.body ?? "{}"), { payload: "QUJD" });

        await api.scanSlipByImage(PNG);
        assert.equal(seen.path, "/slip/v1/verifyByBase64");
        assert.equal(JSON.parse(seen.body ?? "{}").payload, PNG.toString("base64"));
    });

    it("rejects empty input before calling the API", async () => {
        const api = client("http://127.0.0.1:9");
        await assert.rejects(
            () => api.scanSlipByPayload(""),
            (error: Slip2SureError) => error.code === ErrorCode.VALIDATE_ERROR,
        );
        await assert.rejects(
            () => api.scanSlipByBase64("  "),
            (error: Slip2SureError) => error.code === ErrorCode.VALIDATE_ERROR,
        );
    });

    it("surfaces SLIP_INVALID for a slip that is neither type", async () => {
        const { url } = await serve((_req, res) =>
            json(res, 400, { result: "SLIP_INVALID", message: "Slip invalid." }),
        );
        await assert.rejects(
            () => client(url).scanSlipByPayload("NOT-A-SLIP"),
            (error: Slip2SureError) =>
                error.code === ErrorCode.SLIP_INVALID && error.statusCode === 400,
        );
    });
});

describe("API version 2026-12-08", () => {
    const PENDING = {
        result: "SLIP_PENDING",
        message: "The bank / TrueMoney has not confirmed this transfer yet. Please retry after 95 seconds.",
        bank_code: "002",
        charged: false,
        retry_after: 95,
        next_check_at: "2026-12-07T07:03:00.000Z",
        checks_left: 5,
    };

    it("sends x-api-version on API key and User API Token calls", async () => {
        assert.equal(API_VERSION, "2026-12-08");
        const { url, seen } = await serve((_req, res) => json(res, 200, BANK_OK));
        await client(url).scanBankSlipByPayload("QR");
        assert.equal(seen.apiVersion, "2026-12-08");

        const user = await serve((_req, res) => json(res, 200, { credit: "1.00" }));
        await client(user.url, { userApiToken: "TOKEN" }).getUserCredit();
        assert.equal(user.seen.apiVersion, "2026-12-08");
    });

    it("lets a client pin another version", async () => {
        const { url, seen } = await serve((_req, res) => json(res, 200, BANK_OK));
        await client(url, { apiVersion: "2025-02-07" }).scanBankSlipByPayload("QR");
        assert.equal(seen.apiVersion, "2025-02-07");
    });

    it("SLIP_PENDING carries retryAfter and the pending details, and is not retried", async () => {
        let calls = 0;
        const { url } = await serve((_req, res) => {
            calls++;
            res.setHeader("Retry-After", "95");
            res.setHeader("x-api-version", "2026-12-08");
            json(res, 404, PENDING);
        });
        await assert.rejects(
            () => client(url).scanBankSlipByPayload("QR"),
            (error: Slip2SureError) => {
                assert.equal(error.code, ErrorCode.SLIP_PENDING);
                assert.ok(error.isPending());
                assert.ok(error.is(ErrorCode.SLIP_BBL_PENDING));
                assert.equal(error.retryAfter, 95);
                assert.equal(error.apiVersion, "2026-12-08");
                assert.deepEqual(error.details, {
                    bank_code: "002",
                    charged: false,
                    retry_after: 95,
                    next_check_at: "2026-12-07T07:03:00.000Z",
                    checks_left: 5,
                });
                return true;
            },
        );
        assert.equal(calls, 1);
    });

    it("takes retryAfter from the header when the body has none", async () => {
        const { url } = await serve((_req, res) => {
            res.setHeader("Retry-After", "30");
            json(res, 404, { result: "SLIP_BBL_PENDING", message: "m" });
        });
        await assert.rejects(
            () => client(url, { apiVersion: "2025-02-07" }).scanBankSlipByPayload("QR"),
            (error: Slip2SureError) => {
                assert.ok(error.isPending());
                assert.ok(error.is(ErrorCode.SLIP_PENDING));
                assert.equal(error.retryAfter, 30);
                return true;
            },
        );
    });

    it("old and new credit codes match each other", async () => {
        for (const code of ["CREDIT_INSUFFICIENT", "CREDIT_INSUFFIENCT"]) {
            const { url } = await serve((_req, res) => json(res, 402, { result: code, message: "m" }));
            await assert.rejects(
                () => client(url).scanBankSlipByPayload("QR"),
                (error: Slip2SureError) => {
                    assert.equal(error.code, code);
                    assert.ok(error.is(ErrorCode.CREDIT_INSUFFICIENT));
                    assert.ok(error.is(ErrorCode.CREDIT_INSUFFIENCT));
                    assert.ok(!error.isPending());
                    assert.equal(error.retryAfter, undefined);
                    return true;
                },
            );
        }
    });
});
