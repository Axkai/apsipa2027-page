import type { Media, Page as PayloadPage } from '@/payload-types'
import { expect, test, type Locator, type Page } from '@playwright/test'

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

type PageImageState = HeroImageState & {
  loading: string
  isVisible: boolean
  isInViewport: boolean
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

/** Returns true when `rawSrc` points to a non-SVG image resource. */
const isNonSvgImageSrc = (rawSrc: string): boolean => {
  if (!rawSrc || rawSrc.startsWith('data:')) return false

  const parsed = parseUrl(rawSrc)
  if (!parsed) return false

  const targetUrl = parsed.pathname === '/_next/image' ? getNextImageTargetUrl(rawSrc) : rawSrc
  if (!targetUrl) return false

  const pathname = getUrlPathname(targetUrl)
  return pathname !== null && !pathname.toLowerCase().endsWith('.svg')
}

const getImageStates = (imagesLocator: Locator): Promise<PageImageState[]> =>
  imagesLocator.evaluateAll<PageImageState[], HTMLImageElement>((imgs) =>
    imgs.map((img) => {
      const rect = img.getBoundingClientRect()
      const isVisible = img.checkVisibility?.() ?? img.getClientRects().length > 0

      return {
        alt: img.getAttribute('alt') ?? '',
        src: img.getAttribute('src') ?? '',
        loading: img.getAttribute('loading') ?? '',
        complete: img.complete,
        naturalWidth: img.naturalWidth,
        isVisible,
        isInViewport:
          rect.width > 0 && rect.height > 0 && rect.top < window.innerHeight && rect.bottom > 0,
      }
    }),
  )

const getVisibleNonSvgImages = async (page: Page): Promise<PageImageState[]> =>
  (await getImageStates(page.locator('img'))).filter(
    (img) => img.isVisible && isNonSvgImageSrc(img.src),
  )

/** Asserts that all captured image network requests succeeded and every settled image decoded cleanly. */
const assertImagesLoadedCleanly = (
  images: HeroImageState[],
  responses: CapturedImageResponse[],
  failedRequests: FailedImageRequest[],
): void => {
  expect(failedRequests).toEqual([])
  expect(responses.filter((response) => response.status !== 200)).toEqual([])

  for (const image of images) {
    expect(image.complete, `Expected image "${image.alt || image.src}" to finish loading`).toBe(
      true,
    )
    expect(
      image.naturalWidth,
      `Expected image "${image.alt || image.src}" to have naturalWidth > 0`,
    ).toBeGreaterThan(0)
  }
}

/** Scrolls progressively down the page so below-the-fold lazy images enter the viewport. */
const scrollProgressivelyDownPage = async (page: Page): Promise<void> => {
  await page.evaluate(async () => {
    const step = Math.max(Math.floor(window.innerHeight * 0.75), 250)

    for (let index = 0; index < 100; index += 1) {
      const maxScrollY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      if (window.scrollY >= maxScrollY) break

      window.scrollTo({ top: Math.min(window.scrollY + step, maxScrollY), behavior: 'instant' })
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      })
    }
  })
}

/** Scrolls any unloaded visible images matching `pendingSrcs` into view so lazy loading fires. */
const scrollPendingImagesIntoView = async (page: Page, pendingSrcs: string[]): Promise<void> => {
  if (pendingSrcs.length === 0) return

  await page.evaluate(async (targetSrcs) => {
    const srcSet = new Set(targetSrcs)

    for (const img of document.querySelectorAll('img')) {
      const src = img.getAttribute('src') ?? ''
      const isVisible = img.checkVisibility?.() ?? img.getClientRects().length > 0

      if (!isVisible || img.complete || !srcSet.has(src)) continue

      img.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      })
    }
  }, pendingSrcs)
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
            settledHeroImages = await getImageStates(heroImages)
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

    assertImagesLoadedCleanly(settledHeroImages, initialImageResponses, initialFailedRequests)

    const initialPageImages = await getImageStates(page.locator('img'))
    const hasRasterImages = initialPageImages.some(
      (img) => isNonSvgImageSrc(img.src) && (img.loading !== 'lazy' || img.isInViewport),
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

    // Scroll down after initial assertions so below-the-fold lazy images cannot taint initial counts.
    await scrollProgressivelyDownPage(page)

    let settledPageImages: PageImageState[] = []

    await expect
      .poll(
        async () => {
          settledPageImages = await getVisibleNonSvgImages(page)
          const pendingSrcs = Array.from(
            new Set(settledPageImages.filter((img) => !img.complete).map((img) => img.src)),
          )

          if (pendingSrcs.length === 0) return true

          await scrollPendingImagesIntoView(page, pendingSrcs)

          settledPageImages = await getVisibleNonSvgImages(page)
          return settledPageImages.every((img) => img.complete)
        },
        {
          timeout: 15_000,
          message: 'Expected all visible non-SVG homepage images to finish loading after scrolling',
        },
      )
      .toBe(true)

    assertImagesLoadedCleanly(settledPageImages, imageResponses, failedImageRequests)

    if (settledPageImages.some((img) => getUrlPathname(img.src) === '/_next/image')) {
      expect(imageResponses.length).toBeGreaterThan(0)
    }
  })
})
