import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  availableCategories,
  eventPhotoContext,
  eventPhotoIds,
  eventsForFilter,
  resolveEvents,
  showTrainingFor,
  sortNewestFirst,
  visibleFilters,
} from '../src/lib/galleryModel.ts'
import type { GalleryEventConfig, GalleryPhoto } from '../src/lib/galleryModel.ts'
import { galleryEvents } from '../src/config/galleryEvents.ts'

function photo(id: string): GalleryPhoto {
  return { id, src: `${id}.webp`, width: 1600, height: 1200, thumbSrc: `${id}-thumb.webp`, thumbWidth: 600, thumbHeight: 450, alt: id }
}

const photos = new Map(['a', 'b', 'c', 'd'].map((id) => [id, photo(id)]))

function event(overrides: Partial<GalleryEventConfig> = {}): GalleryEventConfig {
  return {
    id: 'grad',
    category: 'graduaciones',
    title: 'Graduación',
    dateTime: '2026-11',
    dateLabel: 'Noviembre de 2026',
    description: ['Texto'],
    collections: [
      { id: 'bjj', title: 'BJJ', photoIds: ['a', 'b'] },
      { id: 'll', title: 'Luta Livre', photoIds: ['c'] },
    ],
    ...overrides,
  }
}

describe('resolveEvents', () => {
  it('links collections to existing photos in order', () => {
    const [resolved] = resolveEvents([event()], photos)
    assert.deepEqual(resolved.collections.map((c) => c.photos.map((p) => p.id)), [['a', 'b'], ['c']])
    assert.equal(resolved.collections[0].featured.id, 'a')
  })

  it('puts the chosen featured photo first without duplicating it', () => {
    const [resolved] = resolveEvents(
      [event({ collections: [{ id: 'bjj', title: 'BJJ', photoIds: ['a', 'b', 'c'], featuredPhotoId: 'b' }] })],
      photos,
    )
    assert.deepEqual(resolved.collections[0].photos.map((p) => p.id), ['b', 'a', 'c'])
  })

  it('falls back to the first photo when the featured id does not exist', () => {
    const [resolved] = resolveEvents(
      [event({ collections: [{ id: 'bjj', title: 'BJJ', photoIds: ['a'], featuredPhotoId: 'missing' }] })],
      photos,
    )
    assert.equal(resolved.collections[0].featured.id, 'a')
  })

  it('ignores unknown and repeated photo ids', () => {
    const [resolved] = resolveEvents(
      [event({ collections: [{ id: 'bjj', title: 'BJJ', photoIds: ['a', 'zzz', 'a', 'b'] }] })],
      photos,
    )
    assert.deepEqual(resolved.collections[0].photos.map((p) => p.id), ['a', 'b'])
  })

  it('drops collections without photos and events without collections', () => {
    const partial = resolveEvents(
      [event({ collections: [{ id: 'bjj', title: 'BJJ', photoIds: [] }, { id: 'll', title: 'LL', photoIds: ['c'] }] })],
      photos,
    )
    assert.deepEqual(partial[0].collections.map((c) => c.id), ['ll'])

    const empty = resolveEvents([event({ collections: [{ id: 'bjj', title: 'BJJ', photoIds: ['missing'] }] })], photos)
    assert.deepEqual(empty, [])
  })
})

describe('filters', () => {
  const resolved = resolveEvents([event()], photos)

  it('lists only categories with content, in display order', () => {
    assert.deepEqual(availableCategories([photo('d')], resolved), ['entrenamientos', 'graduaciones'])
    assert.deepEqual(availableCategories([], resolved), ['graduaciones'])
    assert.deepEqual(availableCategories([photo('d')], []), ['entrenamientos'])
  })

  it('hides the filter bar when there is a single category', () => {
    assert.deepEqual(visibleFilters(['entrenamientos']), [])
    assert.deepEqual(
      visibleFilters(['entrenamientos', 'graduaciones']).map((f) => f.label),
      ['Todos', 'Entrenamientos', 'Graduaciones'],
    )
  })

  it('selects events and training photos for each filter', () => {
    assert.equal(eventsForFilter(resolved, 'todos').length, 1)
    assert.equal(eventsForFilter(resolved, 'graduaciones').length, 1)
    assert.equal(eventsForFilter(resolved, 'eventos').length, 0)
    assert.equal(eventsForFilter(resolved, 'entrenamientos').length, 0)
    assert.equal(showTrainingFor('todos'), true)
    assert.equal(showTrainingFor('entrenamientos'), true)
    assert.equal(showTrainingFor('graduaciones'), false)
  })

  it('collects event photo ids so they are not repeated among training photos', () => {
    assert.deepEqual([...eventPhotoIds([event()])].sort(), ['a', 'b', 'c'])
  })
})

describe('eventPhotoContext', () => {
  it('gives each event photo its collection title and position', () => {
    const context = eventPhotoContext([event()])
    assert.deepEqual(context.get('b'), { collectionTitle: 'BJJ', position: 2, total: 2 })
    assert.deepEqual(context.get('c'), { collectionTitle: 'Luta Livre', position: 1, total: 1 })
    assert.equal(context.get('d'), undefined)
  })
})

