const SKILL_ICONS: Record<string, string> = {
  speed: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_10011.png',
  speednegative: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_10014.png',
  stamina: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_10021.png',
  staminanegative: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_10024.png',
  power: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_10031.png',
  powernegative: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_10034.png',
  guts: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_10041.png',
  gutsnegative: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_10044.png',
  gate: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_10051.png',
  gatenegative: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_10054.png',
  super7: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_10061.png',
  recovery: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_20021.png',
  recoverynegative: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_20024.png',
  recoverydebuff: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_30051.png',
  velocity: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_20011.png',
  velocitynegative: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_20014.png',
  velocitydebuff: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_30011.png',
  accel: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_20041.png',
  accelnegative: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_20044.png',
  acceldebuff: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_30021.png',
  flow: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_20051.png',
  focus: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_20061.png',
  focusnegative: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_20064.png',
  vision: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_20091.png',
  visiondebuff: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_30071.png',
  frenzy: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_30041.png',
  runaway: 'https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_40012.png',
}

export const SUPPORT_ICONS: Record<string, string> = {
  speed: 'https://gametora.com/images/umamusume/icons/utx_ico_obtain_00.png',
  stamina: 'https://gametora.com/images/umamusume/icons/utx_ico_obtain_01.png',
  power: 'https://gametora.com/images/umamusume/icons/utx_ico_obtain_02.png',
  guts: 'https://gametora.com/images/umamusume/icons/utx_ico_obtain_03.png',
  wit: 'https://gametora.com/images/umamusume/icons/utx_ico_obtain_04.png',
  pal: 'https://gametora.com/images/umamusume/icons/utx_ico_obtain_05.png',
  group: 'https://gametora.com/images/umamusume/icons/utx_ico_obtain_06.png',
}

function family(category: string) {
  let key = category.toLowerCase()
  if (key.startsWith('golden') || key.startsWith('rainbow')) {
    key = key.replace(/^(golden|rainbow)/, '')
  }
  if (key.startsWith('evo') && key.length > 3) key = key.slice(3)
  return key
}

// Evolved variants of the category icons (GameTora icon ids ending in 6).
const EVO_SKILL_ICON_IDS: Record<string, number> = {
  speed: 10016,
  stamina: 10026,
  power: 10036,
  guts: 10046,
  gate: 10056,
  super7: 10066,
  velocity: 20016,
  recovery: 20026,
  accel: 20046,
  flow: 20056,
  focus: 20066,
  vision: 20096,
  velocitydebuff: 30016,
  acceldebuff: 30026,
  recoverydebuff: 30056,
  visiondebuff: 30076,
}

export function skillIcon(category: string) {
  const key = family(category)
  const lower = category.toLowerCase()
  const evoId = lower.startsWith('evo') ? EVO_SKILL_ICON_IDS[key] : undefined
  if (evoId) return `https://media.gametora.com/umamusume/skills/icon/${evoId}.png`
  return SKILL_ICONS[key] || SKILL_ICONS[lower] || ''
}

export const SKILL_TYPE_FILTERS: Array<{ id: string; label: string; icon: string; families: string[] }> = [
  { id: 'speed', label: 'Speed', icon: SKILL_ICONS.speed, families: ['speed', 'speednegative'] },
  { id: 'stamina', label: 'Stamina', icon: SKILL_ICONS.stamina, families: ['stamina', 'staminanegative'] },
  { id: 'power', label: 'Power', icon: SKILL_ICONS.power, families: ['power', 'powernegative'] },
  { id: 'guts', label: 'Guts', icon: SKILL_ICONS.guts, families: ['guts', 'gutsnegative'] },
  { id: 'gate', label: 'Gate', icon: SKILL_ICONS.gate, families: ['gate', 'gatenegative'] },
  { id: 'super7', label: 'Super 7', icon: SKILL_ICONS.super7, families: ['super7'] },
  { id: 'recovery', label: 'Recovery', icon: SKILL_ICONS.recovery, families: ['recovery', 'recoverynegative', 'recoverydebuff'] },
  { id: 'velocity', label: 'Velocity', icon: SKILL_ICONS.velocity, families: ['velocity', 'velocitynegative', 'velocitydebuff'] },
  { id: 'accel', label: 'Accel', icon: SKILL_ICONS.accel, families: ['accel', 'accelnegative', 'acceldebuff'] },
  { id: 'flow', label: 'Flow', icon: SKILL_ICONS.flow, families: ['flow'] },
  { id: 'focus', label: 'Focus', icon: SKILL_ICONS.focus, families: ['focus', 'focusnegative'] },
  { id: 'vision', label: 'Vision', icon: SKILL_ICONS.vision, families: ['vision', 'visiondebuff'] },
  { id: 'frenzy', label: 'Frenzy', icon: SKILL_ICONS.frenzy, families: ['frenzy'] },
  { id: 'runaway', label: 'Runaway', icon: SKILL_ICONS.runaway, families: ['runaway'] },
]

