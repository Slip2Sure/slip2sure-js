/**
 * Tests for the Slip2Sure client, run with `npm test`.
 *
 * Uses node:test and a real http server, so the suite needs no mocking
 * library and exercises the same code path a consumer would.
 */

import assert from "node:assert/strict";
import { createServer, type Server, type IncomingMessage, type ServerResponse } from "node:http";
import { AddressInfo } from "node:net";
import { after, describe, it } from "node:test";
import { deflateSync } from "node:zlib";
import { crc32 } from "node:zlib";

import Slip2SureAPI, { ErrorCode, Slip2SureError } from "../src/index";

type Handler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;

const servers: Server[] = [];

after(() => {
    for (const server of servers) server.close();
});

/** Starts a server routing everything to `handler` and returns its base URL. */
async function serve(handler: Handler): Promise<string> {
    const server = createServer((req, res) => {
        void (async () => {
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
    return `http://127.0.0.1:${port}`;
}

function json(res: ServerResponse, status: number, body: unknown): void {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks);
}

function client(baseUrl: string, options: Record<string, unknown> = {}): Slip2SureAPI {
    return new Slip2SureAPI("KEY", { baseUrl, retryBackoff: 1, ...options });
}

/** A minimal valid PNG, to exercise magic-byte detection. */
function pngBytes(): Buffer {
    const chunk = (kind: string, data: Buffer): Buffer => {
        const len = Buffer.alloc(4);
        len.writeUInt32BE(data.length);
        const body = Buffer.concat([Buffer.from(kind, "ascii"), data]);
        const sum = Buffer.alloc(4);
        sum.writeUInt32BE(crc32(body));
        return Buffer.concat([len, body, sum]);
    };
    const ihdr = Buffer.concat([
        Buffer.from([0, 0, 0, 1, 0, 0, 0, 1]),
        Buffer.from([8, 0, 0, 0, 0]),
    ]);
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk("IHDR", ihdr),
        chunk("IDAT", deflateSync(Buffer.from([0, 0]))),
        chunk("IEND", Buffer.alloc(0)),
    ]);
}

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
        transDateTime: "2025-01-01T10:00:00Z",
        sender: {
            displayName: "A",
            name: "Alice",
            proxy: { type: "MSISDN", value: "08x" },
            account: { type: "BANKAC", value: "1234" },
        },
        receiver: {
            displayName: "B",
            name: null,
            proxy: { type: null, value: null },
            account: { type: "BANKAC", value: "5678" },
        },
        amount: 100.5,
        transFeeAmount: 0,
        paidLocalAmount: 0,
        paidLocalCurrency: "THB",
        countryCode: "TH",
        toMerchantId: "M1",
    },
};

const TRUEMONEY_OK = {
    credit: { before: 2, usage: 1, after: 1 },
    is_exist: false,
    info: {
        transaction_id: "T1",
        paid_at: "2025-01-01T10:00:00Z",
        amount: 25.75,
        account_from_mobile: null,
        account_to_mobile: "08x",
    },
};

describe("scanBankSlipByPayload", () => {
    it("sends the key and payload and parses the response", async () => {
        let apiKey: string | undefined;
        let body = "";
        const url = await serve(async (req, res) => {
            apiKey = req.headers["x-api-key"] as string;
            body = (await readBody(req)).toString();
            json(res, 200, BANK_OK);
        });

        const result = await client(url).scanBankSlipByPayload("QR");

        assert.equal(apiKey, "KEY");
        assert.deepEqual(JSON.parse(body), { payload: "QR" });
        assert.equal(result.info.amount, 100.5);
        assert.equal(result.credit.after, 9);
        assert.equal(result.info.sender.name, "Alice");
        assert.equal(result.info.sender.proxy.type, "MSISDN");
        assert.equal(result.info.sender.account.type, "BANKAC");
    });

    it("rejects an empty payload without a request", async () => {
        const url = await serve(() => assert.fail("should not have been called"));
        await assert.rejects(
            () => client(url).scanBankSlipByPayload(""),
            (error: Slip2SureError) => {
                assert.ok(error instanceof Slip2SureError);
                assert.equal(error.code, ErrorCode.VALIDATE_ERROR);
                return true;
            },
        );
    });
});

describe("scanTruemoneySlip", () => {
    it("uploads the image and rebuilds the body on retry", async () => {
        let calls = 0;
        let size = 0;
        let contentType = "";
        const url = await serve(async (req, res) => {
            calls++;
            if (calls === 1) {
                json(res, 503, { result: "SERVICE_ERROR", message: "down" });
                return;
            }
            const raw = (await readBody(req)).toString("latin1");
            size = raw.length;
            contentType = /Content-Type: (\S+)/.exec(raw)?.[1] ?? "";
            json(res, 200, TRUEMONEY_OK);
        });

        const result = await client(url).scanTruemoneySlip(pngBytes());

        assert.equal(calls, 2);
        assert.equal(contentType, "image/png");
        // The retried attempt must carry the image, not an exhausted body.
        assert.ok(size > 100, `retried body was ${size} bytes`);
        assert.equal(result.info.amount, 25.75);
        assert.equal(result.info.account_from_mobile, null);
    });

    it("rejects a non-image and an empty buffer without a request", async () => {
        const url = await serve(() => assert.fail("should not have been called"));
        const api = client(url);

        await assert.rejects(
            () => api.scanTruemoneySlip(Buffer.from("%PDF-1.4 not an image")),
            (error: Slip2SureError) => error.code === ErrorCode.FILE_NOT_SUPPORTED,
        );
        await assert.rejects(
            () => api.scanTruemoneySlip(Buffer.alloc(0)),
            (error: Slip2SureError) => error.code === ErrorCode.FILE_REQUIRED,
        );
    });

    it("accepts a JPEG", async () => {
        let contentType = "";
        const url = await serve(async (req, res) => {
            const raw = (await readBody(req)).toString("latin1");
            contentType = /Content-Type: (\S+)/.exec(raw)?.[1] ?? "";
            json(res, 200, TRUEMONEY_OK);
        });
        await client(url).scanTruemoneySlip(
            Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]),
        );
        assert.equal(contentType, "image/jpeg");
    });
});

