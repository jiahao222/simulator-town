// 五元素通用属性体系：建筑与物品共用材料表，所有状态数值归一化到 0~1。
// 规则：水降温灭火、潮湿难点燃、木可燃、石耐火、风助燃、风干；无外部火源绝不自燃。

const ELEMENTS = ['water', 'fire', 'earth', 'wind', 'wood']
const ELEMENT_LABELS = {water: '水', fire: '火', earth: '土', wind: '风', wood: '木'}
const ELEMENT_ALIASES = {
  water: 'water', 水: 'water', 甘霖: 'water',
  fire: 'fire', 火: 'fire', 焰: 'fire',
  earth: 'earth', 土: 'earth', 地: 'earth',
  wind: 'wind', 风: 'wind', 氣: 'wind', 气: 'wind',
  wood: 'wood', 木: 'wood', 林: 'wood'
}

// 材料属性表。数值均用于确定性模拟，heatGain/coolRate/dryRate 等均为相对速率。
const MATERIALS = {
  wood: {
    label: '木梁', flammable: true, fuel: 0.78, burnRate: 0.50,
    fuelGain: 0.55, ignitionHeat: 0.55, ignitionWet: 0.45,
    fireResist: 0.05, heatGain: 1.0, coolRate: 0.55,
    wetRetain: 0.85, dryRate: 0.55, absorb: 0.55, extinguishWet: 0.52
  },
  stone: {
    label: '石材', flammable: false, fuel: 0.0, burnRate: 0.0,
    fuelGain: 0.0, ignitionHeat: 1.0, ignitionWet: 0.0,
    fireResist: 1.0, heatGain: 0.45, coolRate: 0.80,
    wetRetain: 0.35, dryRate: 0.28, absorb: 0.30, extinguishWet: 0.35
  },
  bronze: {
    label: '铜器', flammable: false, fuel: 0.0, burnRate: 0.0,
    fuelGain: 0.0, ignitionHeat: 1.0, ignitionWet: 0.0,
    fireResist: 0.90, heatGain: 1.45, coolRate: 1.15,
    wetRetain: 0.12, dryRate: 0.75, absorb: 0.15, extinguishWet: 0.30
  },
  cloth: {
    label: '麻布', flammable: true, fuel: 0.66, burnRate: 0.68,
    fuelGain: 0.45, ignitionHeat: 0.42, ignitionWet: 0.38,
    fireResist: 0.0, heatGain: 1.15, coolRate: 0.50,
    wetRetain: 1.0, dryRate: 0.42, absorb: 0.72, extinguishWet: 0.56
  }
}
const MATERIAL_ALIASES = {
  wood: 'wood', timber: 'wood', beam: 'wood', 木: 'wood', 木梁: 'wood', 木料: 'wood',
  stone: 'stone', rock: 'stone', 石: 'stone', 石材: 'stone',
  bronze: 'bronze', copper: 'bronze', 铜: 'bronze', 铜器: 'bronze',
  cloth: 'cloth', hemp: 'cloth', linen: 'cloth', 麻: 'cloth', 麻布: 'cloth'
}

const clamp01 = n => {
  const v = Number(n)
  if (!Number.isFinite(v)) return 0
  return v < 0 ? 0 : v > 1 ? 1 : v
}
const num = (v, fallback = 0) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}
const materialKey = v => {
  if (typeof v === 'string') {
    const s = v.trim()
    if (MATERIAL_ALIASES[s]) return MATERIAL_ALIASES[s]
    if (MATERIAL_ALIASES[s.toLowerCase()]) return MATERIAL_ALIASES[s.toLowerCase()]
  }
  return 'wood'
}
const elementKey = v => {
  if (typeof v === 'string') {
    const s = v.trim()
    if (ELEMENT_ALIASES[s]) return ELEMENT_ALIASES[s]
    if (ELEMENT_ALIASES[s.toLowerCase()]) return ELEMENT_ALIASES[s.toLowerCase()]
  }
  return 'earth'
}

export function elementLabel(key) {
  return ELEMENT_LABELS[elementKey(key)] || '无'
}

