---
status: accepted
---

# Direct Vercel Blob Media Delivery

We configure `@payloadcms/storage-vercel-blob` with `disablePayloadAccessControl: true` on the `media` collection and allow `*.public.blob.vercel-storage.com` in Next.js `images.remotePatterns` so media assets are served directly from Vercel Blob's edge CDN instead of proxied through Payload's `/api/media/file/*` serverless route. Because `Media` already grants public read access (`read: anyone`), proxying multi-megabyte originals through `/api/[...slug]` added cold-start latency and caused Vercel Image Optimization (`/_next/image`) upstream timeouts and function errors.

## Consequences

- Media URLs resolve directly to public Vercel Blob CDN URLs without hitting Next.js serverless functions or Postgres.
- Future files that require Payload-enforced read access control cannot live in the `media` collection without either re-enabling Payload access control or introducing a separate private upload collection.
- Any consumer constructing absolute media URLs (such as OpenGraph metadata generation) must accept already-absolute URLs rather than unconditionally prepending the site origin.