export function skillMatchesType(category: string, typeId: string) {
  const group = SKILL_TYPE_FILTERS.find((item) => item.id === typeId)
  if (!group) return false
  return group.families.includes(family(category))
}

export const SKILL_RARITIES = [
  { value: 'normal', label: 'Normal' },
  { value: 'rare', label: 'Rare' },
  { value: 'unique', label: 'Unique' },
  { value: 'evo', label: 'Evolved' },
]

function categoryLabel(value: string) {
  const text = value
    .replace(/^golden/, 'golden ')
    .replace(/^rainbow/, 'rainbow ')
    .replace(/^evo/, 'evolved ')
    .replace('negative', ' negative')
    .replace('debuff', ' debuff')
    .replace(/\s+/g, ' ')
    .trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export const SKILL_CATEGORIES = [
  'speed', 'goldenspeed', 'speednegative', 'evospeed',
  'stamina', 'goldenstamina', 'staminanegative', 'evostamina',
  'power', 'goldenpower', 'powernegative', 'evopower',
  'guts', 'gutsnegative', 'evoguts',
  'gate', 'gatenegative', 'evogate',
  'super7', 'goldensuper7', 'evosuper7',
  'recovery', 'goldenrecovery', 'rainbowrecovery', 'recoverynegative', 'evorecovery', 'recoverydebuff', 'goldenrecoverydebuff', 'evorecoverydebuff',
  'velocity', 'goldenvelocity', 'rainbowvelocity', 'velocitynegative', 'goldenvelocitynegative', 'evovelocity', 'velocitydebuff', 'goldenvelocitydebuff', 'evovelocitydebuff',
  'accel', 'goldenaccel', 'rainbowaccel', 'accelnegative', 'evoaccel', 'acceldebuff', 'goldenacceldebuff', 'evoacceldebuff',
  'flow', 'goldenflow', 'evoflow',
  'focus', 'goldenfocus', 'focusnegative', 'evofocus',
  'vision', 'goldenvision', 'evovision', 'visiondebuff', 'goldenvisiondebuff', 'evovisiondebuff',
  'frenzy', 'runaway', 'carnival',
].map((value) => ({ value, label: categoryLabel(value) }))

export const SUPPORT_RARITIES = [
  { value: 'r', label: 'R' },
  { value: 'sr', label: 'SR' },
  { value: 'ssr', label: 'SSR' },
]

export const CARD_EVENT_STATUS = [
  { value: 'done', label: 'Done' },
  { value: 'partial', label: 'Partial' },
  { value: 'todo', label: 'To do' },
]

export const UMA_RARITIES = [
  { value: '⭐⭐⭐', label: '⭐⭐⭐' },
  { value: '⭐⭐', label: '⭐⭐' },
  { value: '⭐', label: '⭐' },
]

export const UMA_TYPES = [
  'Original', 'Summer', 'Commander', 'Anime Collab', 'Ballroom', 'Christmas', 'Camping',
  'Fantasy', 'New Year', 'BLAZE', 'Festival', 'Wedding', 'Halloween', 'Valentines',
  'Steampunk', 'Grand Live', 'Full Armor', 'Cheerleader',
].map((value) => ({ value, label: value }))

export const SUPPORT_TYPES = [
  { id: 'speed', label: 'Speed' },
  { id: 'stamina', label: 'Stamina' },
  { id: 'power', label: 'Power' },
  { id: 'guts', label: 'Guts' },
  { id: 'wit', label: 'Wit' },
  { id: 'pal', label: 'Pal' },
  { id: 'group', label: 'Group' },
]
