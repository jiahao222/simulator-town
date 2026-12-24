import { validName, normalizeFree, freeCost, freeLayout } from './freeform.js'
import {readSpec,sizedWood} from './workspec.js'
export { validName }
// 《潮生纪》建筑蓝图协议：规范化、木料成本、选址与本地柱网布局。
const BUILDINGS = {
  temple: {
    bays: 3, depth: 3, levels: 1, steps: 3, roof: 'gable', material: 'wood',
    accent: 'jade', courtyard: false, element: 'water', site: 'auto', name: '神殿'
  },
  granary: {
    bays: 3, depth: 2, levels: 1, steps: 2, roof: 'gable', material: 'wood',
    accent: 'bronze', courtyard: false, element: 'earth', site: 'auto', name: '粮仓'
  },
  watchtower: {
    bays: 2, depth: 2, levels: 2, steps: 1, roof: 'spire', material: 'wood',
    accent: 'slate', courtyard: false, element: 'wind', site: 'auto', name: '瞭望塔'
  }
}
const SITES = {
  east: { x: 0.058, y: 0.493 },
  west: { x: -0.394, y: 0.138 },
  south: { x: -0.079, y: 0.024 }
}
const SITE_ORDER = ['east', 'west', 'south']
const ROOFS = new Set(['gable', 'hip', 'spire'])
const MATERIALS = new Set(['wood', 'stone'])
const ACCENTS = new Set(['jade', 'cinnabar', 'bronze', 'slate'])
const ELEMENTS = new Set(['water', 'fire', 'earth', 'wind', 'wood'])
const SITE_KEYS = new Set(['auto', 'east', 'west', 'south'])
const TIMBERS = new Set(['cedar', 'oak', 'pine'])
const TILES = new Set(['celadon', 'ink', 'clay'])
const DRAWING_KEYS = ['posts', 'beams', 'timber', 'tile', 'pitch', 'rise', 'overhang']
const HAS = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
const NUM = (v, lo, hi) => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi
const DIRTY = /[\u0000-\u001f\u007f-\u009f<>{}`\\]|script|javascript\s*:|data\s*:|vbscript\s*:|on(?:error|load|click|mouseover|focus|submit|change|input)\s*=|eval\s*\(|function\s*\(|=>|import\s*\(|require\s*\(|process\s*\.|bearer\s+|sk-[a-z0-9]|rk-[a-z0-9]|api[_-]?key|access[_-]?key|password|passwd|passphrase|secret|token|credential|authorization|cookie|密钥|密码|口令|令牌|凭证|私钥|凭据/i

function getField(raw, key, fallback) {
  if (!HAS(raw, key) || raw[key] === undefined) return fallback
  return raw[key]
}

function validateDrawingInternal(raw) {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    if (Object.keys(raw).length !== DRAWING_KEYS.length) return null
    for (const key of DRAWING_KEYS) if (!HAS(raw, key)) return null

    const rawPosts = raw.posts
    if (!Array.isArray(rawPosts) || rawPosts.length < 4 || rawPosts.length > 20) return null
    const posts = []
    for (const p of rawPosts) {
      if (!Array.isArray(p) || p.length !== 2) return null
      const [u, v] = p
      if (!Number.isInteger(u) || !Number.isInteger(v) || u < 0 || u > 100 || v < 0 || v > 100) return null
      posts.push([u, v])
    }
    for (let i = 0; i < posts.length; i++) {
      for (let j = i + 1; j < posts.length; j++) {
        const du = posts[i][0] - posts[j][0]
        const dv = posts[i][1] - posts[j][1]
        if (du * du + dv * dv < 144) return null
      }
    }
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
    for (const [u, v] of posts) {
      if (u < minU) minU = u
      if (u > maxU) maxU = u
      if (v < minV) minV = v
      if (v > maxV) maxV = v
    }
    if (maxU - minU < 60 || maxV - minV < 60) return null
    const hasCorner = (u, v) => posts.some(p => p[0] === u && p[1] === v)
    if (!hasCorner(minU, minV) || !hasCorner(minU, maxV)
      || !hasCorner(maxU, minV) || !hasCorner(maxU, maxV)) return null

    const rawBeams = raw.beams
    if (!Array.isArray(rawBeams) || rawBeams.length < 4 || rawBeams.length > 36) return null
    const beams = []
    const seen = new Set()
    const adj = Array.from({ length: posts.length }, () => [])
    for (const b of rawBeams) {
      if (!Array.isArray(b) || b.length !== 2) return null
      const [i, j] = b
      if (!Number.isInteger(i) || !Number.isInteger(j)) return null
      if (i < 0 || j < 0 || i >= posts.length || j >= posts.length) return null
      if (i === j) return null
      const lo = Math.min(i, j), hi = Math.max(i, j)
      const key = lo + ':' + hi
      if (seen.has(key)) return null
      seen.add(key)
      if (posts[i][0] !== posts[j][0] && posts[i][1] !== posts[j][1]) return null
      beams.push([i, j])
      adj[i].push(j)
      adj[j].push(i)
    }
    const visited = new Set([0])
    const stack = [0]
    while (stack.length) {
      const cur = stack.pop()
      for (const next of adj[cur]) {
        if (!visited.has(next)) { visited.add(next); stack.push(next) }
      }
    }
    if (visited.size !== posts.length) return null

    if (typeof raw.timber !== 'string' || !TIMBERS.has(raw.timber)) return null
    if (typeof raw.tile !== 'string' || !TILES.has(raw.tile)) return null
    if (!NUM(raw.pitch, 28, 46) || !NUM(raw.rise, 30, 44) || !NUM(raw.overhang, 6, 12)) return null
    return {
      posts, beams, timber: raw.timber, tile: raw.tile,
      pitch: raw.pitch, rise: raw.rise, overhang: raw.overhang
    }
  } catch {
    return null
  }
}

export function normalizeBlueprint(raw) {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    if (raw.building === 'free') return normalizeFree(raw)
    if (typeof raw.building !== 'string' || !HAS(BUILDINGS, raw.building)) return null
    const def = BUILDINGS[raw.building]
    const pick = (key) => getField(raw, key, def[key])

    const rawName = pick('name')
    const name = rawName === undefined ? def.name : validName(rawName)
    if (!name) return null

    const bays = pick('bays'), depth = pick('depth'), levels = pick('levels'), steps = pick('steps')
    if (!NUM(bays, 2, 4) || !NUM(depth, 2, 3) || !NUM(levels, 1, 2) || !NUM(steps, 1, 4)) return null

    const roof = pick('roof'), material = pick('material'), accent = pick('accent')
    const courtyard = pick('courtyard'), element = pick('element'), site = pick('site')
    if (typeof roof !== 'string' || !ROOFS.has(roof)) return null
    if (typeof material !== 'string' || !MATERIALS.has(material)) return null
    if (typeof accent !== 'string' || !ACCENTS.has(accent)) return null
    if (typeof courtyard !== 'boolean') return null
    if (typeof element !== 'string' || !ELEMENTS.has(element)) return null
    if (typeof site !== 'string' || !SITE_KEYS.has(site)) return null

    // 建筑长宽不得超过 .114（按本地柱网尺寸计算）。
    if (0.026 * bays > 0.114 || 0.028 * depth > 0.114) return null

    const spec=readSpec(raw)
    if(!spec)return null
    const out = { building: raw.building, name, site, bays, depth, levels, steps, roof, material, accent, courtyard, element,...spec }
    if (HAS(raw, 'drawing')) {
      const drawing = validateDrawingInternal(raw.drawing)
      if (!drawing) return null
      out.drawing = drawing
    }
    return out
  } catch {
    return null
  }
}

export function costOf(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && raw.building === 'free') return freeCost(raw)
  const bp = normalizeBlueprint(raw)
  if (!bp) return 0
  if (bp.building === 'free') return freeCost(bp)
  return sizedWood(bp,8 + (bp.bays - 2) * 2 + (bp.depth - 2) * 2 + (bp.levels - 1) * 5
    + (bp.courtyard ? 1 : 0) + (bp.roof === 'spire' ? 1 : 0))
}

function occupiedSites(t) {
  const used = new Set()
  if (t && t.projects !== undefined && !Array.isArray(t.projects)) return null
  const projects = t && Array.isArray(t.projects) ? t.projects : []
  for (const pr of projects) {
    if (!pr || typeof pr !== 'object') continue
    if (typeof pr.site === 'string' && HAS(SITES, pr.site)) {
      used.add(pr.site)
      continue
    }
    if (typeof pr.x === 'number' && typeof pr.y === 'number') {
      for (const s of SITE_ORDER) {
        const p = SITES[s]
        if (Math.abs(pr.x - p.x) < 1e-9 && Math.abs(pr.y - p.y) < 1e-9) {
          used.add(s)
          break
        }
      }
    }
  }
  return used
}

export function siteFor(t, raw) {
  const bp = normalizeBlueprint(raw)
  if (!bp) return null
  const used = occupiedSites(t)
  if (!used) return null
  const order = bp.site === 'auto' ? SITE_ORDER : [bp.site]
  for (const site of order) {
    if (used.has(site)) continue
    const pos = SITES[site]
    return { site, x: pos.x, y: pos.y }
  }
  return null
}

export function layoutOf(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && raw.building === 'free') return freeLayout(raw)
  const bp = normalizeBlueprint(raw)
  if (!bp) return null
  if (bp.building === 'free') return freeLayout(bp)
  const width = 0.026 * bp.bays
  const depth = 0.028 * bp.depth
  const steps = 0.0026
  if (bp.drawing) {
    const posts = bp.drawing.posts.map(([u, v]) => ({
      x: (u / 100 - 0.5) * width,
      z: (v / 100 - 0.5) * depth
    }))
    return { width, depth, posts, stepHeight: steps, storyHeight: bp.drawing.rise / 1000 }
  }
  const posts = []
  const halfW = width / 2, halfD = depth / 2
  for (let j = 0; j <= bp.depth; j++) {
    const z = j === bp.depth ? halfD : -halfD + (j * depth) / bp.depth
    for (let i = 0; i <= bp.bays; i++) {
      const x = i === bp.bays ? halfW : -halfW + (i * width) / bp.bays
      posts.push({ x, z })
    }
  }
  return { width, depth, posts, stepHeight: steps, storyHeight: 0.038 }
}

const CN_DIGITS = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
function cnInt(token) {
  if (typeof token !== 'string' || !token) return null
  if (/^[0-9]+$/.test(token)) return Number(token)
  let total = 0, current = 0, saw = false
  for (const ch of token) {
    if (HAS(CN_DIGITS, ch)) {
      current = CN_DIGITS[ch]
      saw = true
    } else if (ch === '十') {
      if (!saw) current = 1
      total += current * 10
      current = 0
      saw = true
    } else if (ch === '百') {
      if (!saw) current = 1
      total += current * 100
      current = 0
      saw = true
    } else return null
  }
  return saw ? total + current : null
}
const CN = '[0-9]+|[零〇一二两三四五六七八九十百]+'
const NEG = /不|没|无|未|勿|莫|别(?:建|造|盖|修|弄)|禁止|严禁|取消|停止|拆除|拒绝|放弃|否定|并非|不是/
const INTENT = /建造|修建|兴建|营造|盖建|搭建|建立|建设|建|修|盖|筑|造/
const TYPE_PATTERNS = [
  ['temple', /神殿|神庙|寺院|寺庙|庙宇|道观|庙|殿/],
  ['granary', /粮仓|粮食仓|谷仓|仓廪|仓库|仓/],
  ['watchtower', /瞭望塔|望塔|哨塔|塔楼|望楼|箭楼|塔/]
]

export function localBlueprint(text) {
  if (typeof text !== 'string') return null
  const input = text.trim()
  if (!input || input.length > 500) return null
  if (DIRTY.test(input) || NEG.test(input) || !INTENT.test(input)) return null

  let type = null, bestIndex = Infinity
  for (const [key, re] of TYPE_PATTERNS) {
    const m = re.exec(input)
    if (m && m.index < bestIndex) { bestIndex = m.index; type = key }
  }
  if (!type) return null

  let work = input
  const out = { building: type }

  // 名称：引号或“名为/叫做”等明确标记。
  const quoted = /[“「『"]([^”」』"\n]{1,32})[”」』"]/.exec(input)
  const named = /(?:名为|名叫|叫做|称为|名曰|命名[为叫]?)\s*([^\s，。；,.;！!？?的]{1,32})/.exec(input)
  const rawName = named ? named[1] : quoted ? quoted[1] : null
  if (rawName !== null) {
    const name = validName(rawName)
    if (!name) return null
    out.name = name
  }

  const take = (re) => {
    const m = re.exec(work)
    if (!m) return null
    work = work.replace(m[0], ' ')
    return m
  }

  // 层数
  let m = take(new RegExp(`(?:层数|楼层)\\s*[为是：:]?\\s*(?:${CN})\\s*层?`))
    || take(new RegExp(`(?:${CN})\\s*层`))
  if (m) {
    const num = new RegExp(`(?:${CN})`).exec(m[0])
    const v = num ? cnInt(num[0]) : null
    if (v !== null) out.levels = v
  } else if (/单层/.test(work)) {
    out.levels = 1; work = work.replace(/单层/g, ' ')
  } else if (/双层|重檐|重层/.test(work)) {
    out.levels = 2; work = work.replace(/双层|重檐|重层/g, ' ')
  }

  // 开间
  m = take(new RegExp(`(?:面阔|开间|柱网|宽度|宽)\\s*[为是：:]?\\s*(?:${CN})\\s*(?:开间|间|跨|格)?`))
    || take(new RegExp(`(?:${CN})\\s*(?:开间|间面阔|跨)`))
  if (m) {
    const num = new RegExp(`(?:${CN})`).exec(m[0])
    const v = num ? cnInt(num[0]) : null
    if (v !== null) out.bays = v
  }
  // 若简单写“三间”且无进深/开间信息，按开间理解。
  if (out.bays === undefined) {
    m = take(new RegExp(`(${CN})\\s*间`))
    if (m) {
      const v = cnInt(m[1])
      if (v !== null) out.bays = v
    }
  }

  // 进深
  m = take(new RegExp(`(?:进深|纵深)\\s*[为是：:]?\\s*(?:${CN})\\s*(?:间|跨|格)?`))
    || take(new RegExp(`(?:${CN})\\s*(?:进深)`))
    || take(new RegExp(`(?:${CN})\\s*进(?:深)?`))
  if (m) {
    const num = new RegExp(`(?:${CN})`).exec(m[0])
    const v = num ? cnInt(num[0]) : null
    if (v !== null) out.depth = v
  }

  // 台阶
  m = take(new RegExp(`(?:台阶|踏步|阶梯)\\s*[为是：:]?\\s*(?:${CN})\\s*(?:级|步|阶)?`))
    || take(new RegExp(`(?:${CN})\\s*(?:级台阶|级踏步|级阶梯|步台阶|级|阶)`))
  if (m) {
    const num = new RegExp(`(?:${CN})`).exec(m[0])
    const v = num ? cnInt(num[0]) : null
    if (v !== null) out.steps = v
  }

  // 屋顶
  if (/攒尖|尖顶|尖塔|塔尖|锥顶|spire/i.test(work)) out.roof = 'spire'
  else if (/歇山|庑殿|四坡|四面坡|hip/i.test(work)) out.roof = 'hip'
  else if (/人字|双坡|悬山|硬山|山墙|gable/i.test(work)) out.roof = 'gable'

  // 五元素
  m = take(new RegExp(`(?:元素|五行|属性|元素属性)\\s*[为是：:]?\\s*[“"「]?(水|火|土|风|木)[”"」]?`))
    || take(/(水|火|土|风|木)\s*(?:元素|属性|系)/)
    || take(/(?:属|为)\s*(水|火|土|风|木)(?=$|[，。；,.;！!？?\s的])/)
  if (m) {
    const ch = /(水|火|土|风|木)/.exec(m[0])[1]
    out.element = { 水: 'water', 火: 'fire', 土: 'earth', 风: 'wind', 木: 'wood' }[ch]
  }

  // 颜色/点缀
  const accentPatterns = [
    ['jade', /翠玉|翡翠|青玉|碧玉|松绿|青绿|碧绿|玉色|玉饰|玉石|绿色|绿|玉/],
    ['bronze', /青铜|古铜|铜色|铜绿|铜/],
    ['cinnabar', /朱砂|朱红|丹砂|丹红|赤红|鲜红|红色|朱色|朱|红/],
    ['slate', /青石|青灰|黛青|黛灰|玄灰|石板|板岩|石青|墨灰|灰色|墨色|玄色|黛色|灰|青|墨|玄|黛/]
  ]
  for (const [key, re] of accentPatterns) {
    const hit = re.exec(work)
    if (hit) {
      out.accent = key
      work = work.replace(hit[0], ' ')
      break
    }
  }

  // 地点
  m = /(?:地点|位置|坐落于?|位于|建在|设在|朝向|面向|靠)\s*[为是：:]?\s*[“"「]?(东|西|南)(?:方|边|侧|面|部|向)?[”"」]?/.exec(work)
    || /(东|西|南)(?:方|边|侧|面)(?!西)/.exec(work)
    || /(?:^|[，,\s])(东|西|南)(?=$|[，,\s。；])/.exec(work)
  if (m) out.site = { 东: 'east', 西: 'west', 南: 'south' }[m[1]]

  // 材料
  const stoneHit = /石质|石材|石料|石砌|石构|石造|石建|石头|石屋|石殿|石塔|花岗|岩石|石/.exec(work)
  const woodHit = /木质|木构|木制|木造|木建|木料|木材|木头|原木|松木|杉木|樟木|檀木|木/.exec(work)
  if (stoneHit && (!woodHit || stoneHit.index <= woodHit.index)) out.material = 'stone'
  else if (woodHit) out.material = 'wood'

  // 庭院
  if (/庭院|院落|院子|合院|带院|有院|设院|院/.test(work)) out.courtyard = true

  return normalizeBlueprint(out)
}
