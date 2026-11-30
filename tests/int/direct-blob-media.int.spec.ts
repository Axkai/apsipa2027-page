import type { Media, Page } from '@/payload-types'
import { generateMeta } from '@/utilities/generateMeta'
import { hasRemoteMatch } from 'next/dist/shared/lib/match-remote-pattern'
import type { Config, Field, FieldHook, FieldHookArgs } from 'payload'
import { afterEach, describe, expect, it, vi } from 'vitest'
import nextConfig from '../../next.config'

const ORIGINAL_BLOB_TOKEN = process.env.BLOB_READ_WRITE_TOKEN
const ORIGINAL_SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL

const applyPluginsToMedia = async () => {
  vi.resetModules()
  const [{ plugins }, { Media }] = await Promise.all([
    import('@/plugins'),
    import('@/collections/Media'),
  ])

  let resultingConfig = { collections: [Media] } as Config
  for (const plugin of plugins) {
    resultingConfig = await plugin(resultingConfig)
  }
  const mediaCollection = resultingConfig.collections?.find((c) => c.slug === 'media')

  return { mediaCollection }
}

const findFieldByName = (fields: Field[], name: string): Field | undefined => {
  return fields.find((field) => 'name' in field && field.name === name)
}

const getFirstAfterReadHook = (field: Field | undefined): FieldHook | undefined => {
  return field && 'hooks' in field ? field.hooks?.afterRead?.[0] : undefined
}

const invokeAfterRead = (hook: FieldHook, args: Pick<FieldHookArgs, 'data' | 'value'>) => {
  return hook(args as unknown as FieldHookArgs)
}

const restoreEnv = (key: string, value: string | undefined) => {
  if (value === undefined) {
    Reflect.deleteProperty(process.env, key)
  } else {
    process.env[key] = value
  }
}

