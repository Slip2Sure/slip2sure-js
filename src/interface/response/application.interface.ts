/** An application belonging to the authenticated user. */
export interface ISlip2SureApplication {
    id: string;
    name: string;
    description: string;
    /** How many verifications this application has made. */
    usage: number;
    /**
     * The IPs allowed to use this application's API key. A single `"*"` entry
     * allows every IP.
     */
    whitelist_ips: string[];
    /** ISO 8601 timestamp. */
    created_at: string;
    /** ISO 8601 timestamp. */
    updated_at: string;
    /**
     * Set only by `createApplication`, which is the one response that returns
     * the key in full. Use `getApplicationApiKey` otherwise.
     */
    api_key?: string;
}

/** Body for creating or updating an application. */
export interface ISlip2SureApplicationInput {
    name: string;
    description?: string;
    /** Use `["*"]` to allow every IP. */
    whitelist_ips?: string[];
}

/** An application's API key. */
export interface ISlip2SureApiKey {
    api_key: string;
}
