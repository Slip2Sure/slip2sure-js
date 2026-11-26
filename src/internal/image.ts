/** Magic-byte image detection, replacing the ESM-only `image-type` package. */

export interface DetectedImage {
    /** File extension to upload the image under, without a dot. */
    ext: string;
    /** MIME type to set on the upload part. */
    mime: string;
}

/** Signatures of the formats the API accepts, longest prefix first. */
const SIGNATURES: ReadonlyArray<DetectedImage & { bytes: readonly number[] }> = [
    { bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], ext: "png", mime: "image/png" },
    { bytes: [0xff, 0xd8, 0xff], ext: "jpg", mime: "image/jpeg" },
];

/** Any byte source the SDK accepts for an image. */
export type ImageInput = Uint8Array | ArrayBuffer | ArrayBufferView;

/** Normalises an image input to a `Uint8Array` without copying its bytes. */
export function toBytes(input: ImageInput): Uint8Array {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
}

/** Identifies an image by its magic bytes, or returns null if unrecognised. */
export function detectImage(bytes: Uint8Array): DetectedImage | null {
    for (const signature of SIGNATURES) {
        if (bytes.length < signature.bytes.length) continue;
        if (signature.bytes.every((byte, index) => bytes[index] === byte)) {
            return { ext: signature.ext, mime: signature.mime };
        }
    }
    return null;
}
