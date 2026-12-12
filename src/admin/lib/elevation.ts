// Height profile for the visualizer's Slope row, the same way the bot's course chart
// draws it (scripts/courseMapRenderer.js buildElevationProfile).

export type SlopeSegment = { start: number; end: number; type: string; change?: number }
export type SlopePiece = { start: number; end: number; type: 'uphill' | 'downhill' | 'flat'; y1: number; y2: number }

function delta(segment: SlopeSegment) {
  const span = segment.end - segment.start
  if (!(span > 0)) return 0
  if (typeof segment.change === 'number' && Number.isFinite(segment.change)) return (segment.change / 100) * span
  if (segment.type.includes('uphill')) return span / 100
  if (segment.type.includes('downhill')) return -span / 100
  return 0
}

/**
 * Each slope segment with the height at its ends as a fraction of the row from the top
 * (0 = top, 1 = bottom). With a course `scale` the heights are absolute, like the bot's;
 * otherwise the profile is stretched to fit.
 */
export function slopeProfile(segments: SlopeSegment[], scale: number | null = null): SlopePiece[] {
  const sorted = [...segments].filter((s) => s.end > s.start).sort((a, b) => a.start - b.start)
  if (!sorted.length) return []
  const heights = [0]
  for (const segment of sorted) heights.push(heights[heights.length - 1] + delta(segment))
  const min = Math.min(...heights)
  const max = Math.max(...heights)
  const baseline = 0.56
  const amplitude = 0.4
  const y = (value: number) => {
    if (scale && scale > 0) return baseline - (value / scale) * amplitude
    const center = (min + max) / 2
    const half = Math.max((max - min) / 2, 0.5)
    return baseline - ((value - center) / half) * amplitude
  }
  return sorted.map((segment, index) => ({
    start: segment.start,
    end: segment.end,
    type: segment.type.includes('uphill') ? 'uphill' : segment.type.includes('downhill') ? 'downhill' : 'flat',
    y1: Math.max(0.02, Math.min(0.98, y(heights[index]))),
    y2: Math.max(0.02, Math.min(0.98, y(heights[index + 1]))),
  }))
}