describe("errors", () => {
    const failWith = async (
        status: number,
        body: unknown,
        options: Record<string, unknown> = {},
    ): Promise<Slip2SureError> => {
        const url = await serve((_req, res) => {
            if (typeof body === "string") {
                res.statusCode = status;
                res.setHeader("Content-Type", "text/html");
                res.end(body);
                return;
            }
            json(res, status, body);
        });
        try {
            await client(url, options).scanBankSlipByPayload("QR");
        } catch (error) {
            return error as Slip2SureError;
        }
        assert.fail("expected a rejection");
    };

    it("maps APPLICATION_LOCKED and keeps the server message", async () => {
        // Defined but missing from the old error switch, so it surfaced as
        // UNKNOWN_ERROR with the message discarded.
        const error = await failWith(403, {
            result: "APPLICATION_LOCKED",
            message: "locked by admin",
        });
        assert.ok(error instanceof Slip2SureError);
        assert.equal(error.code, ErrorCode.APPLICATION_LOCKED);
        assert.equal(error.serverMessage, "locked by admin");
        assert.equal(error.statusCode, 403);
        assert.ok(error.is(ErrorCode.APPLICATION_LOCKED));
    });

    it("passes through a code it does not know", async () => {
        const error = await failWith(400, { result: "BRAND_NEW_CODE", message: "m" });
        assert.equal(error.code, "BRAND_NEW_CODE");
    });

    it("survives a non-JSON error body", async () => {
        // A proxy's HTML error page used to crash on JSON parsing.
        const error = await failWith(502, "<html>502 Bad Gateway</html>", {
            maxRetries: 0,
        });
        assert.equal(error.code, ErrorCode.UNKNOWN_ERROR);
        assert.match(error.serverMessage, /502/);
    });

    it("keeps the legacy attribute names", async () => {
        const error = await failWith(401, { result: "UNAUTHORIZED", message: "nope" });
        assert.equal(error.errorCode, "UNAUTHORIZED");
        assert.equal(error.errorMessage, "nope");
    });

    it("is catchable as an Error and keeps its name", async () => {
        const error = await failWith(401, { result: "UNAUTHORIZED", message: "nope" });
        assert.ok(error instanceof Error);
        assert.equal(error.name, "Slip2SureError");
        assert.equal(error.message, "[UNAUTHORIZED] nope");
    });

    it("fails without an API key before any request", async () => {
        const url = await serve(() => assert.fail("should not have been called"));
        await assert.rejects(
            () => new Slip2SureAPI("", { baseUrl: url }).scanBankSlipByPayload("QR"),
            (error: Slip2SureError) => error.code === ErrorCode.UNAUTHORIZED,
        );
    });
});

describe("retry", () => {
    it("retries a transient status then succeeds", async () => {
        let calls = 0;
        const url = await serve((_req, res) => {
            calls++;
            if (calls <= 2) {
                json(res, 503, { result: "SERVICE_ERROR", message: "down" });
                return;
            }
            json(res, 200, BANK_OK);
        });
        await client(url).scanBankSlipByPayload("QR");
        assert.equal(calls, 3);
    });

    it("does not retry a 500, which may already have been billed", async () => {
        let calls = 0;
        const url = await serve((_req, res) => {
            calls++;
            json(res, 500, { result: "SERVER_ERROR", message: "boom" });
        });
        await assert.rejects(() => client(url).scanBankSlipByPayload("QR"));
        assert.equal(calls, 1);
    });

    it("does not retry a client error", async () => {
        let calls = 0;
        const url = await serve((_req, res) => {
            calls++;
            json(res, 401, { result: "UNAUTHORIZED", message: "nope" });
        });
        await assert.rejects(() => client(url).scanBankSlipByPayload("QR"));
        assert.equal(calls, 1);
    });
});

describe("configuration", () => {
    it("honours a timeout against a hung server", async () => {
        const url = await serve(() => {
            /* never responds */
        });
        const started = Date.now();
        await assert.rejects(() =>
            client(url, { timeout: 200, maxRetries: 0 }).scanBankSlipByPayload("QR"),
        );
        assert.ok(Date.now() - started < 3000, "timeout was not honoured");
    });

    it("honours an AbortSignal", async () => {
        const url = await serve(() => {
            /* never responds */
        });
        const controller = new AbortController();
        setTimeout(() => controller.abort(), 50);
        await assert.rejects(() =>
            client(url).scanBankSlipByPayload("QR", { signal: controller.signal }),
        );
    });

    it("uses an injected fetch", async () => {
        let called = 0;
        const api = new Slip2SureAPI("KEY", {
            fetch: async () => {
                called++;
                return new Response(JSON.stringify(BANK_OK), { status: 200 });
            },
        });
        const result = await api.scanBankSlipByPayload("QR");
        assert.equal(called, 1);
        assert.equal(result.info.amount, 100.5);
    });

    it("trims a trailing slash from the base URL", async () => {
        let path = "";
        const url = await serve((req, res) => {
            path = req.url ?? "";
            json(res, 200, BANK_OK);
        });
        await client(`${url}/`).scanBankSlipByPayload("QR");
        assert.equal(path, "/bank/v0/verifyByPayload");
    });
});