export function normalizeMaterial(material) {
  return materialKey(material)
}

export function materialInfo(material) {
  const key = materialKey(material)
  return {...MATERIALS[key], key}
}

export {ELEMENTS, ELEMENT_LABELS, MATERIALS}

// 新建筑/状态：元素只赋予初始亲和，不点燃。火属性神殿也不是一直起火。
export function newElementState(bp = {}) {
  const material = materialKey(bp && bp.material)
  const element = elementKey(bp && bp.element)
  const mat = MATERIALS[material]
  let wetness = 0.10
  let heat = 0.08
  let fuel = mat.fuel
  let integrity = 1
  if (element === 'water') { wetness += 0.28; heat -= 0.04; fuel *= 0.92 }
  else if (element === 'fire') { wetness -= 0.06; heat += 0.10 }
  else if (element === 'earth') { wetness -= 0.02; heat -= 0.03; integrity += 0.03 }
  else if (element === 'wind') { wetness -= 0.04; heat -= 0.01 }
  else if (element === 'wood') { wetness += 0.03; fuel *= 1.08 }
  wetness *= 0.55 + mat.wetRetain * 0.45
  return {
    material,
    element,
    wetness: clamp01(wetness),
    heat: clamp01(heat),
    fuel: clamp01(fuel),
    integrity: clamp01(integrity),
    burning: false
  }
}

function targetState(itemOrState) {
  if (!itemOrState || typeof itemOrState !== 'object') return null
  if (itemOrState.elementState && typeof itemOrState.elementState === 'object') return itemOrState.elementState
  return itemOrState
}

function ensureFields(s) {
  if (!s.material) s.material = materialKey(s.material)
  if (!s.element) s.element = elementKey(s.element)
  if (!ELEMENT_ALIASES[s.material]) s.material = materialKey(s.material)
  if (!ELEMENT_ALIASES[s.element]) s.element = elementKey(s.element)
  s.wetness = clamp01(s.wetness)
  s.heat = clamp01(s.heat)
  s.fuel = clamp01(s.fuel)
  s.integrity = s.integrity === undefined ? 1 : clamp01(s.integrity)
  s.burning = !!s.burning && !!MATERIALS[s.material].flammable
  return s
}

// 直接修改物品或状态。strength 越大效果越强，所有数值保持 0~1。
export function applyElement(itemOrState, element, strength = 1) {
  const s = targetState(itemOrState)
  if (!s) return itemOrState
  ensureFields(s)
  const el = elementKey(element)
  const amt = clamp01(strength)
  if (!Number.isFinite(Number(strength)) || amt <= 0) return itemOrState
  const mat = MATERIALS[s.material]

  if (el === 'water') {
    // 水降温、增湿、灭火。
    s.wetness = clamp01(s.wetness + amt * (0.20 + mat.absorb * 0.30))
    s.heat = clamp01(s.heat - amt * (0.28 + mat.coolRate * 0.22))
    s.burning = false
  } else if (el === 'fire') {
    // 火加热、蒸湿；只有可燃且足够干热的材料才会点燃。
    s.heat = clamp01(s.heat + amt * 0.50 * mat.heatGain)
    s.wetness = clamp01(s.wetness - amt * 0.26 * (0.7 + mat.heatGain * 0.3))
    const threshold = mat.ignitionHeat + s.wetness * 0.55
    if (mat.flammable && s.fuel > 0.03 && s.wetness < mat.ignitionWet && s.heat >= threshold) {
      s.burning = true
    }
    if (!mat.flammable) s.burning = false
  } else if (el === 'earth') {
    // 土压火、稳形；厚土可闷灭火焰。
    s.heat = clamp01(s.heat - amt * 0.16)
    s.wetness = clamp01(s.wetness + amt * 0.04)
    s.integrity = clamp01(s.integrity + amt * 0.03)
    if (amt >= 0.45) s.burning = false
  } else if (el === 'wind') {
    // 风干，并给已燃烧的火助燃；无火源时绝不生火。
    s.wetness = clamp01(s.wetness - amt * (0.12 + mat.dryRate * 0.10))
    if (s.burning) {
      s.heat = clamp01(s.heat + amt * 0.14 * (0.6 + mat.heatGain * 0.4))
      s.fuel = clamp01(s.fuel - amt * 0.035 * (0.5 + mat.burnRate))
    }
  } else if (el === 'wood') {
    // 木添燃料；只增加燃料，不凭空点燃。
    s.fuel = clamp01(s.fuel + amt * mat.fuelGain)
  }
  return itemOrState
}