describe('Direct Vercel Blob media delivery', () => {
  afterEach(() => {
    restoreEnv('BLOB_READ_WRITE_TOKEN', ORIGINAL_BLOB_TOKEN)
    restoreEnv('NEXT_PUBLIC_SERVER_URL', ORIGINAL_SERVER_URL)
    vi.resetModules()
  })

  describe('Vercel Blob storage plugin config', () => {
    it('resolves media url and sizes.xlarge.url directly to Vercel Blob CDN when BLOB_READ_WRITE_TOKEN is set', async () => {
      process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_teststore123_secret456'

      const { mediaCollection } = await applyPluginsToMedia()
      expect(mediaCollection).toBeDefined()

      const urlField = findFieldByName(mediaCollection!.fields, 'url')
      const urlAfterRead = getFirstAfterReadHook(urlField)
      expect(urlAfterRead).toBeTypeOf('function')

      const sizesField = findFieldByName(mediaCollection!.fields, 'sizes')
      const xlargeField =
        sizesField && 'fields' in sizesField
          ? findFieldByName(sizesField.fields, 'xlarge')
          : undefined
      const xlargeUrlField =
        xlargeField && 'fields' in xlargeField
          ? findFieldByName(xlargeField.fields, 'url')
          : undefined
      const xlargeAfterRead = getFirstAfterReadHook(xlargeUrlField)
      expect(xlargeAfterRead).toBeTypeOf('function')

      const rootUrl = await invokeAfterRead(urlAfterRead!, {
        data: { filename: 'hero-banner.jpg' },
        value: '/api/media/file/hero-banner.jpg',
      })
      const xlargeUrl = await invokeAfterRead(xlargeAfterRead!, {
        data: {
          filename: 'hero-banner.jpg',
          sizes: { xlarge: { filename: 'hero-banner-1920x1080.jpg' } },
        },
        value: '/api/media/file/hero-banner-1920x1080.jpg',
      })

      expect(rootUrl).toBe('https://teststore123.public.blob.vercel-storage.com/hero-banner.jpg')
      expect(xlargeUrl).toBe(
        'https://teststore123.public.blob.vercel-storage.com/hero-banner-1920x1080.jpg',
      )
    }, 30_000)

    it('keeps local storage config intact when BLOB_READ_WRITE_TOKEN is unset', async () => {
      delete process.env.BLOB_READ_WRITE_TOKEN

      const { mediaCollection } = await applyPluginsToMedia()
      expect(mediaCollection).toBeDefined()

      const uploadConfig =
        typeof mediaCollection!.upload === 'object' ? mediaCollection!.upload : undefined
      expect(uploadConfig?.disableLocalStorage).not.toBe(true)

      const urlField = findFieldByName(mediaCollection!.fields, 'url')
      expect(
        urlField && 'hooks' in urlField ? urlField.hooks?.afterRead : undefined,
      ).toBeUndefined()
    }, 30_000)
  })

  describe('Next.js image configuration', () => {
    it('allows HTTPS public Vercel Blob URLs, rejects HTTP Blob URLs, and preserves local and server patterns', () => {
      const images = nextConfig.images
      expect(images).toBeDefined()

      const domains = images?.domains ?? []
      const remotePatterns = images?.remotePatterns ?? []

      expect(
        hasRemoteMatch(
          domains,
          remotePatterns,
          new URL('https://abc123.public.blob.vercel-storage.com/hero.jpg'),
        ),
      ).toBe(true)

      expect(
        hasRemoteMatch(
          domains,
          remotePatterns,
          new URL('http://abc123.public.blob.vercel-storage.com/hero.jpg'),
        ),
      ).toBe(false)

      expect(
        hasRemoteMatch(domains, remotePatterns, new URL('http://localhost:3000/hero.jpg')),
      ).toBe(true)

      expect(images?.localPatterns).toEqual(
        expect.arrayContaining([expect.objectContaining({ pathname: '/api/media/file/**' })]),
      )
    })
  })

  describe('OpenGraph metadata URL handling', () => {
    const baseMedia: Media = {
      id: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      url: '/api/media/file/fallback.jpg',
    }

    const metaDocWithImage = (image: Media | null): Partial<Page> => ({
      meta: {
        title: 'APSIPA 2027',
        description: 'Conference website',
        image,
      },
    })

    it('preserves absolute https:// sizes.og.url without prepending serverUrl', async () => {
      process.env.NEXT_PUBLIC_SERVER_URL = 'https://apsipa2027.org'

      const metadata = await generateMeta({
        doc: metaDocWithImage({
          ...baseMedia,
          url: 'https://teststore123.public.blob.vercel-storage.com/hero.jpg',
          sizes: {
            og: {
              url: 'https://teststore123.public.blob.vercel-storage.com/hero-og.jpg',
            },
          },
        }),
      })

      expect(metadata.openGraph?.images).toEqual([
        { url: 'https://teststore123.public.blob.vercel-storage.com/hero-og.jpg' },
      ])
    })

    it('preserves absolute http:// url when sizes.og.url is absent', async () => {
      process.env.NEXT_PUBLIC_SERVER_URL = 'https://apsipa2027.org'

      const metadata = await generateMeta({
        doc: metaDocWithImage({
          ...baseMedia,
          url: 'http://cdn.example.com/hero.jpg',
        }),
      })

      expect(metadata.openGraph?.images).toEqual([{ url: 'http://cdn.example.com/hero.jpg' }])
    })

    it('prepends serverUrl to relative media URLs', async () => {
      process.env.NEXT_PUBLIC_SERVER_URL = 'https://apsipa2027.org'

      const metadata = await generateMeta({
        doc: metaDocWithImage({
          ...baseMedia,
          url: '/api/media/file/hero.jpg',
        }),
      })

      expect(metadata.openGraph?.images).toEqual([
        { url: 'https://apsipa2027.org/api/media/file/hero.jpg' },
      ])
    })

    it('falls back to default website OG image when image is null or lacks URLs', async () => {
      process.env.NEXT_PUBLIC_SERVER_URL = 'https://apsipa2027.org'

      const withNullImage = await generateMeta({
        doc: metaDocWithImage(null),
      })
      const withEmptyMediaUrl = await generateMeta({
        doc: metaDocWithImage({
          ...baseMedia,
          url: null,
          sizes: { og: { url: null } },
        }),
      })

      expect(withNullImage.openGraph?.images).toEqual([
        { url: 'https://apsipa2027.org/website-template-OG.webp' },
      ])
      expect(withEmptyMediaUrl.openGraph?.images).toEqual([
        { url: 'https://apsipa2027.org/website-template-OG.webp' },
      ])
    })
  })
})
