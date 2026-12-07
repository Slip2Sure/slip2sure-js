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
    /**
     * The API version used for this application's requests that send no
     * `x-api-version` header (this SDK always sends one). Missing from API
     * servers older than versioning.
     */
    api_version?: string;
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
    /**
     * The API version for requests without `x-api-version`, e.g.
     * `"2026-12-08"`. Left out: the latest on create, unchanged on update.
     */
    api_version?: string;
}

/** An application's API key. */
export interface ISlip2SureApiKey {
    api_key: string;
}
