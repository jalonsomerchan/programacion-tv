import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

export function validateGuide(guide, now = Date.now()) {
  if (!guide?.channels?.length || !guide?.programmes?.length) throw new Error('La guía no contiene canales o programas')
  const ids = new Set(guide.channels.map(c => c.id))
  const live = new Set(), upcoming = new Set()
  for (const p of guide.programmes) {
    if (!ids.has(p.channelId) || !Number.isFinite(p.startMs) || !Number.isFinite(p.stopMs) || p.stopMs <= p.startMs) continue
    if (p.startMs <= now && p.stopMs > now) live.add(p.channelId)
    if (p.stopMs > now + 6 * 3600000 && p.startMs <= now + 24 * 3600000) upcoming.add(p.channelId)
  }
  if (live.size < 10 || upcoming.size < 10) throw new Error('La guía no tiene cobertura suficiente para hoy y las próximas horas')
  return { liveChannels: live.size, upcomingChannels: upcoming.size }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = process.argv[2] || 'public/data/guide.json'
  const guide = JSON.parse(await readFile(path, 'utf8'))
  console.log(validateGuide(guide))
  if (process.argv.includes('--fallback')) {
    guide.metadata = { ...guide.metadata, fallbackUsed: true }
    await writeFile(path, JSON.stringify(guide) + '\n')
  }
}
