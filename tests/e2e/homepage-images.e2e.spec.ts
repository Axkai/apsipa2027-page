import type { Media, Page as PayloadPage } from '@/payload-types'
import { expect, test } from '@playwright/test'

const BASE_URL = 'http://localhost:3000'
const HOMEPAGE_API_URL = `${BASE_URL}/api/pages?where[slug][equals]=home&depth=1`

type CapturedImageResponse = {
  url: string
  status: number
}

type FailedImageRequest = {
  url: string
  errorText: string
}

type HeroImageState = {
  alt: string
  src: string
  complete: boolean
  naturalWidth: number
}

const parseUrl = (rawUrl: string): URL | null => {
  try {
    return new URL(rawUrl, BASE_URL)
  } catch {
    return null
  }
}

const getUrlPathname = (rawUrl: string): string | null => parseUrl(rawUrl)?.pathname ?? null

const getNormalizedImageUrl = (rawUrl: string): string | null => {
  const parsed = parseUrl(rawUrl)
  return parsed ? `${parsed.origin}${parsed.pathname}` : null
}

/** Collects normalized URLs for the original media file and all generated image size variants. */
const getMediaSlideUrls = (media: number | Media): string[] => {
  if (!media || typeof media !== 'object') return []

  const candidates: string[] = []
  if (media.url) candidates.push(media.url)

  if (media.sizes) {
    for (const variant of Object.values(media.sizes)) {
      if (variant?.url) candidates.push(variant.url)
    }
  }

  return Array.from(
    new Set(
      candidates
        .map((candidate) => getNormalizedImageUrl(candidate))
        .filter((value): value is string => value !== null),
    ),
  )
}

const getNextImageTargetUrl = (requestUrl: string): string | null => {
  const parsed = parseUrl(requestUrl)
  if (!parsed || parsed.pathname !== '/_next/image') return null

  const targetUrl = parsed.searchParams.get('url')
  return targetUrl ? getNormalizedImageUrl(targetUrl) : null
}

test.describe('Homepage images', () => {
  test('optimizes homepage images without errors and progressively mounts hero camera-roll slides', async ({
    page,
    request,
  }) => {
    const apiResponse = await request.get(HOMEPAGE_API_URL)
    expect(apiResponse.ok()).toBe(true)

    const payloadResponse = (await apiResponse.json()) as { docs?: PayloadPage[] }
    const homePage = payloadResponse.docs?.[0]
    expect(homePage).toBeDefined()

    const hero = homePage?.hero
    const cameraRollMedia = Array.isArray(hero?.cameraRollMedia) ? hero.cameraRollMedia : []
    const totalSlides = cameraRollMedia.length
    const hasImageHero = hero?.type === 'highImpact' || hero?.type === 'mediumImpact'

    const imageResponses: CapturedImageResponse[] = []
    const failedImageRequests: FailedImageRequest[] = []

    page.on('response', (response) => {
      if (getUrlPathname(response.url()) === '/_next/image') {
        imageResponses.push({
          url: response.url(),
          status: response.status(),
        })
      }
    })

    page.on('requestfailed', (requestEvent) => {
      if (getUrlPathname(requestEvent.url()) === '/_next/image') {
        failedImageRequests.push({
          url: requestEvent.url(),
          errorText: requestEvent.failure()?.errorText ?? 'unknown failure',
        })
      }
    })

    const navigationResponse = await page.goto(BASE_URL, { waitUntil: 'load' })
    expect(navigationResponse?.status()).toBe(200)

    const heroContainer = page.locator('article > div').first()
    const heroImages = heroContainer.locator('img')

    if (hero?.useCameraRoll && totalSlides > 2) {
      await expect(heroImages).toHaveCount(2)
    }

    let settledHeroImages: HeroImageState[] = []

    if (hasImageHero && (await heroImages.count()) > 0) {
      await expect
        .poll(
          async () => {
            settledHeroImages = await heroImages.evaluateAll<HeroImageState[], HTMLImageElement>(
              (imgs) =>
                imgs.map((img) => ({
                  alt: img.getAttribute('alt') ?? '',
                  src: img.getAttribute('src') ?? '',
                  complete: img.complete,
                  naturalWidth: img.naturalWidth,
                })),
            )
            return settledHeroImages.length > 0 && settledHeroImages.every((img) => img.complete)
          },
          {
            message: 'Expected mounted hero images to finish loading',
          },
        )
        .toBe(true)
    }

    // Snapshot responses right after initial hero images settle, before slide rotation advances.
    const initialImageResponses = [...imageResponses]
    const initialFailedRequests = [...failedImageRequests]

    expect(initialFailedRequests).toEqual([])
    expect(initialImageResponses.filter((response) => response.status !== 200)).toEqual([])

    for (const heroImage of settledHeroImages) {
      expect(heroImage.complete).toBe(true)
      expect(heroImage.naturalWidth).toBeGreaterThan(0)
    }

    const hasRasterImages = await page
      .locator('img')
      .evaluateAll<boolean, HTMLImageElement>((imgs) =>
        imgs.some((img) => {
          const src = img.getAttribute('src') ?? ''
          if (!src || src.startsWith('data:')) return false

          try {
            const parsed = new URL(src, window.location.origin)
            let targetPath = parsed.pathname
            if (parsed.pathname === '/_next/image') {
              const targetUrl = parsed.searchParams.get('url')
              if (!targetUrl) return false
              targetPath = new URL(targetUrl, window.location.origin).pathname
            }

            if (targetPath.toLowerCase().endsWith('.svg')) return false

            if (img.getAttribute('loading') !== 'lazy') return true

            const rect = img.getBoundingClientRect()
            return (
              rect.width > 0 && rect.height > 0 && rect.top < window.innerHeight && rect.bottom > 0
            )
          } catch {
            return false
          }
        }),
      )

    if (hasRasterImages) {
      expect(initialImageResponses.length).toBeGreaterThan(0)
    }

    if (hero?.useCameraRoll && totalSlides > 2) {
      const allHeroSlideUrls = new Set(cameraRollMedia.flatMap(getMediaSlideUrls))
      const firstTwoHeroSlideUrls = new Set(cameraRollMedia.slice(0, 2).flatMap(getMediaSlideUrls))

      expect(allHeroSlideUrls.size).toBeGreaterThan(0)
      expect(firstTwoHeroSlideUrls.size).toBeGreaterThan(0)

      const requestedHeroSlideUrls = new Set(
        initialImageResponses
          .map((response) => getNextImageTargetUrl(response.url))
          .filter(
            (targetUrl): targetUrl is string =>
              targetUrl !== null && allHeroSlideUrls.has(targetUrl),
          ),
      )

      expect(requestedHeroSlideUrls.size).toBeLessThanOrEqual(2)
      expect(requestedHeroSlideUrls.size).toBeLessThan(totalSlides)

      for (const requestedUrl of requestedHeroSlideUrls) {
        expect(firstTwoHeroSlideUrls.has(requestedUrl)).toBe(true)
      }
    }
  })
})
