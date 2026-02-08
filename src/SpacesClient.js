import fs from "fs/promises";
import path from "path";
import {
  S3Client as AwsS3Client,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { optimize } from "./image.js";
import { fetchWithRetry } from "./http.js";

/**
 * S3-compatible (e.g. DigitalOcean Spaces) client for uploading card images.
 * Config is read from cdn.json relative to the current working directory.
 */
export class SpacesClient {
  /**
   * Load config from cdn.json. Path is relative to process.cwd() unless overridden.
   * @param {string} [configPath] - Defaults to cdn.json in the working directory
   * @returns {Promise<{ accessKeyId: string, secretKey: string, endpoint: string, bucket: string }>}
   */
  static async loadConfig(configPath = path.join(process.cwd(), "cdn.json")) {
    const raw = await fs.readFile(configPath, "utf8");
    const config = JSON.parse(raw);
    const { accessKeyId, secretKey, endpoint, bucket } = config;
    if (!accessKeyId || !secretKey || !endpoint || !bucket) {
      throw new Error(
        "cdn.json must have accessKeyId, secretKey, endpoint, and bucket",
      );
    }
    return config;
  }

  /**
   * @param {{ accessKeyId: string, secretKey: string, endpoint: string, bucket: string }} config
   */
  constructor(config) {
    this.config = config;
    this._client = new AwsS3Client({
      region: "us-east-1",
      endpoint: config.endpoint,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretKey,
      },
      forcePathStyle: false,
    });
  }

  /** Build public CDN URL: https://{bucket}.{region}.digitaloceanspaces.com/{key} */
  #buildUrl(key) {
    const endpointHost = new URL(this.config.endpoint).hostname;
    const base = `https://${this.config.bucket}.${endpointHost}`;
    const normalizedKey = key.startsWith("/") ? key.slice(1) : key;
    return `${base}/${normalizedKey}`;
  }

  /**
   * Download image from sourceUrl, optimize, and upload to S3. Returns the public URL.
   * If the object already exists at key, returns its URL without re-uploading.
   * @param {string} sourceUrl - URL of the image to fetch
   * @param {string} key - S3 object key (e.g. 'cards/ST03/ST03-001.jpg')
   * @returns {Promise<string>} Public URL of the uploaded image
   */
  async uploadImageFromUrl(sourceUrl, key) {
    try {
      await this._client.send(
        new HeadObjectCommand({
          Bucket: this.config.bucket,
          Key: key,
        }),
      );
      console.log("img already uploaded: " + key);
      return this.#buildUrl(key);
    } catch (err) {
      if (err.name !== "NotFound" && err.$metadata?.httpStatusCode !== 404) {
        throw err;
      }
    }

    console.log("fetching: " + sourceUrl);
    const response = await fetchWithRetry(sourceUrl);
    if (!response.ok) {
      throw new Error(
        `Failed to fetch ${sourceUrl}: ${response.status} ${response.statusText}`,
      );
    }
    const rawBody = new Uint8Array(await response.arrayBuffer());
    const { buffer: body, contentType } = await optimize(rawBody);
    await this._client.send(
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        ACL: "public-read",
      }),
    );
    return this.#buildUrl(key);
  }
}
