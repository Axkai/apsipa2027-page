import React from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import { imageConfigDefault } from 'next/dist/shared/lib/image-config'
import { ImageConfigContext } from 'next/dist/shared/lib/image-config-context.shared-runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@payloadcms/ui/icons/Copy', () => ({
  CopyIcon: () => null,
}))

vi.mock('next/font/google', () => ({
  Libre_Baskerville: () => ({ className: '' }),
  Montserrat: () => ({ className: '' }),
}))

import { HighImpactHero } from '@/heros/HighImpact'
import type { Media, Page } from '@/payload-types'
import nextConfig from '../../next.config'

const createMediaSlide = (slideNumber: number): Media => ({
  id: slideNumber,
  alt: `Slide ${slideNumber}`,
  url: `/api/media/file/slide-${slideNumber}.jpg`,
  width: 1920,
  height: 1080,
  mimeType: 'image/jpeg',
  filename: `slide-${slideNumber}.jpg`,
  updatedAt: '2026-01-01T00:00:00.000Z',
  createdAt: '2026-01-01T00:00:00.000Z',
})

const HeroWithImageConfig = (props: Partial<Page['hero']>) => (
  <ImageConfigContext.Provider value={{ ...imageConfigDefault, ...nextConfig.images }}>
    <HighImpactHero type="highImpact" {...props} />
  </ImageConfigContext.Provider>
)

const renderHero = (props: Partial<Page['hero']>) => render(<HeroWithImageConfig {...props} />)

describe('HighImpactHero camera roll', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('mounts only the active slide and preloads the next slide on initial render', () => {
    const slides = Array.from({ length: 8 }, (_, index) => createMediaSlide(index + 1))

    renderHero({
      useCameraRoll: true,
      cameraRollMedia: slides,
      cameraRollDuration: 5,
    })

    const mountedImages = screen.getAllByRole('img')
    expect(mountedImages).toHaveLength(2)

    const slide1 = screen.getByAltText('Slide 1')
    const slide2 = screen.getByAltText('Slide 2')

    expect(slide1.getAttribute('loading')).not.toBe('lazy')
    expect(slide1.parentElement?.className).toContain('opacity-100')
    expect(slide1.parentElement?.className).not.toContain('opacity-0')

    expect(slide2.getAttribute('loading')).toBe('lazy')
    expect(slide2.parentElement?.className).toContain('opacity-0')
    expect(slide2.parentElement?.className).not.toContain('opacity-100')

    for (let slideNumber = 3; slideNumber <= 8; slideNumber += 1) {
      expect(screen.queryByAltText(`Slide ${slideNumber}`)).toBeNull()
    }
  })

  it('progressively mounts upcoming slides, retains prior slides for cross-fade, and wraps cleanly', () => {
    const slides = Array.from({ length: 8 }, (_, index) => createMediaSlide(index + 1))

    renderHero({
      useCameraRoll: true,
      cameraRollMedia: slides,
      cameraRollDuration: 5,
    })

    act(() => {
      vi.advanceTimersByTime(5000)
    })

    expect(screen.getAllByRole('img')).toHaveLength(3)

    const slide1 = screen.getByAltText('Slide 1')
    const slide2 = screen.getByAltText('Slide 2')
    const slide3 = screen.getByAltText('Slide 3')

    expect(slide1.parentElement?.className).toContain('opacity-0')
    expect(slide1.parentElement?.className).not.toContain('opacity-100')
    expect(slide2.parentElement?.className).toContain('opacity-100')
    expect(slide2.parentElement?.className).not.toContain('opacity-0')
    expect(slide3.getAttribute('loading')).toBe('lazy')
    expect(slide3.parentElement?.className).toContain('opacity-0')
    expect(slide3.parentElement?.className).not.toContain('opacity-100')

    for (let slideNumber = 4; slideNumber <= 8; slideNumber += 1) {
      expect(screen.queryByAltText(`Slide ${slideNumber}`)).toBeNull()
    }

    for (let tick = 0; tick < 6; tick += 1) {
      act(() => {
        vi.advanceTimersByTime(5000)
      })
    }

    expect(screen.getAllByRole('img')).toHaveLength(8)
    expect(screen.getByAltText('Slide 8').parentElement?.className).toContain('opacity-100')

    act(() => {
      vi.advanceTimersByTime(5000)
    })

    expect(screen.getAllByRole('img')).toHaveLength(8)
    expect(screen.getByAltText('Slide 1').parentElement?.className).toContain('opacity-100')
    expect(screen.getByAltText('Slide 1').parentElement?.className).not.toContain('opacity-0')

    for (let slideNumber = 2; slideNumber <= 8; slideNumber += 1) {
      const slide = screen.getByAltText(`Slide ${slideNumber}`)
      expect(slide.parentElement?.className).toContain('opacity-0')
      expect(slide.parentElement?.className).not.toContain('opacity-100')
    }
  })

  it('restarts the slideshow interval when cameraRollDuration changes', () => {
    const slides = Array.from({ length: 4 }, (_, index) => createMediaSlide(index + 1))

    const { rerender } = renderHero({
      useCameraRoll: true,
      cameraRollMedia: slides,
      cameraRollDuration: 5,
    })

    rerender(<HeroWithImageConfig useCameraRoll cameraRollMedia={slides} cameraRollDuration={2} />)

    act(() => {
      vi.advanceTimersByTime(2000)
    })

    expect(screen.getByAltText('Slide 1').parentElement?.className).toContain('opacity-0')
    expect(screen.getByAltText('Slide 2').parentElement?.className).toContain('opacity-100')
    expect(screen.getByAltText('Slide 3').parentElement?.className).toContain('opacity-0')
  })

  it('keeps a single-slide camera roll mounted and active across timer ticks', () => {
    renderHero({
      useCameraRoll: true,
      cameraRollMedia: [createMediaSlide(1)],
      cameraRollDuration: 2,
    })

    expect(screen.getAllByRole('img')).toHaveLength(1)
    const slide1 = screen.getByAltText('Slide 1')
    expect(slide1.getAttribute('loading')).not.toBe('lazy')
    expect(slide1.parentElement?.className).toContain('opacity-100')
    expect(slide1.parentElement?.className).not.toContain('opacity-0')

    act(() => {
      vi.advanceTimersByTime(6000)
    })

    expect(screen.getAllByRole('img')).toHaveLength(1)
    expect(screen.getByAltText('Slide 1').parentElement?.className).toContain('opacity-100')
  })

  it('renders the single hero image unchanged when useCameraRoll is false', () => {
    renderHero({
      useCameraRoll: false,
      media: createMediaSlide(1),
      cameraRollMedia: [createMediaSlide(2), createMediaSlide(3)],
    })

    expect(screen.getAllByRole('img')).toHaveLength(1)
    const heroImage = screen.getByAltText('Slide 1')
    expect(heroImage.getAttribute('loading')).not.toBe('lazy')
    expect(screen.queryByAltText('Slide 2')).toBeNull()
    expect(screen.queryByAltText('Slide 3')).toBeNull()
  })
})