describe('galleryEvents config', () => {
  it('uses month-only or full ISO dates', () => {
    for (const config of galleryEvents) assert.match(config.dateTime, /^\d{4}-\d{2}(-\d{2})?$/)
  })

  it('has unique event and collection ids', () => {
    const ids = galleryEvents.flatMap((e) => [e.id, ...e.collections.map((c) => `${e.id}/${c.id}`)])
    assert.equal(new Set(ids).size, ids.length)
  })

  it('hides configured events whose photos are not available', () => {
    assert.deepEqual(resolveEvents(galleryEvents, photos), [])
  })
})

describe('multiple events', () => {
  const twoEvents: GalleryEventConfig[] = [
    event({ id: 'older', dateTime: '2026-11', collections: [{ id: 'old', title: 'Old', photoIds: ['a', 'b'] }] }),
    event({ id: 'newer', dateTime: '2026-11-29', collections: [{ id: 'new', title: 'New', photoIds: ['c'] }] }),
  ]

  it('shows events newest first regardless of config order', () => {
    assert.deepEqual(resolveEvents(twoEvents, photos).map((e) => e.id), ['newer', 'older'])
    assert.deepEqual(resolveEvents([...twoEvents].reverse(), photos).map((e) => e.id), ['newer', 'older'])
  })

  it('orders full dates, months and years in reverse chronological order', () => {
    const dates = ['2025-12-01', '2026-11', '2026-01-15', '2026-11-29', '2026-11-02']
    assert.deepEqual(
      sortNewestFirst(dates.map((dateTime) => ({ dateTime }))).map((e) => e.dateTime),
      ['2026-11-29', '2026-11-02', '2026-11', '2026-01-15', '2025-12-01'],
    )
  })

  it('keeps config order for events on the same date', () => {
    const same = [{ dateTime: '2026-11', id: 1 }, { dateTime: '2026-11', id: 2 }]
    assert.deepEqual(sortNewestFirst(same).map((e) => e.id), [1, 2])
  })

  it('keeps each photo in its own event', () => {
    const [newer, older] = resolveEvents(twoEvents, photos)
    assert.deepEqual(newer.collections.flatMap((c) => c.photos.map((p) => p.id)), ['c'])
    assert.deepEqual(older.collections.flatMap((c) => c.photos.map((p) => p.id)), ['a', 'b'])
  })
})

describe('configured graduations', () => {
  const allIds = galleryEvents.flatMap((e) => e.collections.flatMap((c) => c.photoIds))
  const configuredPhotos = new Map(allIds.map((id) => [id, photo(id)]))
  const resolved = resolveEvents(galleryEvents, configuredPhotos)

  it('shows the 29 November 2026 graduation before the November 2026 one', () => {
    assert.deepEqual(resolved.map((e) => e.id).slice(0, 2), ['graduacion-2026-11-29', 'graduacion-bjj-luta-livre-2026-11'])
    const [latest] = resolved
    assert.equal(latest.category, 'graduaciones')
    assert.equal(latest.dateTime, '2026-11-29')
    assert.equal(latest.dateLabel, '29 de noviembre de 2026')
  })

  it('links the new graduation to its five photos, group photo featured', () => {
    const [collection] = resolved[0].collections
    assert.equal(resolved[0].collections.length, 1)
    assert.equal(collection.featured.id, 'graduacion-2026-11-29-bjj-grupo')
    assert.deepEqual(collection.photos.map((p) => p.id), [
      'graduacion-2026-11-29-bjj-grupo',
      'graduacion-2026-11-29-bjj-01',
      'graduacion-2026-11-29-bjj-02',
      'graduacion-2026-11-29-bjj-03',
      'graduacion-2026-11-29-bjj-04',
    ])
  })

  it('preserves the previous November 2026 graduation unchanged', () => {
    const previous = resolved.find((e) => e.id === 'graduacion-bjj-luta-livre-2026-11')
    assert.ok(previous)
    assert.equal(previous.dateTime, '2026-11')
    assert.equal(previous.dateLabel, 'Noviembre de 2026')
    assert.deepEqual(
      previous.collections.map((c) => [c.id, c.featured.id, c.photos.map((p) => p.id)]),
      [
        ['graduacion-bjj', 'graduacion-bjj-grupo', ['graduacion-bjj-grupo', 'graduacion-bjj-01', 'graduacion-bjj-02', 'graduacion-bjj-03', 'graduacion-bjj-04']],
        ['graduacion-luta-livre', 'graduacion-luta-livre-grupo', ['graduacion-luta-livre-grupo']],
      ],
    )
  })

  it('never assigns a photo to more than one collection', () => {
    assert.equal(new Set(allIds).size, allIds.length)
  })

  it('has collection ids unique across events (they become DOM ids)', () => {
    const ids = galleryEvents.flatMap((e) => e.collections.map((c) => c.id))
    assert.equal(new Set(ids).size, ids.length)
  })

  it('keeps every graduation photo out of the training photos', () => {
    const training = [...configuredPhotos.keys(), 'whatsapp-image-2026-11-08-at-09-57-41'].filter(
      (id) => !eventPhotoIds(galleryEvents).has(id),
    )
    assert.deepEqual(training, ['whatsapp-image-2026-11-08-at-09-57-41'])
  })
})
