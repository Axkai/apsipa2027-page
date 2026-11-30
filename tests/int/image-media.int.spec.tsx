import { cleanup, render, screen } from '@testing-library/react'
import { imageConfigDefault, type ImageConfigComplete } from 'next/dist/shared/lib/image-config'
import { ImageConfigContext } from 'next/dist/shared/lib/image-config-context.shared-runtime'
import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'

import { ImageMedia } from '@/components/Media/ImageMedia'
import type { Props as MediaProps } from '@/components/Media/types'
import type { Media } from '@/payload-types'
import nextConfig from '../../next.config'

const renderImageMedia = (props: MediaProps) => {
  const imageConfig: ImageConfigComplete = {
    ...imageConfigDefault,
    ...nextConfig.images,
    qualities: nextConfig.images?.qualities
      ? [...nextConfig.images.qualities]
      : imageConfigDefault.qualities,
  } as ImageConfigComplete

  return render(
    <ImageConfigContext.Provider value={imageConfig}>
      <ImageMedia {...props} />
    </ImageConfigContext.Provider>,
  )
}

const createMediaFixture = (overrides: Partial<Media> = {}): Media => ({
  id: 1,
  alt: 'Conference hall',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  filename: 'hero-original.jpg',
  mimeType: 'image/jpeg',
  width: 3840,
  height: 2160,
  url: '/api/media/file/hero-original.jpg',
  ...overrides,
})

describe('ImageMedia', () => {
  afterEach(() => {
    cleanup()
  })

  it('prefers the pre-generated xlarge variant URL and dimensions when present', () => {
    const resource = createMediaFixture({
      sizes: {
        xlarge: {
          url: '/api/media/file/hero-1920x1080.webp',
          width: 1920,
          height: 1080,
          mimeType: 'image/webp',
          filename: 'hero-1920x1080.webp',
        },
      },
    })

    renderImageMedia({ resource })

    const img = screen.getByRole('img', { name: 'Conference hall' })
    const srcAttr = img.getAttribute('src')
    expect(srcAttr).toBeTruthy()

    const requestedUrl = new URL(srcAttr!, 'http://localhost:3000').searchParams.get('url')
    expect(requestedUrl).toBe('/api/media/file/hero-1920x1080.webp?2026-01-01T00%3A00%3A00.000Z')
    expect(img.getAttribute('width')).toBe('1920')
    expect(img.getAttribute('height')).toBe('1080')
  })

  it('falls back to original URL and dimensions for SVG media with null xlarge url', () => {
    const resource = createMediaFixture({
      alt: 'Conference logo',
      filename: 'logo.svg',
      mimeType: 'image/svg+xml',
      width: 240,
      height: 80,
      url: '/api/media/file/logo.svg',
      sizes: {
        xlarge: {
          url: null,
          width: null,
          height: null,
          mimeType: null,
          filename: null,
        },
      },
    })

    renderImageMedia({ resource })

    const img = screen.getByRole('img', { name: 'Conference logo' })
    expect(img.getAttribute('src')).toBe('/api/media/file/logo.svg?2026-01-01T00%3A00%3A00.000Z')
    expect(img.getAttribute('width')).toBe('240')
    expect(img.getAttribute('height')).toBe('80')
  })

  it('falls back to original URL and dimensions for small raster images without xlarge', () => {
    const resource = createMediaFixture({
      alt: 'Speaker badge',
      filename: 'badge.png',
      mimeType: 'image/png',
      width: 400,
      height: 300,
      url: '/api/media/file/badge.png',
      sizes: {
        thumbnail: {
          url: '/api/media/file/badge-300x225.png',
          width: 300,
          height: 225,
          mimeType: 'image/png',
          filename: 'badge-300x225.png',
        },
      },
    })

    renderImageMedia({ resource })

    const img = screen.getByRole('img', { name: 'Speaker badge' })
    const srcAttr = img.getAttribute('src')
    expect(srcAttr).toBeTruthy()

    const requestedUrl = new URL(srcAttr!, 'http://localhost:3000').searchParams.get('url')
    expect(requestedUrl).toBe('/api/media/file/badge.png?2026-01-01T00%3A00%3A00.000Z')
    expect(img.getAttribute('width')).toBe('400')
    expect(img.getAttribute('height')).toBe('300')
  })

  it('permits qualities 75, 80, and 100 in nextConfig.images.qualities', () => {
    expect(nextConfig.images?.qualities).toEqual([75, 80, 100])
  })

  it('requests quality 80 by default in the rendered img src', () => {
    renderImageMedia({ resource: createMediaFixture() })

    const img = screen.getByRole('img', { name: 'Conference hall' })
    const srcAttr = img.getAttribute('src')
    expect(srcAttr).toBeTruthy()

    const qualityParam = new URL(srcAttr!, 'http://localhost:3000').searchParams.get('q')
    expect(qualityParam).toBe('80')
  })

  it('emits valid 100vw default sizes when size prop is omitted', () => {
    renderImageMedia({ resource: createMediaFixture() })

    const img = screen.getByRole('img', { name: 'Conference hall' })
    expect(img.getAttribute('sizes')).toBe('100vw')
  })

  it('honors an explicit size prop override', () => {
    const customSize = '(max-width: 768px) 100vw, 50vw'
    renderImageMedia({ resource: createMediaFixture(), size: customSize })

    const img = screen.getByRole('img', { name: 'Conference hall' })
    expect(img.getAttribute('sizes')).toBe(customSize)
  })
})