// 物品工厂：至少支持木梁、石材、铜器、麻布，元素强度挂载后数值仍稳定在 0~1。
export function createItem(material, element, intensity = 1) {
  const m = materialKey(material)
  const el = elementKey(element)
  const mat = MATERIALS[m]
  const power = clamp01(intensity === undefined ? 1 : intensity)
  const item = {
    kind: 'item',
    material: m,
    materialLabel: mat.label,
    element: el,
    intensity: power,
    ...newElementState({material: m, element: el})
  }
  if (power > 0) applyElement(item, el, power)
  ensureFields(item)
  return item
}

// 推进建筑元素状态。只修改 pr.elementState，不修改蓝图或用户建筑其他字段。
// 燃烧损毁只在专门工坊（pr.workshop / pr.lab / state.workshop）中发生。
export function tickElements(pr, dt, opts = {}) {
  if (!pr || typeof pr !== 'object') return null
  if (!pr.elementState || typeof pr.elementState !== 'object') {
    pr.elementState = newElementState(pr.bp && typeof pr.bp === 'object' ? pr.bp : {})
  }
  const s = ensureFields(pr.elementState)
  const mat = MATERIALS[s.material]
  const step = Math.max(0, Math.min(10, num(dt, 0)))
  if (!step) return s
  const o = opts && typeof opts === 'object' ? opts : {}
  const rain = clamp01(typeof o.rain === 'boolean' ? (o.rain ? 1 : 0) : o.rain)
  const dry = clamp01(typeof o.dry === 'boolean' ? (o.dry ? 1 : 0) : o.dry)
  const wind = clamp01(typeof o.wind === 'boolean' ? (o.wind ? 1 : 0) : o.wind)

  // 甘霖：立即灭火，并按强度降温增湿。
  if (rain > 0) {
    s.burning = false
    s.wetness = clamp01(s.wetness + rain * (0.18 + mat.absorb * 0.35) * step)
    s.heat = clamp01(s.heat - rain * (0.35 + mat.coolRate * 0.35) * step)
  }

  // 干燥与风干。
  if (dry > 0) {
    const evap = dry * mat.dryRate * (0.55 + s.heat * 0.65) * step
    s.wetness = clamp01(s.wetness - evap)
  }
  if (wind > 0) {
    s.wetness = clamp01(s.wetness - wind * mat.dryRate * 0.75 * step)
  }

  // 燃烧只从已有火种延续，永不在此处自燃。
  if (s.burning) {
    if (!mat.flammable || rain > 0 || s.wetness >= mat.extinguishWet || s.fuel <= 0.02) {
      s.burning = false
    } else {
      const power = mat.burnRate * (0.35 + wind * 0.95) * step
      s.fuel = clamp01(s.fuel - power)
      s.heat = clamp01(s.heat + power * (0.95 - mat.fireResist * 0.5))
      s.wetness = clamp01(s.wetness - power * 0.28)
      if (mat.flammable && (pr.workshop === true || pr.lab === true || s.workshop === true)) {
        s.integrity = clamp01(s.integrity - power * 0.22)
      }
      if (s.fuel <= 0.02) s.burning = false
    }
  }

  // 环境散热趋近常温 0.1；雨天更快。
  const ambient = 0.1
  const cool = Math.min(1, mat.coolRate * (0.28 + rain * 0.85 + (s.burning ? 0.05 : 0.2)) * step)
  s.heat = clamp01(s.heat + (ambient - s.heat) * cool)

  // 无风无干燥时也有极缓的自然回干。
  s.wetness = clamp01(s.wetness - mat.dryRate * 0.03 * step)

  return s
}
