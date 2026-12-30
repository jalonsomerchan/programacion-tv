import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateGuide } from './validate-guide.mjs'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const now = Date.now()
const channels = Array.from({ length: 12 }, (_, i) => ({ id: 'channel-' + i }))
const makeGuide = offset => ({
  channels,
  programmes: channels.flatMap(c => [
    { channelId: c.id, startMs: now + offset - 3600000, stopMs: now + offset + 3600000 },
    { channelId: c.id, startMs: now + offset + 3600000, stopMs: now + offset + 24 * 3600000 },
  ]),
})
test('accepts a guide with current and upcoming coverage', () => {
  assert.deepEqual(validateGuide(makeGuide(0), now), { liveChannels: 12, upcomingChannels: 12 })
})
test('rejects expired EPG even when freshly generated', () => {
  assert.throws(() => validateGuide({ ...makeGuide(-100 * 86400000), metadata: { generatedAt: new Date().toISOString() } }, now), /cobertura/)
})
test('rejects partial, empty and broken guides', () => {
  assert.throws(() => validateGuide({ channels, programmes: [] }, now))
  assert.throws(() => validateGuide({ channels, programmes: makeGuide(0).programmes.slice(0, 6) }, now))
  assert.throws(() => validateGuide(makeGuide(5 * 86400000), now))
})
test('production converter discards year-old records and duplicate broadcasts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tv-guide-'))
  const fmt = t => new Date(t).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000'
  const programme = (id, begin, end) => `<programme channel="${id}" start="${fmt(begin)}" stop="${fmt(end)}"><title>Prueba</title></programme>`
  const parts = channels.flatMap(c => [
    `<channel id="${c.id}"><display-name>${c.id}</display-name></channel>`,
    programme(c.id, now - 3600000, now + 3600000),
    programme(c.id, now - 3600000, now + 3600000),
    programme(c.id, now + 3600000, now + 24 * 3600000),
    programme(c.id, now - 365 * 86400000, now - 364 * 86400000)
  ])
  const input = join(dir, 'guide.xml'), output = join(dir, 'guide.json')
  try {
    await writeFile(input, '<tv>' + parts.join('') + '</tv>')
    execFileSync(process.execPath, ['scripts/build-guide.mjs', input, output])
    const guide = JSON.parse(await readFile(output, 'utf8'))
    assert.equal(guide.programmes.length, 24)
    assert.equal(guide.metadata.source, 'https://www.open-epg.com/files/spain.xml.gz')
    assert.equal(validateGuide(guide, now).liveChannels, 12)
  } finally { await rm(dir, { recursive: true, force: true }) }
})
