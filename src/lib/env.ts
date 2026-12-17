import { createEnv } from "@t3-oss/env-nextjs"
import { z } from "zod"

const bool = z
  .enum(["true", "false", "1", "0"])
  .optional()
  .transform((v) => v === "true" || v === "1")

/**
 * Validated environment. Appwrite values are optional at parse time so the
 * app can boot in demo mode; `requireAppwriteConfig()` (server) enforces them
 * whenever the live backend is used. Every Appwrite value is server-only:
 * nothing here is prefixed NEXT_PUBLIC_ except the public app URL.
 */
export const env = createEnv({
  server: {
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    STRATUS_DEMO_MODE: bool,
    APPWRITE_ENDPOINT: z.url().optional(),
    APPWRITE_PROJECT_ID: z.string().min(1).optional(),
    APPWRITE_API_KEY: z.string().min(1).optional(),
    APPWRITE_DATABASE_ID: z.string().min(1).default("stratus"),
    APPWRITE_BUCKET_ID: z.string().min(1).default("files"),
    APPWRITE_USERS_TABLE_ID: z.string().min(1).default("users"),
    APPWRITE_FILES_TABLE_ID: z.string().min(1).default("files"),
    APPWRITE_FOLDERS_TABLE_ID: z.string().min(1).default("folders"),
    APPWRITE_SHARES_TABLE_ID: z.string().min(1).default("shares"),
    APPWRITE_ACTIVITY_TABLE_ID: z.string().min(1).default("activity"),
    /** HMAC secret for signed public links and the demo session cookie. */
    STRATUS_SIGNING_SECRET: z.string().min(32).optional(),
    CRON_SECRET: z.string().min(16).optional(),
    STORAGE_QUOTA_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(2 * 1024 ** 3),
    MAX_UPLOAD_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(50 * 1024 ** 2),
  },
  client: {
    NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
  },
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    STRATUS_DEMO_MODE: process.env.STRATUS_DEMO_MODE,
    APPWRITE_ENDPOINT: process.env.APPWRITE_ENDPOINT,
    APPWRITE_PROJECT_ID: process.env.APPWRITE_PROJECT_ID,
    APPWRITE_API_KEY: process.env.APPWRITE_API_KEY,
    APPWRITE_DATABASE_ID: process.env.APPWRITE_DATABASE_ID,
    APPWRITE_BUCKET_ID: process.env.APPWRITE_BUCKET_ID,
    APPWRITE_USERS_TABLE_ID: process.env.APPWRITE_USERS_TABLE_ID,
    APPWRITE_FILES_TABLE_ID: process.env.APPWRITE_FILES_TABLE_ID,
    APPWRITE_FOLDERS_TABLE_ID: process.env.APPWRITE_FOLDERS_TABLE_ID,
    APPWRITE_SHARES_TABLE_ID: process.env.APPWRITE_SHARES_TABLE_ID,
    APPWRITE_ACTIVITY_TABLE_ID: process.env.APPWRITE_ACTIVITY_TABLE_ID,
    STRATUS_SIGNING_SECRET: process.env.STRATUS_SIGNING_SECRET,
    CRON_SECRET: process.env.CRON_SECRET,
    STORAGE_QUOTA_BYTES: process.env.STORAGE_QUOTA_BYTES,
    MAX_UPLOAD_BYTES: process.env.MAX_UPLOAD_BYTES,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  },
  emptyStringAsUndefined: true,
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
})
