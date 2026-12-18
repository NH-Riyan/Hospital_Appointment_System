import { v2 as cloudinary } from "cloudinary";
import { requireConfig } from "../config";

export interface FileStorage {
  put(file: { buffer: Buffer; mimeType: string; originalName: string }, folder: string): Promise<{ key: string }>;
  signedUrl(key: string, ttlSeconds: number): string;
  remove(key: string): Promise<void>;
}

/**
 * Cloudinary key encoding (stored in the database as `file_key`):
 *
 *     <resource_type>|<format>|<public_id>
 *
 * e.g. `image|pdf|doctors/abc/xyz`, `raw||doctors/abc/xyz.docx`. `format` is empty for raw
 * resources (their public_id already carries the extension). `|` cannot appear in a Cloudinary
 * public_id, so the first two separators are unambiguous. The key lets signedUrl/remove recover
 * everything Cloudinary needs without extra columns.
 */
export type CloudinaryKey = { resourceType: string; format: string; publicId: string };

export function encodeKey(k: CloudinaryKey): string {
  return `${k.resourceType}|${k.format}|${k.publicId}`;
}

export function decodeKey(key: string): CloudinaryKey {
  const first = key.indexOf("|");
  const second = first < 0 ? -1 : key.indexOf("|", first + 1);
  if (first <= 0 || second < 0 || second === key.length - 1) throw new Error(`Malformed storage key: ${key}`);
  return {
    resourceType: key.slice(0, first),
    format: key.slice(first + 1, second),
    publicId: key.slice(second + 1),
  };
}

export type CloudinaryConfig = { cloudName: string; apiKey: string; apiSecret: string };

/** Reads CLOUDINARY_* env vars; call only in production wiring, never in tests. */
export function cloudinaryConfigFromEnv(): CloudinaryConfig {
  return {
    cloudName: requireConfig("CLOUDINARY_CLOUD_NAME"),
    apiKey: requireConfig("CLOUDINARY_API_KEY"),
    apiSecret: requireConfig("CLOUDINARY_API_SECRET"),
  };
}

const LEGACY_PREFIX = "legacy:";

/** Migrated files keep their original public URL; the key is `legacy:<url>`. */
export function isLegacyKey(key: string): boolean {
  return key.startsWith(LEGACY_PREFIX);
}

export function cloudinaryStorage(config: CloudinaryConfig | (() => CloudinaryConfig) = cloudinaryConfigFromEnv): FileStorage {
  let configured = false;
  const ensure = () => {
    if (configured) return;
    const c = typeof config === "function" ? config() : config;
    cloudinary.config({ cloud_name: c.cloudName, api_key: c.apiKey, api_secret: c.apiSecret, secure: true });
    configured = true;
  };

  return {
    async put(file, folder) {
      ensure();
      const result = await new Promise<{ public_id: string; resource_type: string; format?: string }>((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { resource_type: "auto", type: "authenticated", folder },
          (err, res) => (err || !res ? reject(err ?? new Error("Upload failed")) : resolve(res)),
        );
        stream.end(file.buffer);
      });
      return {
        key: encodeKey({
          resourceType: result.resource_type,
          format: result.resource_type === "raw" ? "" : (result.format ?? ""),
          publicId: result.public_id,
        }),
      };
    },
    signedUrl(key, ttlSeconds) {
      if (isLegacyKey(key)) return key.slice(LEGACY_PREFIX.length);
      ensure();
      const k = decodeKey(key);
      return cloudinary.utils.private_download_url(k.publicId, k.format, {
        resource_type: k.resourceType,
        type: "authenticated",
        expires_at: Math.floor(Date.now() / 1000) + ttlSeconds,
      });
    },
    async remove(key) {
      if (isLegacyKey(key)) return; // legacy files live outside our storage account's authenticated area
      ensure();
      const k = decodeKey(key);
      await cloudinary.uploader.destroy(k.publicId, { resource_type: k.resourceType, type: "authenticated", invalidate: true });
    },
  };
}
