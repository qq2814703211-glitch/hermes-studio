/**
 * Hermes Studio — 外观与布局工坊
 *
 * Native Hermes Desktop disk plugin (`~/.hermes/desktop-plugins/hermes-studio/plugin.js`).
 * Zero build step, hot-reloads on save, survives Hermes Desktop updates.
 *
 * Capabilities (100% SDK-native):
 *  - 6 curated dual-mode (Light + Dark) DesktopTheme presets registered into THEMES_AREA
 *  - 6 curated + user-built native pane-tree layouts registered into LAYOUTS_AREA ('layouts')
 *  - Custom background images & wallpapers: local file upload / drag-and-drop (stored in
 *    IndexedDB with full-res persistence & personal wallpaper library), https:// URLs, and
 *    6 built-in zero-network ambient wallpapers — with opacity, blur, readability veil,
 *    window vs chat-only scope, fit/position, and frosted card glass controls
 *  - Real-time visual-layout engine (reading width, corner radius, floating island panes,
 *    user bubble styles, composer styles, message spacing, typography, quiet chrome, custom CSS)
 *  - Native host.settings bindings (chatTextScale, sessionListDensity, tabStripDefault, etc.)
 *  - Native SIDEBAR_NAV_PREFS_AREA cleanup (hide clutter nav rows)
 *  - Native OKLCH accent retinting + dual-mode custom palette studio
 *  - Custom preset save / delete / JSON import & export
 *  - Entry points: Sidebar Nav ('外观工坊'), Statusbar Quick Switcher, Settings ▸ Appearance,
 *    Settings ▸ Plugins, ⌘K Command Palette, Keybind (⌘⇧U)
 */

import {
  APPEARANCE_AREAS,
  atom,
  Badge,
  Button,
  cn,
  Codicon,
  ColorSwatches,
  contrastRatio,
  haptic,
  host,
  icons,
  Input,
  KEYBINDS_AREA,
  ListRow,
  mixOklab,
  normalizeHex,
  PALETTE_AREA,
  Popover,
  PopoverContent,
  PopoverTrigger,
  readableOn,
  requestTheme,
  ROUTES_AREA,
  SegmentedControl,
  setAccentOverride,
  SIDEBAR_NAV_AREA,
  SIDEBAR_NAV_PREFS_AREA,
  STATUSBAR_AREAS,
  Switch,
  Textarea,
  THEMES_AREA,
  Tip,
  ToggleRow,
  useTheme,
  useValue,
  writeClipboardText
} from '@hermes/plugin-sdk'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Fragment, jsx, jsxs } from 'react/jsx-runtime'

const ID = 'hermes-studio'
const ROUTE_PATH = '/hermes-studio'
const LAYOUTS_AREA = 'layouts'
const STORAGE_KEY = 'studio.v1'
const LIVE_CSS_ID = 'hermes-studio-live-css'
const UI_CSS_ID = 'hermes-studio-ui-css'
const IDB_NAME = 'hermes-studio-assets'
const IDB_STORE = 'wallpapers'
const MAX_LOCAL_WALLPAPERS = 8
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024

const EMOJI_FALLBACK = '"Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji", emoji'

const FONT_STACKS = {
  system: {
    label: '系统原生',
    desc: 'SF Pro / PingFang SC',
    sans: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Segoe UI", system-ui, sans-serif, ${EMOJI_FALLBACK}`,
    mono: `"JetBrains Mono", "SF Mono", Menlo, Monaco, ui-monospace, monospace, ${EMOJI_FALLBACK}`
  },
  humanist: {
    label: '温润人文',
    desc: '清晰柔和，适合长时间对话',
    sans: `"SF Pro Rounded", "Avenir Next", "PingFang SC", "Noto Sans SC", -apple-system, sans-serif, ${EMOJI_FALLBACK}`,
    mono: `"JetBrains Mono", "SF Mono", Menlo, ui-monospace, monospace, ${EMOJI_FALLBACK}`
  },
  editorial: {
    label: '书卷衬线',
    desc: '长文阅读与写作质感',
    sans: `"New York", "Iowan Old Style", Charter, "Songti SC", "Noto Serif SC", Georgia, serif, ${EMOJI_FALLBACK}`,
    mono: `"JetBrains Mono", "SF Mono", Menlo, ui-monospace, monospace, ${EMOJI_FALLBACK}`
  },
  mono: {
    label: '等宽极客',
    desc: '高密度终端工程感',
    sans: `"JetBrains Mono", "SF Mono", Menlo, "PingFang SC", ui-monospace, monospace, ${EMOJI_FALLBACK}`,
    mono: `"JetBrains Mono", "SF Mono", Menlo, ui-monospace, monospace, ${EMOJI_FALLBACK}`
  }
}

const RADIUS_PROFILES = {
  sharp: { label: '锐利', scalar: '0.2', base: '0.45rem' },
  crisp: { label: '精密', scalar: '0.55', base: '0.6rem' },
  soft: { label: '柔和', scalar: '0.95', base: '0.78rem' },
  round: { label: '圆润', scalar: '1.3', base: '0.95rem' }
}

const SPACING_PROFILES = {
  compact: { label: '紧凑', turnGap: '0.3rem', blockGap: '0.55rem', paraGap: '0.5rem' },
  comfortable: { label: '舒适', turnGap: '0.6rem', blockGap: '0.85rem', paraGap: '0.78rem' },
  spacious: { label: '舒展', turnGap: '0.95rem', blockGap: '1.1rem', paraGap: '0.95rem' }
}

const CHAT_WIDTH_OPTIONS = [
  { id: '42rem', label: '专注 42rem' },
  { id: '48rem', label: '舒适 48rem' },
  { id: '54rem', label: '宽裕 54rem' },
  { id: '66rem', label: '工程 66rem' },
  { id: '100%', label: '铺满 100%' }
]

const ACCENT_SWATCHES = [
  '#0071E3', '#4F46E5', '#7C3AED', '#C96442',
  '#2F7D6D', '#0EA5E9', '#E11D48', '#D97706',
  '#10B981', '#EC4899', '#64748B', '#18181B'
]

const SIDEBAR_HIDEABLE_ROWS = [
  { id: 'new-session', label: '新建会话行', desc: '侧边栏顶部的「新建会话」快捷入口（仍可用 ⌘N）' },
  { id: 'messaging', label: '消息平台', desc: 'Telegram / Discord / 飞书等消息渠道页面入口' },
  { id: 'artifacts', label: '产出品', desc: 'Artifacts 文件产出列表入口' },
  { id: 'cron', label: '定时任务', desc: 'Scheduled Jobs / Cron 定时任务入口' }
]

const CSS_SNIPPETS = [
  {
    label: '隐藏右侧时间线刻度',
    code: '[data-slot="thread-timeline-ticks"] { display: none !important; }'
  },
  {
    label: '代码卡片更柔和圆角与阴影',
    code: '[data-slot="code-card"] { border-radius: 0.85rem !important; box-shadow: 0 2px 10px color-mix(in srgb, #000 6%, transparent); }'
  },
  {
    label: '更精致的状态栏半透明感',
    code: '[data-slot="statusbar"] { opacity: 0.78; transition: opacity 150ms ease; }\n[data-slot="statusbar"]:hover { opacity: 1; }'
  },
  {
    label: '宽屏更大居中留白',
    code: '[data-slot="aui_thread-content"] { padding-inline: 2.25rem !important; }'
  }
]

// ---------------------------------------------------------------------------
// Built-in Zero-Network Ambient Wallpapers (CSS gradients / inline SVG)
// ---------------------------------------------------------------------------

function svgUri(svg) {
  return `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}")`
}

const BUILTIN_WALLPAPERS = [
  {
    id: 'aurora-mist',
    name: '极光云雾',
    desc: '柔光极光渐变，适配深浅双色',
    css: 'radial-gradient(ellipse 85% 70% at 12% 18%, rgba(56, 189, 248, 0.42), transparent 60%), radial-gradient(ellipse 75% 65% at 86% 24%, rgba(129, 140, 248, 0.38), transparent 58%), radial-gradient(ellipse 70% 60% at 52% 88%, rgba(45, 212, 191, 0.32), transparent 62%), linear-gradient(135deg, #0f172a 0%, #172554 48%, #134e4a 100%)',
    previewBg: 'radial-gradient(ellipse at 20% 25%, #38bdf8, transparent 60%), radial-gradient(ellipse at 85% 30%, #818cf8, transparent 58%), linear-gradient(135deg, #0f172a, #134e4a)'
  },
  {
    id: 'warm-dusk',
    name: '暖霞晨光',
    desc: '温润陶土与落日琥珀柔光',
    css: 'radial-gradient(ellipse 80% 65% at 18% 20%, rgba(251, 146, 60, 0.42), transparent 60%), radial-gradient(ellipse 75% 70% at 82% 75%, rgba(244, 114, 182, 0.32), transparent 58%), radial-gradient(ellipse 65% 60% at 62% 22%, rgba(253, 224, 71, 0.24), transparent 55%), linear-gradient(145deg, #2b1a16 0%, #3d241c 50%, #1f1720 100%)',
    previewBg: 'radial-gradient(ellipse at 22% 25%, #fb923c, transparent 62%), radial-gradient(ellipse at 82% 75%, #f472b6, transparent 58%), linear-gradient(145deg, #2b1a16, #3d241c)'
  },
  {
    id: 'deep-cosmos',
    name: '深空星云',
    desc: '静谧深空微星与靛蓝星尘',
    css: `${svgUri('<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420" viewBox="0 0 420 420"><g fill="#ffffff" fill-opacity="0.45"><circle cx="34" cy="52" r="1.1"/><circle cx="128" cy="28" r="0.8"/><circle cx="242" cy="74" r="1.3"/><circle cx="362" cy="40" r="0.9"/><circle cx="84" cy="146" r="0.9"/><circle cx="196" cy="168" r="1.2"/><circle cx="312" cy="138" r="0.8"/><circle cx="394" cy="196" r="1.1"/><circle cx="56" cy="264" r="1.3"/><circle cx="152" cy="292" r="0.8"/><circle cx="276" cy="248" r="1.0"/><circle cx="352" cy="316" r="1.2"/><circle cx="96" cy="378" r="0.9"/><circle cx="222" cy="364" r="1.1"/><circle cx="388" cy="384" r="0.8"/></g></svg>')}, radial-gradient(ellipse 78% 60% at 24% 28%, rgba(99, 102, 241, 0.38), transparent 62%), radial-gradient(ellipse 68% 62% at 78% 74%, rgba(168, 85, 247, 0.30), transparent 60%), linear-gradient(160deg, #070914 0%, #0f1328 52%, #130f26 100%)`,
    previewBg: 'radial-gradient(ellipse at 25% 30%, #6366f1, transparent 62%), radial-gradient(ellipse at 78% 72%, #a855f7, transparent 60%), linear-gradient(160deg, #070914, #130f26)',
    tileFirst: true
  },
  {
    id: 'kyoto-sage',
    name: '京都青岚',
    desc: '低眩光远山层峦剪影，护眼耐看',
    css: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#19282b"/><stop offset="55%" stop-color="#233b3d"/><stop offset="100%" stop-color="#121c1f"/></linearGradient><radialGradient id="mist" cx="72%" cy="28%" r="48%"><stop offset="0%" stop-color="#88c0b4" stop-opacity="0.34"/><stop offset="100%" stop-color="#88c0b4" stop-opacity="0"/></radialGradient></defs><rect width="1440" height="900" fill="url(#sky)"/><rect width="1440" height="900" fill="url(#mist)"/><path d="M0 610 Q220 490 460 560 T940 520 T1440 570 L1440 900 L0 900 Z" fill="#1c3032" fill-opacity="0.72"/><path d="M0 690 Q280 575 610 645 T1160 605 T1440 655 L1440 900 L0 900 Z" fill="#142426" fill-opacity="0.86"/><path d="M0 770 Q360 690 740 745 T1440 725 L1440 900 L0 900 Z" fill="#0d1719"/></svg>'),
    previewBg: 'linear-gradient(180deg, #1e3437 0%, #2a494a 52%, #111f21 100%)'
  },
  {
    id: 'liquid-prism',
    name: '流光棱镜',
    desc: 'Arc 风格高饱和海洋棱镜光感',
    css: 'radial-gradient(circle at 14% 82%, rgba(59, 130, 246, 0.52), transparent 46%), radial-gradient(circle at 84% 18%, rgba(236, 72, 153, 0.42), transparent 48%), radial-gradient(circle at 52% 48%, rgba(6, 182, 212, 0.36), transparent 52%), linear-gradient(125deg, #0b1120 0%, #1e1b4b 50%, #0c4a6e 100%)',
    previewBg: 'radial-gradient(circle at 18% 80%, #3b82f6, transparent 52%), radial-gradient(circle at 84% 20%, #ec4899, transparent 52%), linear-gradient(125deg, #0b1120, #0c4a6e)'
  },
  {
    id: 'grid-blueprint',
    name: '精密网格',
    desc: '极简建筑蓝图点阵纹理',
    css: svgUri('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="1.5" cy="1.5" r="1" fill="#818cf8" fill-opacity="0.28"/><path d="M32 0H0V32" fill="none" stroke="#94a3b8" stroke-opacity="0.08" stroke-width="1"/></svg>'),
    previewBg: 'radial-gradient(circle, rgba(129,140,248,0.45) 1px, transparent 1px) 0 0 / 10px 10px, linear-gradient(135deg, #11131b, #1b2030)',
    forceTile: true
  }
]

const DEFAULT_WALLPAPER = {
  mode: 'none', // 'none' | 'builtin' | 'url' | 'local'
  builtinId: 'aurora-mist',
  url: '',
  localId: null,
  localName: '',
  scope: 'window', // 'window' | 'chat'
  opacity: 85,
  blur: 0,
  veil: 68,
  fit: 'cover', // 'cover' | 'contain' | 'tile'
  position: 'center', // 'center' | 'top' | 'bottom'
  cardFrost: true
}

// ---------------------------------------------------------------------------
// IndexedDB Local Wallpaper Vault (stores full-res Blobs off localStorage)
// ---------------------------------------------------------------------------

function createWallpaperVault() {
  const mem = new Map()
  const objectUrls = new Map()
  let dbPromise = null

  function openDb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null)
    if (!dbPromise) {
      dbPromise = new Promise(resolve => {
        try {
          const req = indexedDB.open(IDB_NAME, 1)
          req.onupgradeneeded = () => {
            const db = req.result
            if (!db.objectStoreNames.contains(IDB_STORE)) {
              db.createObjectStore(IDB_STORE, { keyPath: 'id' })
            }
          }
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => resolve(null)
        } catch {
          resolve(null)
        }
      })
    }
    return dbPromise
  }

  async function put(record) {
    mem.set(record.id, record)
    const db = await openDb()
    if (!db) return
    await new Promise(resolve => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite')
        tx.objectStore(IDB_STORE).put(record)
        tx.oncomplete = () => resolve()
        tx.onerror = () => resolve()
      } catch {
        resolve()
      }
    })
  }

  async function get(id) {
    if (!id) return null
    if (mem.has(id)) return mem.get(id)
    const db = await openDb()
    if (!db) return null
    return new Promise(resolve => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly')
        const req = tx.objectStore(IDB_STORE).get(id)
        req.onsuccess = () => {
          const rec = req.result || null
          if (rec) mem.set(id, rec)
          resolve(rec)
        }
        req.onerror = () => resolve(null)
      } catch {
        resolve(null)
      }
    })
  }

  async function remove(id) {
    mem.delete(id)
    const cachedUrl = objectUrls.get(id)
    if (cachedUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try { URL.revokeObjectURL(cachedUrl) } catch {}
    }
    objectUrls.delete(id)
    const db = await openDb()
    if (!db) return
    await new Promise(resolve => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite')
        tx.objectStore(IDB_STORE).delete(id)
        tx.oncomplete = () => resolve()
        tx.onerror = () => resolve()
      } catch {
        resolve()
      }
    })
  }

  async function resolveUrl(id) {
    if (!id) return null
    if (objectUrls.has(id)) return objectUrls.get(id)
    const rec = await get(id)
    if (!rec) return null
    if (rec.blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const url = URL.createObjectURL(rec.blob)
      objectUrls.set(id, url)
      return url
    }
    return rec.thumbUrl || null
  }

  function dispose() {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      objectUrls.forEach(url => { try { URL.revokeObjectURL(url) } catch {} })
    }
    objectUrls.clear()
    mem.clear()
  }

  return { put, get, remove, resolveUrl, dispose }
}

function makeThumbnail(file) {
  return new Promise(resolve => {
    try {
      const reader = new FileReader()
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : ''
        if (!dataUrl || typeof Image === 'undefined') {
          resolve(dataUrl)
          return
        }
        const img = new Image()
        img.onload = () => {
          try {
            const maxW = 320
            const scale = img.width > maxW ? maxW / img.width : 1
            const canvas = document.createElement('canvas')
            canvas.width = Math.max(1, Math.round(img.width * scale))
            canvas.height = Math.max(1, Math.round(img.height * scale))
            const g = canvas.getContext('2d')
            if (!g) { resolve(dataUrl); return }
            g.drawImage(img, 0, 0, canvas.width, canvas.height)
            resolve(canvas.toDataURL('image/jpeg', 0.78))
          } catch {
            resolve(dataUrl)
          }
        }
        img.onerror = () => resolve('')
        img.src = dataUrl
      }
      reader.onerror = () => resolve('')
      reader.readAsDataURL(file)
    } catch {
      resolve('')
    }
  })
}

function sanitizeImageUrl(raw) {
  const s = String(raw || '').trim()
  if (!s) return null
  const lower = s.toLowerCase()
  if (!(lower.startsWith('https://') || lower.startsWith('http://') || lower.startsWith('data:image/') || lower.startsWith('blob:'))) {
    return null
  }
  // Escape characters that could break CSS url("...")
  return s.replace(/["\\\r\n]/g, '')
}

// ---------------------------------------------------------------------------
// OKLCH Palette Synthesizer — derives full 25-token DesktopThemeColors cleanly
// ---------------------------------------------------------------------------

function safeMix(a, b, ratio) {
  try { return mixOklab(a, b, ratio) } catch { return a }
}

function safeInk(bg) {
  try { return readableOn(bg) } catch { return '#161616' }
}

function buildPalette({
  bg, fg, sidebar, card, popover, accent, border, mutedFg, userBubble, destructive, dark
}) {
  const safeBg = normalizeHex(bg) ?? (dark ? '#141518' : '#FBFBFD')
  const safeFg = normalizeHex(fg) ?? (dark ? '#ECEEF2' : '#181A1F')
  const safeAccent = normalizeHex(accent) ?? (dark ? '#5E9EFF' : '#0071E3')
  const safeSidebar = normalizeHex(sidebar) ?? safeMix(safeBg, safeFg, dark ? 0.025 : 0.035)
  const safeCard = normalizeHex(card) ?? (dark ? safeMix(safeBg, '#FFFFFF', 0.045) : '#FFFFFF')
  const safePopover = normalizeHex(popover) ?? (dark ? safeMix(safeBg, '#FFFFFF', 0.08) : '#FFFFFF')
  const safeBorder = normalizeHex(border) ?? safeMix(safeBg, safeFg, dark ? 0.14 : 0.12)
  const safeMutedFg = normalizeHex(mutedFg) ?? safeMix(safeFg, safeBg, dark ? 0.42 : 0.44)
  const safeBubble = normalizeHex(userBubble) ?? safeMix(safeCard, safeAccent, dark ? 0.16 : 0.09)
  const safeDestructive = normalizeHex(destructive) ?? (dark ? '#F06A7E' : '#D9304E')

  return {
    background: safeBg,
    foreground: safeFg,
    card: safeCard,
    cardForeground: safeFg,
    muted: safeMix(safeBg, safeFg, dark ? 0.065 : 0.045),
    mutedForeground: safeMutedFg,
    popover: safePopover,
    popoverForeground: safeFg,
    primary: safeAccent,
    primaryForeground: safeInk(safeAccent),
    secondary: safeMix(safeAccent, safeBg, dark ? 0.78 : 0.88),
    secondaryForeground: safeFg,
    accent: safeMix(safeAccent, safeBg, dark ? 0.82 : 0.9),
    accentForeground: safeFg,
    border: safeBorder,
    input: safeMix(safeBg, safeFg, dark ? 0.13 : 0.11),
    ring: safeAccent,
    midground: safeAccent,
    midgroundForeground: safeInk(safeAccent),
    composerRing: safeAccent,
    destructive: safeDestructive,
    destructiveForeground: safeInk(safeDestructive),
    sidebarBackground: safeSidebar,
    sidebarBorder: safeBorder,
    userBubble: safeBubble,
    userBubbleBorder: safeMix(safeBorder, safeAccent, dark ? 0.25 : 0.2)
  }
}

function buildTerminalPalette(dark, overrides = {}) {
  const base = dark
    ? {
        foreground: '#E5E9F0', black: '#2E3440', red: '#F7768E', green: '#9ECE6A',
        yellow: '#E0AF68', blue: '#7AA2F7', magenta: '#BB9AF7', cyan: '#7DCFFF',
        white: '#C0CAF5', brightBlack: '#565F89', brightRed: '#FF899D', brightGreen: '#B9F27C',
        brightYellow: '#FFCE73', brightBlue: '#8DB0FF', brightMagenta: '#C7A9FF',
        brightCyan: '#A4DAFF', brightWhite: '#F1F5FF'
      }
    : {
        foreground: '#1F2328', black: '#24292F', red: '#CF222E', green: '#116329',
        yellow: '#9A6700', blue: '#0969DA', magenta: '#8250DF', cyan: '#1B7C83',
        white: '#6E7781', brightBlack: '#57606A', brightRed: '#A40E26', brightGreen: '#1A7F37',
        brightYellow: '#B07900', brightBlue: '#218BFF', brightMagenta: '#A475F9',
        brightCyan: '#3192AA', brightWhite: '#8C959F'
      }
  return { ...base, ...overrides }
}

// ---------------------------------------------------------------------------
// 6 Curated Appearance + Visual-Layout Presets
// ---------------------------------------------------------------------------

const DEFAULT_STYLE = {
  chatWidth: '48rem',
  radius: 'soft',
  surface: 'classic',
  bubble: 'card-soft',
  composer: 'floating-pill',
  spacing: 'comfortable',
  font: 'system',
  lineHeight: '1.58',
  quietChrome: true,
  smoothSwitch: true,
  accentHex: null,
  wallpaper: { ...DEFAULT_WALLPAPER },
  customCSS: ''
}

const BUILTIN_PRESETS = [
  {
    id: 'apple-clean',
    name: 'Apple 原生极简',
    enName: 'Apple Clean',
    badge: '推荐',
    tagline: '柔和圆角、居中阅读列、右对齐胶囊气泡与悬浮输入框，像原生 macOS 工具一样清爽。',
    themeName: 'studio-apple-clean',
    recommendedLayout: `${ID}:zen`,
    theme: {
      name: 'studio-apple-clean',
      label: 'Studio · Apple Clean',
      description: '原生 macOS 极简风（浅色象牙白 / 深色石墨灰）',
      colors: buildPalette({
        bg: '#FBFBFD', fg: '#1D1D1F', sidebar: '#F3F4F6', card: '#FFFFFF', popover: '#FFFFFF',
        accent: '#0071E3', border: '#E5E7EB', mutedFg: '#6E6E73', userBubble: '#EBF4FF', dark: false
      }),
      darkColors: buildPalette({
        bg: '#151619', fg: '#F2F3F5', sidebar: '#101114', card: '#1D1E22', popover: '#24262B',
        accent: '#5E9EFF', border: '#2C2E35', mutedFg: '#9498A3', userBubble: '#1D293B', dark: true
      }),
      typography: { fontSans: FONT_STACKS.system.sans, fontMono: FONT_STACKS.system.mono },
      terminal: buildTerminalPalette(false),
      darkTerminal: buildTerminalPalette(true)
    },
    style: {
      chatWidth: '48rem', radius: 'soft', surface: 'classic', bubble: 'pill-right',
      composer: 'floating-pill', spacing: 'comfortable', font: 'system', lineHeight: '1.58',
      quietChrome: true, smoothSwitch: true, accentHex: null
    },
    native: { sessionListDensity: 'comfortable', chatTextScale: 110, tabStripDefault: 'auto', backdrop: false, reasoningCollapsed: true },
    sidebarHide: []
  },
  {
    id: 'claude-editorial',
    name: 'Claude 温润书卷',
    enName: 'Editorial Warm',
    badge: '长文阅读',
    tagline: '暖米纸张底色配陶土琥珀强调色，宽松行距与柔和卡片，适合深度思考与长对话。',
    themeName: 'studio-claude-editorial',
    recommendedLayout: `${ID}:writer-split`,
    theme: {
      name: 'studio-claude-editorial',
      label: 'Studio · Editorial Warm',
      description: '温润书卷风（暖米色纸面 / 深焙咖啡炭黑）',
      colors: buildPalette({
        bg: '#FAF8F4', fg: '#292520', sidebar: '#F3EFE8', card: '#FFFFFF', popover: '#FFFDF9',
        accent: '#C4623F', border: '#E7E0D6', mutedFg: '#787066', userBubble: '#F2ECE3', dark: false
      }),
      darkColors: buildPalette({
        bg: '#1B1917', fg: '#EDE8E1', sidebar: '#151311', card: '#23201D', popover: '#2A2622',
        accent: '#E07E58', border: '#342F2A', mutedFg: '#A39A90', userBubble: '#2B2520', dark: true
      }),
      typography: { fontSans: FONT_STACKS.humanist.sans, fontMono: FONT_STACKS.humanist.mono },
      terminal: buildTerminalPalette(false, { blue: '#B85A38', cyan: '#2F7D6D' }),
      darkTerminal: buildTerminalPalette(true, { blue: '#E07E58', yellow: '#E5B567' })
    },
    style: {
      chatWidth: '46rem', radius: 'soft', surface: 'borderless', bubble: 'card-soft',
      composer: 'clean-card', spacing: 'spacious', font: 'humanist', lineHeight: '1.72',
      quietChrome: true, smoothSwitch: true, accentHex: null
    },
    native: { sessionListDensity: 'comfortable', chatTextScale: 110, tabStripDefault: 'auto', backdrop: false, reasoningCollapsed: true },
    sidebarHide: []
  },
  {
    id: 'linear-precision',
    name: 'Linear 精密工作台',
    enName: 'Linear Precision',
    badge: '效率',
    tagline: '克制的靛紫高亮、1px 精密发丝线框、紧凑高信息密度与左竖线用户提示卡。',
    themeName: 'studio-linear-precision',
    recommendedLayout: `${ID}:ide-bottom`,
    theme: {
      name: 'studio-linear-precision',
      label: 'Studio · Linear Precision',
      description: 'Linear / Raycast 精密高效率风',
      colors: buildPalette({
        bg: '#FAFAFB', fg: '#111318', sidebar: '#F3F4F6', card: '#FFFFFF', popover: '#FFFFFF',
        accent: '#4F46E5', border: '#E4E6EC', mutedFg: '#646A78', userBubble: '#F2F3FA', dark: false
      }),
      darkColors: buildPalette({
        bg: '#0D0E12', fg: '#ECEEF4', sidebar: '#090A0D', card: '#14161C', popover: '#1A1C24',
        accent: '#818CF8', border: '#232631', mutedFg: '#858B9D', userBubble: '#171A26', dark: true
      }),
      typography: { fontSans: FONT_STACKS.system.sans, fontMono: FONT_STACKS.system.mono },
      terminal: buildTerminalPalette(false, { blue: '#4F46E5', magenta: '#7C3AED' }),
      darkTerminal: buildTerminalPalette(true, { blue: '#818CF8', magenta: '#A78BFA' })
    },
    style: {
      chatWidth: '54rem', radius: 'crisp', surface: 'classic', bubble: 'editorial',
      composer: 'clean-card', spacing: 'compact', font: 'system', lineHeight: '1.52',
      quietChrome: true, smoothSwitch: true, accentHex: null
    },
    native: { sessionListDensity: 'compact', chatTextScale: 100, tabStripDefault: 'auto', backdrop: false, reasoningCollapsed: true },
    sidebarHide: []
  },
  {
    id: 'arc-islands',
    name: 'Arc 悬浮岛屿',
    enName: 'Arc Islands',
    badge: '高颜值',
    tagline: '柔和着色画布承载独立圆角悬浮面板，面板间留出呼吸感间距，搭配背景图极具沉浸感。',
    themeName: 'studio-arc-islands',
    recommendedLayout: `${ID}:writer-split`,
    theme: {
      name: 'studio-arc-islands',
      label: 'Studio · Arc Islands',
      description: 'Arc / Zen Browser 悬浮圆角面板风',
      colors: buildPalette({
        bg: '#FFFFFF', fg: '#151B26', sidebar: '#EBF0F7', card: '#FFFFFF', popover: '#FFFFFF',
        accent: '#2563EB', border: '#DCE3EE', mutedFg: '#64748B', userBubble: '#EFF6FF', dark: false
      }),
      darkColors: buildPalette({
        bg: '#131924', fg: '#EDF2F9', sidebar: '#0B0F17', card: '#192130', popover: '#1F293B',
        accent: '#38BDF8', border: '#253145', mutedFg: '#8DA0BA', userBubble: '#16283B', dark: true
      }),
      typography: { fontSans: FONT_STACKS.system.sans, fontMono: FONT_STACKS.system.mono },
      terminal: buildTerminalPalette(false, { blue: '#2563EB', cyan: '#0284C7' }),
      darkTerminal: buildTerminalPalette(true, { blue: '#38BDF8', cyan: '#22D3EE' })
    },
    style: {
      chatWidth: '50rem', radius: 'round', surface: 'islands', bubble: 'pill-right',
      composer: 'floating-pill', spacing: 'comfortable', font: 'system', lineHeight: '1.58',
      quietChrome: true, smoothSwitch: true, accentHex: null
    },
    native: { sessionListDensity: 'comfortable', chatTextScale: 110, tabStripDefault: 'auto', backdrop: false, reasoningCollapsed: true },
    sidebarHide: []
  },
  {
    id: 'nord-zen',
    name: '森境护眼禅意',
    enName: 'Forest Zen',
    badge: '护眼',
    tagline: '低眩光青岚雾色与窄栏专注阅读，去除冗余视觉干扰，适合长时间沉浸工作。',
    themeName: 'studio-nord-zen',
    recommendedLayout: `${ID}:zen`,
    theme: {
      name: 'studio-nord-zen',
      label: 'Studio · Forest Zen',
      description: '低疲劳护眼青岚禅意风',
      colors: buildPalette({
        bg: '#F4F6F3', fg: '#212B26', sidebar: '#EBF0EA', card: '#FAFBF9', popover: '#FFFFFF',
        accent: '#2D7A68', border: '#D9E2DA', mutedFg: '#63736A', userBubble: '#E6F1EC', dark: false
      }),
      darkColors: buildPalette({
        bg: '#161C20', fg: '#E3EAE7', sidebar: '#111619', card: '#1D252A', popover: '#242E34',
        accent: '#6CC4B2', border: '#2B363C', mutedFg: '#8BA09B', userBubble: '#1D2D2C', dark: true
      }),
      typography: { fontSans: FONT_STACKS.humanist.sans, fontMono: FONT_STACKS.humanist.mono },
      terminal: buildTerminalPalette(false, { green: '#2D7A68', cyan: '#357E8A' }),
      darkTerminal: buildTerminalPalette(true, { green: '#6CC4B2', cyan: '#88C0D0' })
    },
    style: {
      chatWidth: '42rem', radius: 'soft', surface: 'borderless', bubble: 'minimal',
      composer: 'clean-card', spacing: 'spacious', font: 'humanist', lineHeight: '1.68',
      quietChrome: true, smoothSwitch: true, accentHex: null
    },
    native: { sessionListDensity: 'compact', chatTextScale: 110, tabStripDefault: 'auto', backdrop: false, reasoningCollapsed: true },
    sidebarHide: ['cron']
  },
  {
    id: 'tokyo-workbench',
    name: '东京夜霓工程台',
    enName: 'Tokyo Workbench',
    badge: '开发',
    tagline: '经典 Tokyo Night 配色 + 宽屏代码阅读列 + 紧凑高吞吐布局，专为多文件编码优化。',
    themeName: 'studio-tokyo-workbench',
    recommendedLayout: `${ID}:cockpit`,
    theme: {
      name: 'studio-tokyo-workbench',
      label: 'Studio · Tokyo Workbench',
      description: 'Tokyo Night 开发者宽屏工程台',
      colors: buildPalette({
        bg: '#F2F4FA', fg: '#1E2438', sidebar: '#E8ECF6', card: '#FAFBFF', popover: '#FFFFFF',
        accent: '#3D59A1', border: '#D5DCEB', mutedFg: '#5E6887', userBubble: '#E4EBFA', dark: false
      }),
      darkColors: buildPalette({
        bg: '#131624', fg: '#D5DDF7', sidebar: '#0E111C', card: '#1A1E30', popover: '#21263D',
        accent: '#7AA2F7', border: '#29304A', mutedFg: '#7A85AE', userBubble: '#1D2540', dark: true
      }),
      typography: { fontSans: FONT_STACKS.system.sans, fontMono: FONT_STACKS.mono.mono },
      terminal: buildTerminalPalette(false, { blue: '#3D59A1', magenta: '#7847BD', cyan: '#007197' }),
      darkTerminal: buildTerminalPalette(true, {
        foreground: '#C0CAF5', red: '#F7768E', green: '#9ECE6A',
        yellow: '#E0AF68', blue: '#7AA2F7', magenta: '#BB9AF7', cyan: '#7DCFFF'
      })
    },
    style: {
      chatWidth: '66rem', radius: 'crisp', surface: 'classic', bubble: 'editorial',
      composer: 'minimal-bar', spacing: 'compact', font: 'system', lineHeight: '1.48',
      quietChrome: false, smoothSwitch: true, accentHex: null
    },
    native: { sessionListDensity: 'compact', chatTextScale: 100, tabStripDefault: 'auto', backdrop: false, reasoningCollapsed: false },
    sidebarHide: []
  }
]

// ---------------------------------------------------------------------------
// 6 Curated Native Pane-Tree Layout Presets (registered into LAYOUTS_AREA)
// ---------------------------------------------------------------------------

const grp = (id, panes, extra = {}) => ({
  type: 'group',
  id,
  panes,
  active: extra.active ?? panes[0],
  ...(extra.minimized ? { minimized: true } : {}),
  ...(extra.tabStrip ? { tabStrip: extra.tabStrip } : {})
})

const spl = (id, orientation, children, weights) => ({
  type: 'split',
  id,
  orientation,
  children,
  weights
})

const BUILTIN_LAYOUTS = [
  {
    id: 'zen',
    title: 'Studio · Zen 专注对话',
    desc: '超宽主对话区，文件与审查折叠在标签后，终端隐藏于底栏',
    order: 50,
    tree: spl('st-zen-root', 'row', [
      grp('st-zen-sessions', ['sessions']),
      spl('st-zen-main', 'column', [
        grp('st-zen-chat', ['workspace', 'files', 'review']),
        grp('st-zen-term', ['terminal'], { minimized: true })
      ], [4, 1])
    ], [0.85, 4.4])
  },
  {
    id: 'right-sidebar',
    title: 'Studio · 右侧会话栏',
    desc: '对话居左为主视觉，会话列表移至右侧，减少左侧压迫感',
    order: 51,
    tree: spl('st-rs-root', 'row', [
      spl('st-rs-main', 'column', [
        grp('st-rs-chat', ['workspace', 'files', 'review']),
        grp('st-rs-term', ['terminal'], { minimized: true })
      ], [3.5, 1]),
      grp('st-rs-sessions', ['sessions'])
    ], [4.2, 1])
  },
  {
    id: 'writer-split',
    title: 'Studio · 双栏协作',
    desc: '会话栏 + 居中对话 + 右侧文件/审查双标签栏，清晰均衡',
    order: 52,
    tree: spl('st-ws-root', 'row', [
      grp('st-ws-sessions', ['sessions']),
      spl('st-ws-center', 'column', [
        grp('st-ws-chat', ['workspace']),
        grp('st-ws-term', ['terminal'], { minimized: true })
      ], [3.5, 1]),
      grp('st-ws-right', ['files', 'review'])
    ], [0.9, 3.5, 1.3])
  },
  {
    id: 'ide-bottom',
    title: 'Studio · IDE 底栏终端',
    desc: '经典 VS Code / Cursor 排布：左会话、中上对话、中下终端、右文件',
    order: 53,
    tree: spl('st-ide-root', 'row', [
      grp('st-ide-sessions', ['sessions']),
      spl('st-ide-mid', 'column', [
        grp('st-ide-chat', ['workspace']),
        grp('st-ide-term', ['terminal'])
      ], [2.8, 1.1]),
      grp('st-ide-right', ['files', 'review'])
    ], [0.9, 3.2, 1.2])
  },
  {
    id: 'cockpit',
    title: 'Studio · 三栏工程座舱',
    desc: '右侧上下分层：上文件浏览、下终端与代码审查，适合高频工程开发',
    order: 54,
    tree: spl('st-cp-root', 'row', [
      grp('st-cp-sessions', ['sessions']),
      grp('st-cp-chat', ['workspace']),
      spl('st-cp-right', 'column', [
        grp('st-cp-files', ['files']),
        grp('st-cp-bottom', ['terminal', 'review'])
      ], [1.4, 1.1])
    ], [0.85, 3.0, 1.45])
  },
  {
    id: 'widescreen',
    title: 'Studio · 宽屏四区',
    desc: '为大屏显示器设计：左会话 + 中对话 + 独立审查 + 独立文件与底栏终端',
    order: 55,
    tree: spl('st-wide-root', 'column', [
      spl('st-wide-top', 'row', [
        grp('st-wide-sessions', ['sessions']),
        grp('st-wide-chat', ['workspace']),
        grp('st-wide-review', ['review']),
        grp('st-wide-files', ['files'])
      ], [0.8, 3.3, 1.15, 1.1]),
      grp('st-wide-term', ['terminal'])
    ], [3.2, 1])
  }
]

function buildCustomLayoutTree({ id, sidebarSide, template, sidebarW, chatW, toolW }) {
  const sw = Math.max(0.5, Math.min(2.0, Number(sidebarW) || 0.9))
  const cw = Math.max(1.8, Math.min(6.0, Number(chatW) || 3.4))
  const tw = Math.max(0.6, Math.min(2.5, Number(toolW) || 1.25))
  const sessions = grp(`${id}-sessions`, ['sessions'])

  if (template === 'zen') {
    const main = spl(`${id}-main`, 'column', [
      grp(`${id}-chat`, ['workspace', 'files', 'review']),
      grp(`${id}-term`, ['terminal'], { minimized: true })
    ], [3.6, 1])
    return sidebarSide === 'right'
      ? spl(`${id}-root`, 'row', [main, sessions], [cw, sw])
      : spl(`${id}-root`, 'row', [sessions, main], [sw, cw])
  }
  if (template === 'ide-bottom') {
    const mid = spl(`${id}-mid`, 'column', [
      grp(`${id}-chat`, ['workspace']),
      grp(`${id}-term`, ['terminal'])
    ], [2.7, 1.1])
    const tools = grp(`${id}-tools`, ['files', 'review'])
    return sidebarSide === 'right'
      ? spl(`${id}-root`, 'row', [tools, mid, sessions], [tw, cw, sw])
      : spl(`${id}-root`, 'row', [sessions, mid, tools], [sw, cw, tw])
  }
  if (template === 'cockpit') {
    const chat = grp(`${id}-chat`, ['workspace'])
    const stack = spl(`${id}-stack`, 'column', [
      grp(`${id}-files`, ['files']),
      grp(`${id}-bottom`, ['terminal', 'review'])
    ], [1.35, 1])
    return sidebarSide === 'right'
      ? spl(`${id}-root`, 'row', [stack, chat, sessions], [tw, cw, sw])
      : spl(`${id}-root`, 'row', [sessions, chat, stack], [sw, cw, tw])
  }
  if (template === 'bottom-bar') {
    const top = sidebarSide === 'right'
      ? spl(`${id}-top`, 'row', [grp(`${id}-tools`, ['files', 'review']), grp(`${id}-chat`, ['workspace']), sessions], [tw, cw, sw])
      : spl(`${id}-top`, 'row', [sessions, grp(`${id}-chat`, ['workspace']), grp(`${id}-tools`, ['files', 'review'])], [sw, cw, tw])
    return spl(`${id}-root`, 'column', [top, grp(`${id}-term`, ['terminal'])], [3.1, 1])
  }
  const center = spl(`${id}-center`, 'column', [
    grp(`${id}-chat`, ['workspace']),
    grp(`${id}-term`, ['terminal'], { minimized: true })
  ], [3.5, 1])
  const tools = grp(`${id}-tools`, ['files', 'review'])
  return sidebarSide === 'right'
    ? spl(`${id}-root`, 'row', [tools, center, sessions], [tw, cw, sw])
    : spl(`${id}-root`, 'row', [sessions, center, tools], [sw, cw, tw])
}

// ---------------------------------------------------------------------------
// Live Visual-Layout + Wallpaper CSS Compiler
// ---------------------------------------------------------------------------

function resolveWallpaperSpec(wp, resolvedLocalUrl) {
  if (!wp || wp.mode === 'none') return null
  if (wp.mode === 'builtin') {
    const hit = BUILTIN_WALLPAPERS.find(w => w.id === wp.builtinId) || BUILTIN_WALLPAPERS[0]
    return {
      bgImage: hit.css,
      forceTile: Boolean(hit.forceTile),
      tileFirst: Boolean(hit.tileFirst)
    }
  }
  if (wp.mode === 'url') {
    const safe = sanitizeImageUrl(wp.url)
    if (!safe) return null
    return { bgImage: `url("${safe}")`, forceTile: false, tileFirst: false }
  }
  if (wp.mode === 'local') {
    const safe = sanitizeImageUrl(resolvedLocalUrl)
    if (!safe) return null
    return { bgImage: `url("${safe}")`, forceTile: false, tileFirst: false }
  }
  return null
}

function buildLiveCSS(state, resolvedLocalUrl) {
  if (!state.enabled) {
    return ''
  }

  const s = { ...DEFAULT_STYLE, ...(state.style || {}) }
  const wp = { ...DEFAULT_WALLPAPER, ...(s.wallpaper || {}) }
  const wpSpec = resolveWallpaperSpec(wp, resolvedLocalUrl)
  const rad = RADIUS_PROFILES[s.radius] ?? RADIUS_PROFILES.soft
  const sp = SPACING_PROFILES[s.spacing] ?? SPACING_PROFILES.comfortable
  const font = FONT_STACKS[s.font] ?? FONT_STACKS.system
  const chunks = []

  // 1. Core native CSS tokens (reading width, radius, spacing, typography)
  const rootVars = [
    `--composer-width: ${s.chatWidth};`,
    `--radius-scalar: ${rad.scalar};`,
    `--radius: ${rad.base};`,
    `--conversation-turn-gap: ${sp.turnGap};`,
    `--turn-block-gap: ${sp.blockGap};`,
    `--paragraph-gap: ${sp.paraGap};`,
    `--dt-line-height: ${s.lineHeight || '1.58'};`
  ]
  if (s.font && s.font !== 'system') {
    rootVars.push(`--dt-font-sans: ${font.sans};`)
    if (s.font === 'mono') {
      rootVars.push(`--dt-font-mono: ${font.mono};`)
    }
  }
  chunks.push(`:root:not([data-hud-shell]) {\n  ${rootVars.join('\n  ')}\n}`)

  // 2. Custom Background Image / Wallpaper Engine
  if (wpSpec) {
    const opacity = Math.max(0.05, Math.min(1, (Number(wp.opacity) || 85) / 100))
    const blurPx = Math.max(0, Math.min(32, Number(wp.blur) || 0))
    const veil = Math.max(0, Math.min(95, Number(wp.veil ?? 68)))
    const sideVeil = Math.min(96, veil + 10)
    const isTile = wpSpec.forceTile || wp.fit === 'tile'
    const bgSize = wpSpec.tileFirst
      ? '420px 420px, cover, cover, cover'
      : isTile
        ? 'auto'
        : wp.fit === 'contain'
          ? 'contain'
          : 'cover'
    const bgRepeat = wpSpec.tileFirst
      ? 'repeat, no-repeat, no-repeat, no-repeat'
      : isTile
        ? 'repeat'
        : 'no-repeat'
    const bgPos = wp.position === 'top' ? 'center top' : wp.position === 'bottom' ? 'center bottom' : 'center center'
    const blurScale = blurPx > 0 ? (1 + blurPx * 0.0065).toFixed(3) : '1'

    const surfaceVars = [
      `--ui-chat-surface-background: color-mix(in srgb, var(--ui-bg-chrome) ${veil}%, transparent);`,
      `--ui-editor-surface-background: color-mix(in srgb, var(--ui-bg-chrome) ${veil}%, transparent);`,
      wp.scope === 'window'
        ? `--ui-sidebar-surface-background: color-mix(in srgb, var(--ui-bg-sidebar) ${sideVeil}%, transparent);`
        : '--ui-sidebar-surface-background: var(--ui-bg-sidebar);'
    ]

    chunks.push(`
:root:not([data-hud-shell]) {
  ${surfaceVars.join('\n  ')}
}
:root:not([data-hud-shell]) body {
  background-color: var(--ui-bg-chrome) !important;
  position: relative;
}
:root:not([data-hud-shell]) body::before {
  content: "";
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background-image: ${wpSpec.bgImage};
  background-size: ${bgSize};
  background-position: ${bgPos};
  background-repeat: ${bgRepeat};
  opacity: ${opacity.toFixed(2)};
  filter: ${blurPx > 0 ? `blur(${blurPx}px)` : 'none'};
  transform: ${blurPx > 0 ? `scale(${blurScale})` : 'none'};
  transform-origin: center;
  transition: opacity 220ms ease, filter 220ms ease;
}
:root:not([data-hud-shell]) #root {
  position: relative;
  z-index: 1;
}
:root:not([data-hud-shell]) [data-contrib-shell],
:root:not([data-hud-shell]) [data-slot="sidebar-wrapper"] {
  background-color: transparent !important;
}
:root:not([data-hud-shell]) [data-glass-opaque] {
  --ui-chat-surface-background: var(--ui-bg-chrome);
  --ui-editor-surface-background: var(--ui-bg-chrome);
  --ui-sidebar-surface-background: var(--ui-bg-sidebar);
}`)

    if (wp.cardFrost) {
      chunks.push(`
:root:not([data-hud-shell]) [data-slot="composer-root"] {
  --composer-fill: color-mix(in srgb, var(--dt-card) 78%, transparent);
}
:root:not([data-hud-shell]) [data-slot="composer-root"]:not([data-popped-out]) [data-slot="composer-surface"],
:root:not([data-hud-shell]) [data-slot="aui_user-message-root"] .composer-human-message {
  backdrop-filter: blur(12px) saturate(1.15);
  -webkit-backdrop-filter: blur(12px) saturate(1.15);
}
:root:not([data-hud-shell]) [data-slot="code-card"] {
  background: color-mix(in srgb, var(--ui-bg-editor) 84%, transparent);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}`)
    }
  }

  // 3. Window Surface Architecture (islands / borderless / glass)
  if (s.surface === 'islands') {
    chunks.push(`
:root:not([data-hud-shell]) [data-tree-split] {
  background: ${wpSpec ? 'transparent' : 'var(--ui-bg-sidebar)'};
}
${wpSpec ? '' : ':root:not([data-hud-shell]) body { background: var(--ui-bg-sidebar) !important; }'}
:root:not([data-hud-shell]) [data-tree-group] {
  margin: 4px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--ui-stroke-secondary) 85%, transparent);
  box-shadow: 0 1px 4px color-mix(in srgb, #000 6%, transparent);
  overflow: hidden;
}
:root.dark:not([data-hud-shell]) [data-tree-group] {
  box-shadow: 0 2px 12px color-mix(in srgb, #000 30%, transparent);
}`)
  } else if (s.surface === 'borderless') {
    chunks.push(`
:root:not([data-hud-shell]) {
  --sidebar-edge-border: color-mix(in srgb, var(--ui-base) 4.5%, transparent);
  --ui-stroke-tertiary: color-mix(in srgb, var(--ui-base) 4%, transparent);
}
:root.dark:not([data-hud-shell]) {
  --sidebar-edge-border: color-mix(in srgb, var(--ui-base) 7%, transparent);
}`)
  } else if (s.surface === 'glass') {
    chunks.push(`
:root:not([data-hud-shell]) [data-slot="composer-root"] {
  --composer-fill: color-mix(in srgb, var(--dt-card) 74%, transparent);
}
:root:not([data-hud-shell]) [data-slot="composer-root"]:not([data-popped-out]) [data-slot="composer-surface"] {
  backdrop-filter: blur(14px) saturate(1.18);
  -webkit-backdrop-filter: blur(14px) saturate(1.18);
  box-shadow:
    0 8px 28px -6px color-mix(in srgb, #000 14%, transparent),
    inset 0 1px 0 color-mix(in srgb, #fff 16%, transparent);
}
:root:not([data-hud-shell]) [data-slot="aui_user-message-root"] .composer-human-message {
  backdrop-filter: blur(10px) saturate(1.1);
  -webkit-backdrop-filter: blur(10px) saturate(1.1);
}`)
  }

  // 4. User Message Bubble Style
  if (s.bubble === 'pill-right') {
    chunks.push(`
:root:not([data-hud-shell]) [data-slot="aui_user-message-root"]:not(:has([data-slot="aui_edit-composer-root"])) .composer-human-message {
  width: fit-content;
  max-width: min(82%, 38rem);
  margin-inline-start: auto;
  border-radius: 1.15rem 1.15rem 0.35rem 1.15rem;
  padding: 0.55rem 0.95rem;
  border-color: color-mix(in srgb, var(--dt-primary) 18%, var(--ui-stroke-tertiary));
  box-shadow: 0 1px 2px color-mix(in srgb, #000 5%, transparent);
}`)
  } else if (s.bubble === 'card-soft') {
    chunks.push(`
:root:not([data-hud-shell]) [data-slot="aui_user-message-root"] .composer-human-message {
  border-radius: 0.9rem;
  padding: 0.65rem 1rem;
  border-color: color-mix(in srgb, var(--ui-stroke-secondary) 68%, transparent);
  box-shadow: 0 1px 3px color-mix(in srgb, #000 4%, transparent);
}`)
  } else if (s.bubble === 'editorial') {
    chunks.push(`
:root:not([data-hud-shell]) [data-slot="aui_user-message-root"] .composer-human-message {
  border-radius: 0.35rem 0.7rem 0.7rem 0.35rem;
  border-width: 1px 1px 1px 3px;
  border-color: color-mix(in srgb, var(--ui-stroke-tertiary) 60%, transparent);
  border-inline-start-color: var(--dt-primary);
  background: color-mix(in srgb, var(--dt-primary) 6%, var(--ui-chat-surface-background));
  padding: 0.55rem 0.9rem;
}`)
  } else if (s.bubble === 'minimal') {
    chunks.push(`
:root:not([data-hud-shell]) [data-slot="aui_user-message-root"] .composer-human-message {
  border-color: transparent;
  border-bottom: 1px solid color-mix(in srgb, var(--ui-stroke-secondary) 70%, transparent);
  border-radius: 0;
  background: transparent;
  padding: 0.45rem 0.25rem 0.6rem;
}`)
  }

  // 5. Composer Style
  if (s.composer === 'floating-pill') {
    chunks.push(`
:root:not([data-hud-shell]) {
  --composer-shell-pad-block-end: 0.95rem;
  --composer-surface-pad-x: 0.85rem;
  --composer-surface-pad-y: 0.5rem;
}
:root:not([data-hud-shell]) [data-slot="composer-root"]:not([data-popped-out]) {
  border-radius: 1.35rem;
}
:root:not([data-hud-shell]) [data-slot="composer-root"]:not([data-popped-out]) [data-slot="composer-surface"] {
  box-shadow:
    0 6px 24px -6px color-mix(in srgb, #000 12%, transparent),
    0 1px 3px color-mix(in srgb, #000 5%, transparent);
}
:root.dark:not([data-hud-shell]) [data-slot="composer-root"]:not([data-popped-out]) [data-slot="composer-surface"] {
  box-shadow:
    0 8px 28px -6px color-mix(in srgb, #000 45%, transparent),
    0 0 0 1px color-mix(in srgb, #fff 5%, transparent);
}`)
  } else if (s.composer === 'clean-card') {
    chunks.push(`
:root:not([data-hud-shell]) {
  --composer-shell-pad-block-end: 0.8rem;
  --composer-surface-pad-x: 0.75rem;
  --composer-surface-pad-y: 0.45rem;
}
:root:not([data-hud-shell]) [data-slot="composer-root"]:not([data-popped-out]) {
  border-radius: 0.9rem;
}
:root:not([data-hud-shell]) [data-slot="composer-root"]:not([data-popped-out]) [data-slot="composer-surface"] {
  box-shadow: 0 2px 10px -2px color-mix(in srgb, #000 7%, transparent);
}`)
  } else if (s.composer === 'minimal-bar') {
    chunks.push(`
:root:not([data-hud-shell]) {
  --composer-shell-pad-block-end: 0.45rem;
  --composer-surface-pad-x: 0.55rem;
  --composer-surface-pad-y: 0.3rem;
}
:root:not([data-hud-shell]) [data-slot="composer-root"]:not([data-popped-out]) {
  border-radius: 0.55rem;
}`)
  }

  // 6. Quiet Chrome & Refined Code Cards
  if (s.quietChrome) {
    chunks.push(`
:root:not([data-hud-shell]) [data-slot="statusbar"] {
  border-top-color: color-mix(in srgb, var(--ui-stroke-tertiary) 75%, transparent);
}
:root:not([data-hud-shell]) [data-slot="code-card"] {
  border: 1px solid color-mix(in srgb, var(--ui-stroke-tertiary) 90%, transparent);
  border-radius: calc(var(--radius) * 0.85);
}
:root:not([data-hud-shell]) .aui-md-table {
  border-radius: calc(var(--radius) * 0.7);
}`)
  }

  // 7. Official SDK-documented session-switch smooth fade
  if (s.smoothSwitch) {
    chunks.push(`
[data-chat-surface] [data-slot="aui_thread-viewport"] {
  transition: opacity 0.14s ease-out;
}
[data-chat-surface][data-session-switching] [data-slot="aui_thread-viewport"] {
  opacity: 0;
  transition: none;
}`)
  }

  // 8. User Freeform Custom CSS
  if (typeof s.customCSS === 'string' && s.customCSS.trim()) {
    chunks.push(`/* User Custom CSS */\n${s.customCSS.trim()}`)
  }

  return chunks.join('\n')
}

// ---------------------------------------------------------------------------
// Plugin UI Stylesheet
// ---------------------------------------------------------------------------

const STUDIO_UI_CSS = `
.hs-page {
  height: 100%;
  overflow-y: auto;
  padding: 1.5rem 2rem 3rem;
  color: var(--ui-text-primary);
}
.hs-wrap {
  max-width: 64rem;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}
.hs-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--ui-stroke-tertiary);
}
.hs-title-group {
  display: flex;
  align-items: center;
  gap: 0.7rem;
}
.hs-logo {
  width: 2.15rem;
  height: 2.15rem;
  border-radius: 0.65rem;
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--dt-primary) 14%, transparent);
  color: var(--dt-primary);
  border: 1px solid color-mix(in srgb, var(--dt-primary) 26%, transparent);
}
.hs-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(17.5rem, 1fr));
  gap: 0.85rem;
}
.hs-preset-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  padding: 0.8rem;
  border-radius: 0.85rem;
  border: 1px solid var(--ui-stroke-secondary);
  background: color-mix(in srgb, var(--dt-card) 82%, transparent);
  text-align: left;
  transition: border-color 140ms ease, transform 140ms ease, box-shadow 140ms ease;
}
.hs-preset-card:hover {
  border-color: color-mix(in srgb, var(--dt-primary) 45%, var(--ui-stroke-primary));
  transform: translateY(-1px);
  box-shadow: 0 6px 18px -6px color-mix(in srgb, #000 12%, transparent);
}
.hs-preset-card[data-active="true"] {
  border-color: var(--dt-primary);
  box-shadow: 0 0 0 1px var(--dt-primary), 0 6px 20px -6px color-mix(in srgb, var(--dt-primary) 25%, transparent);
}
.hs-mini-win {
  height: 6.4rem;
  border-radius: 0.55rem;
  overflow: hidden;
  display: flex;
  border: 1px solid color-mix(in srgb, currentColor 12%, transparent);
}
.hs-mini-side {
  width: 26%;
  padding: 0.45rem;
  display: flex;
  flex-direction: column;
  gap: 0.26rem;
}
.hs-mini-main {
  flex: 1;
  padding: 0.45rem 0.6rem;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 0.3rem;
}
.hs-mini-line {
  height: 0.3rem;
  border-radius: 99px;
}
.hs-section {
  border: 1px solid var(--ui-stroke-tertiary);
  border-radius: 0.85rem;
  background: color-mix(in srgb, var(--dt-card) 72%, transparent);
  padding: 1rem 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}
.hs-section-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--ui-text-primary);
}
.hs-section-sub {
  font-size: 0.72rem;
  color: var(--ui-text-tertiary);
  font-weight: 400;
}
.hs-layout-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(12.5rem, 1fr));
  gap: 0.75rem;
}
.hs-layout-card {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.65rem;
  border-radius: 0.7rem;
  border: 1px solid var(--ui-stroke-secondary);
  background: color-mix(in srgb, var(--dt-card) 76%, transparent);
}
.hs-thumb {
  height: 4.1rem;
  width: 100%;
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: 0.4rem;
  background: color-mix(in srgb, var(--ui-base) 4%, transparent);
}
.hs-color-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr));
  gap: 0.65rem;
}
.hs-color-field {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.45rem 0.55rem;
  border-radius: 0.55rem;
  border: 1px solid var(--ui-stroke-secondary);
  background: var(--dt-card);
}
.hs-color-input {
  width: 1.55rem;
  height: 1.55rem;
  border: none;
  padding: 0;
  background: transparent;
  cursor: pointer;
  border-radius: 0.35rem;
}
.hs-wp-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr));
  gap: 0.65rem;
}
.hs-wp-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.45rem;
  border-radius: 0.7rem;
  border: 1px solid var(--ui-stroke-secondary);
  background: color-mix(in srgb, var(--dt-card) 78%, transparent);
  cursor: pointer;
  text-align: left;
  transition: border-color 140ms ease, transform 140ms ease;
}
.hs-wp-card:hover {
  border-color: color-mix(in srgb, var(--dt-primary) 50%, var(--ui-stroke-primary));
  transform: translateY(-1px);
}
.hs-wp-card[data-active="true"] {
  border-color: var(--dt-primary);
  box-shadow: 0 0 0 1px var(--dt-primary);
}
.hs-wp-swatch {
  height: 4.5rem;
  width: 100%;
  border-radius: 0.45rem;
  background-size: cover;
  background-position: center;
  border: 1px solid color-mix(in srgb, var(--ui-base) 10%, transparent);
}
.hs-dropzone {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  padding: 1.25rem 1rem;
  border-radius: 0.75rem;
  border: 1.5px dashed var(--ui-stroke-primary);
  background: color-mix(in srgb, var(--dt-primary) 4%, transparent);
  cursor: pointer;
  transition: border-color 150ms ease, background 150ms ease;
  text-align: center;
}
.hs-dropzone[data-drag="true"],
.hs-dropzone:hover {
  border-color: var(--dt-primary);
  background: color-mix(in srgb, var(--dt-primary) 9%, transparent);
}
.hs-slider-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: 0.85rem;
}
.hs-popover {
  width: 22rem;
  padding: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}
.hs-pop-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.4rem;
}
.hs-pop-preset {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.42rem 0.5rem;
  border-radius: 0.5rem;
  border: 1px solid var(--ui-stroke-secondary);
  background: transparent;
  color: var(--ui-text-primary);
  font-size: 0.72rem;
  text-align: left;
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease;
}
.hs-pop-preset:hover {
  background: var(--chrome-action-hover);
}
.hs-pop-preset[data-active="true"] {
  border-color: var(--dt-primary);
  background: color-mix(in srgb, var(--dt-primary) 10%, transparent);
}
.hs-dot-pair {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}
.hs-dot {
  width: 0.72rem;
  height: 0.72rem;
  border-radius: 99px;
  border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
}
.hs-dot + .hs-dot {
  margin-left: -0.25rem;
}
.hs-range {
  width: 100%;
  accent-color: var(--dt-primary);
  cursor: pointer;
}
`

// ---------------------------------------------------------------------------
// State Controller
// ---------------------------------------------------------------------------

function sanitizeWallpaper(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_WALLPAPER }
  return {
    ...DEFAULT_WALLPAPER,
    mode: ['none', 'builtin', 'url', 'local'].includes(raw.mode) ? raw.mode : 'none',
    builtinId: typeof raw.builtinId === 'string' ? raw.builtinId : DEFAULT_WALLPAPER.builtinId,
    url: typeof raw.url === 'string' ? raw.url : '',
    localId: typeof raw.localId === 'string' ? raw.localId : null,
    localName: typeof raw.localName === 'string' ? raw.localName : '',
    scope: raw.scope === 'chat' ? 'chat' : 'window',
    opacity: Number.isFinite(Number(raw.opacity)) ? Math.max(5, Math.min(100, Number(raw.opacity))) : DEFAULT_WALLPAPER.opacity,
    blur: Number.isFinite(Number(raw.blur)) ? Math.max(0, Math.min(32, Number(raw.blur))) : DEFAULT_WALLPAPER.blur,
    veil: Number.isFinite(Number(raw.veil)) ? Math.max(0, Math.min(95, Number(raw.veil))) : DEFAULT_WALLPAPER.veil,
    fit: ['cover', 'contain', 'tile'].includes(raw.fit) ? raw.fit : 'cover',
    position: ['center', 'top', 'bottom'].includes(raw.position) ? raw.position : 'center',
    cardFrost: raw.cardFrost === undefined ? true : Boolean(raw.cardFrost)
  }
}

function sanitizeState(raw) {
  const base = {
    enabled: false,
    activePresetId: null,
    style: { ...DEFAULT_STYLE, wallpaper: { ...DEFAULT_WALLPAPER } },
    customPalette: null,
    sidebarHide: [],
    localWallpapers: [],
    customPresets: [],
    customLayouts: []
  }
  if (!raw || typeof raw !== 'object') {
    return base
  }
  const styleIn = raw.style && typeof raw.style === 'object' ? raw.style : {}
  return {
    enabled: Boolean(raw.enabled),
    activePresetId: typeof raw.activePresetId === 'string' ? raw.activePresetId : null,
    style: {
      ...DEFAULT_STYLE,
      ...styleIn,
      wallpaper: sanitizeWallpaper(styleIn.wallpaper)
    },
    customPalette: raw.customPalette && typeof raw.customPalette === 'object' ? raw.customPalette : null,
    sidebarHide: Array.isArray(raw.sidebarHide) ? raw.sidebarHide.filter(x => typeof x === 'string') : [],
    localWallpapers: Array.isArray(raw.localWallpapers) ? raw.localWallpapers.filter(w => w && w.id && w.name) : [],
    customPresets: Array.isArray(raw.customPresets) ? raw.customPresets.filter(p => p && p.id && p.name) : [],
    customLayouts: Array.isArray(raw.customLayouts) ? raw.customLayouts.filter(l => l && l.id && l.title && l.tree) : []
  }
}

function buildCustomThemeFromSeeds(name, label, seeds) {
  const lightSeeds = seeds?.light || {}
  const darkSeeds = seeds?.dark || {}
  return {
    name,
    label,
    description: 'Hermes Studio 自定义配色',
    colors: buildPalette({
      bg: lightSeeds.bg || '#FBFBFD',
      sidebar: lightSeeds.sidebar || '#F3F4F6',
      card: lightSeeds.card || '#FFFFFF',
      accent: lightSeeds.accent || '#0071E3',
      dark: false
    }),
    darkColors: buildPalette({
      bg: darkSeeds.bg || '#141518',
      sidebar: darkSeeds.sidebar || '#101114',
      card: darkSeeds.card || '#1C1E22',
      accent: darkSeeds.accent || '#5E9EFF',
      dark: true
    }),
    typography: { fontSans: FONT_STACKS.system.sans, fontMono: FONT_STACKS.system.mono },
    terminal: buildTerminalPalette(false),
    darkTerminal: buildTerminalPalette(true)
  }
}

function createController(ctx) {
  const $state = atom(sanitizeState(ctx.storage.get(STORAGE_KEY, null)))
  const $resolvedLocalUrl = atom(null)
  const vault = createWallpaperVault()

  let dynamicThemeDisposers = []
  let dynamicLayoutDisposers = []
  let sidebarPrefDisposer = null
  let disposed = false

  const liveStyleEl = document.createElement('style')
  liveStyleEl.id = LIVE_CSS_ID
  document.head.append(liveStyleEl)

  const uiStyleEl = document.createElement('style')
  uiStyleEl.id = UI_CSS_ID
  uiStyleEl.textContent = STUDIO_UI_CSS
  document.head.append(uiStyleEl)

  function syncLiveCSS(state = $state.get(), localUrl = $resolvedLocalUrl.get()) {
    liveStyleEl.textContent = buildLiveCSS(state, localUrl)
    const accent = state.enabled ? normalizeHex(state.style?.accentHex) : null
    setAccentOverride(accent ?? null)
  }

  function hydrateActiveLocalWallpaper(state = $state.get()) {
    const wp = state.style?.wallpaper
    if (!wp || wp.mode !== 'local' || !wp.localId) {
      if ($resolvedLocalUrl.get() !== null) {
        $resolvedLocalUrl.set(null)
        syncLiveCSS(state, null)
      }
      return
    }
    const targetId = wp.localId
    void vault.resolveUrl(targetId).then(url => {
      if (disposed) return
      const cur = $state.get()
      if (cur.style?.wallpaper?.mode === 'local' && cur.style?.wallpaper?.localId === targetId) {
        $resolvedLocalUrl.set(url)
        syncLiveCSS(cur, url)
      }
    })
  }

  function save(next) {
    $state.set(next)
    ctx.storage.set(STORAGE_KEY, next)
    syncLiveCSS(next, $resolvedLocalUrl.get())
    hydrateActiveLocalWallpaper(next)
  }

  function syncDynamicThemes(state) {
    dynamicThemeDisposers.forEach(d => { try { d() } catch {} })
    dynamicThemeDisposers = []

    if (state.customPalette) {
      dynamicThemeDisposers.push(
        ctx.register({
          id: 'theme:studio-custom',
          area: THEMES_AREA,
          data: buildCustomThemeFromSeeds('studio-custom', 'Studio · 自定义配色', state.customPalette)
        })
      )
    }

    for (const preset of state.customPresets) {
      if (preset.customPalette && preset.themeName) {
        dynamicThemeDisposers.push(
          ctx.register({
            id: `theme:${preset.themeName}`,
            area: THEMES_AREA,
            data: buildCustomThemeFromSeeds(preset.themeName, `Studio · ${preset.name}`, preset.customPalette)
          })
        )
      }
    }
  }

  function syncDynamicLayouts(state) {
    dynamicLayoutDisposers.forEach(d => { try { d() } catch {} })
    dynamicLayoutDisposers = []

    for (let i = 0; i < state.customLayouts.length; i += 1) {
      const item = state.customLayouts[i]
      dynamicLayoutDisposers.push(
        ctx.register({
          id: `custom-layout-${item.id}`,
          area: LAYOUTS_AREA,
          title: `★ ${item.title}`,
          order: 70 + i,
          data: item.tree
        })
      )
    }
  }

  function syncSidebarPrefs(state) {
    if (sidebarPrefDisposer) {
      try { sidebarPrefDisposer() } catch {}
      sidebarPrefDisposer = null
    }
    if (state.enabled && state.sidebarHide.length > 0) {
      sidebarPrefDisposer = ctx.register({
        id: 'sidebar-nav-prefs',
        area: SIDEBAR_NAV_PREFS_AREA,
        order: 10,
        data: { hide: [...state.sidebarHide] }
      })
    }
  }

  function applyNativeSettings(nativeCfg) {
    if (!nativeCfg || !host.settings) return
    const safeSet = (k, v) => {
      try { if (v !== undefined) host.settings.set(k, v) } catch {}
    }
    safeSet('sessionListDensity', nativeCfg.sessionListDensity)
    safeSet('chatTextScale', nativeCfg.chatTextScale)
    safeSet('tabStripDefault', nativeCfg.tabStripDefault)
    safeSet('backdrop.v1', nativeCfg.backdrop)
    safeSet('reasoning.collapsedByDefault', nativeCfg.reasoningCollapsed)
  }

  function allPresets(state = $state.get()) {
    return [
      ...BUILTIN_PRESETS.map(p => ({ ...p, builtin: true })),
      ...state.customPresets.map(p => ({ ...p, builtin: false }))
    ]
  }

  function applyPreset(presetId, opts = { applyNative: true, applyTheme: true }) {
    const state = $state.get()
    const preset = allPresets(state).find(p => p.id === presetId)
    if (!preset) return false

    // Preserve user's active wallpaper when switching built-in theme presets;
    // custom presets restore the wallpaper they were saved with.
    const nextWallpaper = preset.builtin
      ? state.style.wallpaper
      : sanitizeWallpaper(preset.style?.wallpaper ?? state.style.wallpaper)

    const next = {
      ...state,
      enabled: true,
      activePresetId: preset.id,
      style: {
        ...DEFAULT_STYLE,
        ...(preset.style || {}),
        wallpaper: nextWallpaper,
        customCSS: preset.builtin ? state.style.customCSS : (preset.style?.customCSS || '')
      },
      customPalette: preset.customPalette ?? state.customPalette,
      sidebarHide: Array.isArray(preset.sidebarHide) ? [...preset.sidebarHide] : []
    }
    save(next)
    syncDynamicThemes(next)
    syncSidebarPrefs(next)

    if (opts.applyTheme !== false && preset.themeName) {
      requestTheme(preset.themeName)
    }
    if (opts.applyNative !== false && preset.native) {
      applyNativeSettings(preset.native)
    }
    haptic?.('selection')
    host.notify?.({ kind: 'success', message: `已切换预设：${preset.name}` })
    return true
  }

  function updateStyle(patch) {
    const state = $state.get()
    const next = {
      ...state,
      enabled: true,
      style: { ...state.style, ...patch }
    }
    save(next)
    syncSidebarPrefs(next)
  }

  function updateWallpaper(patch) {
    const state = $state.get()
    const nextWp = sanitizeWallpaper({ ...state.style.wallpaper, ...patch })
    const next = {
      ...state,
      enabled: true,
      style: { ...state.style, wallpaper: nextWp }
    }
    save(next)
    syncSidebarPrefs(next)
  }

  async function uploadLocalWallpaper(file) {
    if (!file) return false
    if (file.type && !file.type.startsWith('image/')) {
      host.notifyError?.('请选择图片文件（PNG / JPG / WebP / GIF / AVIF / SVG）')
      return false
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      host.notifyError?.('图片超过 25 MB，请压缩后再上传')
      return false
    }
    const id = `wp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    const thumbUrl = await makeThumbnail(file)
    await vault.put({ id, name: file.name || '本地壁纸', blob: file, thumbUrl })
    const resolved = await vault.resolveUrl(id)
    if (disposed) return false

    const state = $state.get()
    const entry = {
      id,
      name: (file.name || '本地壁纸').replace(/\.[^.]+$/, '').slice(0, 36),
      size: file.size || 0,
      thumbUrl: thumbUrl && thumbUrl.length < 180_000 ? thumbUrl : ''
    }
    const updatedList = [entry, ...state.localWallpapers]
    const trimmed = updatedList.slice(0, MAX_LOCAL_WALLPAPERS)
    const dropped = updatedList.slice(MAX_LOCAL_WALLPAPERS)
    dropped.forEach(item => { void vault.remove(item.id) })

    $resolvedLocalUrl.set(resolved)
    const next = {
      ...state,
      enabled: true,
      localWallpapers: trimmed,
      style: {
        ...state.style,
        wallpaper: sanitizeWallpaper({
          ...state.style.wallpaper,
          mode: 'local',
          localId: id,
          localName: entry.name
        })
      }
    }
    save(next)
    haptic?.('selection')
    host.notify?.({ kind: 'success', message: `已应用本地背景图：${entry.name}` })
    return true
  }

  function deleteLocalWallpaper(wpId) {
    void vault.remove(wpId)
    const state = $state.get()
    const isCurrent = state.style.wallpaper?.mode === 'local' && state.style.wallpaper?.localId === wpId
    if (isCurrent) $resolvedLocalUrl.set(null)
    const next = {
      ...state,
      localWallpapers: state.localWallpapers.filter(w => w.id !== wpId),
      style: {
        ...state.style,
        wallpaper: isCurrent
          ? sanitizeWallpaper({ ...state.style.wallpaper, mode: 'none', localId: null, localName: '' })
          : state.style.wallpaper
      }
    }
    save(next)
    host.notify?.({ kind: 'info', message: '已移除该本地背景图' })
  }

  function setEnabled(enabled) {
    const state = $state.get()
    const next = { ...state, enabled: Boolean(enabled) }
    save(next)
    syncSidebarPrefs(next)
  }

  function setSidebarHide(rowId, hidden) {
    const state = $state.get()
    const set = new Set(state.sidebarHide)
    if (hidden) set.add(rowId)
    else set.delete(rowId)
    const next = { ...state, enabled: true, sidebarHide: [...set] }
    save(next)
    syncSidebarPrefs(next)
  }

  function applyCustomPalette(seeds) {
    const state = $state.get()
    const next = { ...state, enabled: true, customPalette: seeds }
    save(next)
    syncDynamicThemes(next)
    requestTheme('studio-custom')
    host.notify?.({ kind: 'success', message: '已应用自定义配色主题' })
  }

  function saveCustomPreset({ name, tagline, currentThemeName }) {
    const trimmed = String(name || '').trim()
    if (!trimmed) return null
    const state = $state.get()
    const slug = trimmed.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-').replace(/^-+|-+$/g, '') || 'custom'
    const uid = `user-${slug.slice(0, 18)}-${Date.now().toString(36).slice(-4)}`
    const themeName = state.customPalette ? `studio-${uid}` : (currentThemeName || 'studio-apple-clean')
    const native = {}
    try {
      native.sessionListDensity = host.settings.get('sessionListDensity')
      native.chatTextScale = host.settings.get('chatTextScale')
      native.tabStripDefault = host.settings.get('tabStripDefault')
      native.backdrop = host.settings.get('backdrop.v1')
      native.reasoningCollapsed = host.settings.get('reasoning.collapsedByDefault')
    } catch {}

    const entry = {
      id: uid,
      name: trimmed,
      tagline: String(tagline || '').trim() || '自定义外观与布局预设',
      badge: '自定义',
      themeName,
      customPalette: state.customPalette ? structuredClone(state.customPalette) : null,
      style: structuredClone(state.style),
      native,
      sidebarHide: [...state.sidebarHide]
    }
    const next = {
      ...state,
      enabled: true,
      activePresetId: uid,
      customPresets: [entry, ...state.customPresets]
    }
    save(next)
    syncDynamicThemes(next)
    if (entry.customPalette) {
      requestTheme(entry.themeName)
    }
    host.notify?.({ kind: 'success', message: `已保存自定义预设「${trimmed}」` })
    return entry
  }

  function deleteCustomPreset(presetId) {
    const state = $state.get()
    const next = {
      ...state,
      activePresetId: state.activePresetId === presetId ? null : state.activePresetId,
      customPresets: state.customPresets.filter(p => p.id !== presetId)
    }
    save(next)
    syncDynamicThemes(next)
    host.notify?.({ kind: 'info', message: '已删除自定义预设' })
  }

  function addCustomLayout(spec) {
    const title = String(spec.title || '').trim()
    if (!title) return null
    const id = `lay-${Date.now().toString(36)}`
    const tree = buildCustomLayoutTree({ ...spec, id })
    const state = $state.get()
    const next = {
      ...state,
      customLayouts: [
        { id, title, desc: spec.desc || '自定义面板布局', tree },
        ...state.customLayouts
      ]
    }
    save(next)
    syncDynamicLayouts(next)
    host.notify?.({ kind: 'success', message: `已注册布局「${title}」，按 ⌘⇧\\ 在布局选择器中点击即可应用` })
    return id
  }

  function deleteCustomLayout(layoutId) {
    const state = $state.get()
    const next = {
      ...state,
      customLayouts: state.customLayouts.filter(l => l.id !== layoutId)
    }
    save(next)
    syncDynamicLayouts(next)
    host.notify?.({ kind: 'info', message: '已移除自定义布局' })
  }

  function resetAll() {
    const state = $state.get()
    $resolvedLocalUrl.set(null)
    const next = {
      ...state,
      enabled: false,
      activePresetId: null,
      style: { ...DEFAULT_STYLE, wallpaper: { ...DEFAULT_WALLPAPER } },
      sidebarHide: []
    }
    save(next)
    syncSidebarPrefs(next)
    requestTheme('nous')
    try {
      host.settings.set('sessionListDensity', 'comfortable')
      host.settings.set('chatTextScale', 110)
      host.settings.set('tabStripDefault', 'auto')
    } catch {}
    host.notify?.({ kind: 'info', message: '已还原为 Hermes 默认外观' })
  }

  function exportJson() {
    const s = $state.get()
    return JSON.stringify({
      version: 2,
      plugin: ID,
      activePresetId: s.activePresetId,
      style: s.style,
      customPalette: s.customPalette,
      sidebarHide: s.sidebarHide,
      customPresets: s.customPresets,
      customLayouts: s.customLayouts
    }, null, 2)
  }

  function importJson(text) {
    const parsed = JSON.parse(String(text || ''))
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('无效的 JSON 配置')
    }
    const cur = $state.get()
    const incomingPresets = Array.isArray(parsed.customPresets) ? parsed.customPresets.filter(p => p && p.id && p.name) : []
    const incomingLayouts = Array.isArray(parsed.customLayouts) ? parsed.customLayouts.filter(l => l && l.id && l.title && l.tree) : []
    const seenP = new Set(cur.customPresets.map(p => p.id))
    const seenL = new Set(cur.customLayouts.map(l => l.id))
    const next = sanitizeState({
      ...cur,
      enabled: true,
      style: parsed.style ? { ...cur.style, ...parsed.style } : cur.style,
      customPalette: parsed.customPalette ?? cur.customPalette,
      sidebarHide: Array.isArray(parsed.sidebarHide) ? parsed.sidebarHide : cur.sidebarHide,
      customPresets: [...incomingPresets.filter(p => !seenP.has(p.id)), ...cur.customPresets],
      customLayouts: [...incomingLayouts.filter(l => !seenL.has(l.id)), ...cur.customLayouts]
    })
    save(next)
    syncDynamicThemes(next)
    syncDynamicLayouts(next)
    syncSidebarPrefs(next)
    host.notify?.({ kind: 'success', message: '已导入并应用外观与布局配置' })
  }

  // Initial sync
  const initial = $state.get()
  syncLiveCSS(initial, null)
  hydrateActiveLocalWallpaper(initial)
  syncDynamicThemes(initial)
  syncDynamicLayouts(initial)
  syncSidebarPrefs(initial)

  ctx.onDispose(() => {
    disposed = true
    liveStyleEl.remove()
    uiStyleEl.remove()
    setAccentOverride(null)
    vault.dispose()
    dynamicThemeDisposers.forEach(d => { try { d() } catch {} })
    dynamicLayoutDisposers.forEach(d => { try { d() } catch {} })
    if (sidebarPrefDisposer) { try { sidebarPrefDisposer() } catch {} }
  })

  return {
    $state,
    $resolvedLocalUrl,
    allPresets,
    applyPreset,
    updateStyle,
    updateWallpaper,
    uploadLocalWallpaper,
    deleteLocalWallpaper,
    setEnabled,
    setSidebarHide,
    applyCustomPalette,
    saveCustomPreset,
    deleteCustomPreset,
    addCustomLayout,
    deleteCustomLayout,
    resetAll,
    exportJson,
    importJson
  }
}

// ---------------------------------------------------------------------------
// Reusable UI Components
// ---------------------------------------------------------------------------

function useHostSetting(key) {
  const [val, setVal] = useState(() => {
    try { return host.settings.get(key) } catch { return undefined }
  })
  useEffect(() => {
    try { return host.settings.subscribe(key, next => setVal(next)) } catch { return undefined }
  }, [key])
  const update = next => {
    try {
      host.settings.set(key, next)
      setVal(next)
    } catch {}
  }
  return [val, update]
}

function LayoutTreePreview({ node }) {
  if (!node) return null
  if (node.type === 'group') {
    const labelMap = { sessions: '会话', workspace: '对话', files: '文件', review: '审查', terminal: '终端' }
    const label = (node.panes || []).map(p => labelMap[p] || p).join('/')
    const isMain = (node.panes || []).includes('workspace')
    return jsx('div', {
      style: {
        flex: 1, minWidth: 0, minHeight: 0, borderRadius: '3px', display: 'grid', placeItems: 'center',
        fontSize: '0.58rem', fontWeight: isMain ? 600 : 500, padding: '0 2px', overflow: 'hidden',
        whiteSpace: 'nowrap', textOverflow: 'ellipsis',
        border: node.minimized
          ? '1px dashed color-mix(in srgb, var(--ui-base) 26%, transparent)'
          : isMain
            ? '1px solid color-mix(in srgb, var(--dt-primary) 42%, transparent)'
            : '1px solid color-mix(in srgb, var(--ui-base) 12%, transparent)',
        background: node.minimized
          ? 'transparent'
          : isMain
            ? 'color-mix(in srgb, var(--dt-primary) 13%, transparent)'
            : 'color-mix(in srgb, var(--ui-base) 8%, transparent)',
        color: isMain ? 'var(--dt-primary)' : 'var(--ui-text-tertiary)'
      },
      children: label
    })
  }

  return jsx('div', {
    style: {
      flex: 1, minWidth: 0, minHeight: 0, display: 'flex',
      flexDirection: node.orientation === 'row' ? 'row' : 'column', gap: '2px'
    },
    children: (node.children || []).map((child, idx) =>
      jsx('div', {
        style: { display: 'flex', minWidth: 0, minHeight: 0, flex: `${(node.weights && node.weights[idx]) || 1} 1 0px` },
        children: jsx(LayoutTreePreview, { node: child })
      }, child.id || String(idx))
    )
  })
}

function getPreviewPalette(preset, dark) {
  if (preset.theme) {
    return dark ? (preset.theme.darkColors || preset.theme.colors) : preset.theme.colors
  }
  if (preset.customPalette) {
    const s = dark ? preset.customPalette.dark : preset.customPalette.light
    return buildPalette({ bg: s?.bg, sidebar: s?.sidebar, card: s?.card, accent: s?.accent, dark })
  }
  return dark
    ? { background: '#151619', sidebarBackground: '#101114', card: '#1D1E22', primary: '#5E9EFF', foreground: '#F2F3F5', userBubble: '#1D293B', border: '#2C2E35' }
    : { background: '#FBFBFD', sidebarBackground: '#F3F4F6', card: '#FFFFFF', primary: '#0071E3', foreground: '#1D1D1F', userBubble: '#EBF4FF', border: '#E5E7EB' }
}

function PresetMiniPreview({ preset, dark }) {
  const pal = getPreviewPalette(preset, dark)
  const st = { ...DEFAULT_STYLE, ...(preset.style || {}) }
  const isIslands = st.surface === 'islands'
  const isPill = st.bubble === 'pill-right'
  const isEditorial = st.bubble === 'editorial'
  const radiusPx = st.radius === 'round' ? '10px' : st.radius === 'soft' ? '7px' : st.radius === 'crisp' ? '4px' : '2px'

  return jsxs('div', {
    className: 'hs-mini-win',
    style: {
      background: isIslands ? pal.sidebarBackground : pal.background,
      color: pal.foreground,
      padding: isIslands ? '4px' : '0',
      gap: isIslands ? '4px' : '0',
      borderColor: pal.border
    },
    children: [
      jsxs('div', {
        className: 'hs-mini-side',
        style: {
          background: pal.sidebarBackground,
          borderRight: isIslands ? 'none' : `1px solid ${pal.border}`,
          borderRadius: isIslands ? '6px' : '0',
          border: isIslands ? `1px solid ${pal.border}` : undefined
        },
        children: [
          jsxs('div', {
            style: { display: 'flex', gap: '3px', marginBottom: '4px' },
            children: [
              jsx('span', { style: { width: '5px', height: '5px', borderRadius: '99px', background: '#FF5F56' } }),
              jsx('span', { style: { width: '5px', height: '5px', borderRadius: '99px', background: '#FFBD2E' } }),
              jsx('span', { style: { width: '5px', height: '5px', borderRadius: '99px', background: '#27C93F' } })
            ]
          }),
          jsx('div', { className: 'hs-mini-line', style: { width: '85%', background: pal.primary, opacity: 0.78 } }),
          jsx('div', { className: 'hs-mini-line', style: { width: '68%', background: pal.foreground, opacity: 0.22 } }),
          jsx('div', { className: 'hs-mini-line', style: { width: '74%', background: pal.foreground, opacity: 0.16 } }),
          jsx('div', { className: 'hs-mini-line', style: { width: '55%', background: pal.foreground, opacity: 0.12 } })
        ]
      }),
      jsxs('div', {
        className: 'hs-mini-main',
        style: {
          background: pal.background,
          borderRadius: isIslands ? '6px' : '0',
          border: isIslands ? `1px solid ${pal.border}` : undefined
        },
        children: [
          jsxs('div', {
            style: { display: 'flex', flexDirection: 'column', gap: '5px', paddingInline: st.chatWidth === '100%' ? '0' : '8%' },
            children: [
              jsx('div', {
                style: {
                  height: '12px',
                  width: isPill ? '58%' : '100%',
                  marginLeft: isPill ? 'auto' : '0',
                  borderRadius: isPill ? '8px 8px 3px 8px' : radiusPx,
                  background: st.bubble === 'minimal' ? 'transparent' : pal.userBubble,
                  border: st.bubble === 'minimal' ? 'none' : `1px solid ${pal.border}`,
                  borderLeft: isEditorial ? `2.5px solid ${pal.primary}` : undefined,
                  borderBottom: st.bubble === 'minimal' ? `1px solid ${pal.border}` : undefined
                }
              }),
              jsx('div', { className: 'hs-mini-line', style: { width: '92%', background: pal.foreground, opacity: 0.42 } }),
              jsx('div', { className: 'hs-mini-line', style: { width: '74%', background: pal.foreground, opacity: 0.26 } })
            ]
          }),
          jsx('div', {
            style: {
              height: '14px',
              marginInline: st.chatWidth === '100%' ? '0' : '8%',
              borderRadius: st.composer === 'floating-pill' ? '99px' : radiusPx,
              background: pal.card,
              border: `1px solid ${pal.primary}`,
              opacity: 0.9,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              padding: '0 4px'
            },
            children: jsx('span', { style: { width: '7px', height: '7px', borderRadius: '99px', background: pal.primary } })
          })
        ]
      })
    ]
  })
}

// ---------------------------------------------------------------------------
// Studio Tabs
// ---------------------------------------------------------------------------

function PresetsTab({ ctrl }) {
  const state = useValue(ctrl.$state)
  const { renderedMode, mode, setMode } = useTheme()
  const [previewDark, setPreviewDark] = useState(renderedMode === 'dark')

  useEffect(() => { setPreviewDark(renderedMode === 'dark') }, [renderedMode])

  const presets = ctrl.allPresets(state)
  const builtin = presets.filter(p => p.builtin)
  const custom = presets.filter(p => !p.builtin)

  const renderCard = preset => {
    const active = state.enabled && state.activePresetId === preset.id
    return jsxs('div', {
      className: 'hs-preset-card',
      'data-active': active ? 'true' : 'false',
      children: [
        jsx(PresetMiniPreview, { preset, dark: previewDark }),
        jsxs('div', {
          style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' },
          children: [
            jsxs('div', {
              style: { display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 },
              children: [
                jsx('span', { style: { fontWeight: 600, fontSize: '0.84rem' }, children: preset.name }),
                preset.badge && jsx(Badge, { variant: active ? 'solid' : 'muted', size: 'xs', children: active ? '当前使用' : preset.badge })
              ]
            }),
            !preset.builtin && jsx(Button, {
              size: 'icon-xs', variant: 'ghost', 'aria-label': '删除预设',
              onClick: () => ctrl.deleteCustomPreset(preset.id),
              children: jsx(icons.Trash2, { size: 12 })
            })
          ]
        }),
        jsx('p', {
          style: { fontSize: '0.73rem', lineHeight: 1.45, color: 'var(--ui-text-secondary)', margin: 0, flex: 1 },
          children: preset.tagline
        }),
        jsxs('div', {
          style: { display: 'flex', flexWrap: 'wrap', gap: '0.3rem' },
          children: [
            jsx(Badge, { variant: 'outline', size: 'xs', children: `列宽 ${preset.style?.chatWidth || '48rem'}` }),
            jsx(Badge, { variant: 'outline', size: 'xs', children: `圆角 ${(RADIUS_PROFILES[preset.style?.radius] || RADIUS_PROFILES.soft).label}` }),
            preset.style?.surface === 'islands' && jsx(Badge, { variant: 'default', size: 'xs', children: '悬浮岛屿' }),
            preset.style?.bubble === 'pill-right' && jsx(Badge, { variant: 'outline', size: 'xs', children: '右胶囊气泡' }),
            preset.style?.bubble === 'editorial' && jsx(Badge, { variant: 'outline', size: 'xs', children: '左竖线卡片' })
          ]
        }),
        jsxs('div', {
          style: { display: 'flex', gap: '0.4rem', marginTop: '0.15rem' },
          children: [
            jsx(Button, {
              size: 'sm', variant: active ? 'secondary' : 'default', className: 'flex-1',
              onClick: () => ctrl.applyPreset(preset.id, { applyTheme: true, applyNative: true }),
              children: active ? '重新应用' : '一键应用预设'
            }),
            jsx(Button, {
              size: 'sm', variant: 'outline',
              onClick: () => ctrl.applyPreset(preset.id, { applyTheme: false, applyNative: false }),
              children: '仅用版式'
            })
          ]
        })
      ]
    }, preset.id)
  }

  return jsxs('div', {
    style: { display: 'flex', flexDirection: 'column', gap: '1.1rem' },
    children: [
      jsxs('div', {
        className: 'hs-section',
        style: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem' },
        children: [
          jsxs('div', {
            style: { display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' },
            children: [
              jsx('span', { style: { fontSize: '0.78rem', fontWeight: 500 }, children: '明暗模式' }),
              jsx(SegmentedControl, {
                sizing: 'content', value: mode, onChange: val => setMode(val),
                options: [
                  { id: 'system', label: '跟随系统', icon: icons.Monitor },
                  { id: 'light', label: '浅色', icon: icons.Sun },
                  { id: 'dark', label: '深色', icon: icons.Moon }
                ]
              })
            ]
          }),
          jsxs('div', {
            style: { display: 'flex', alignItems: 'center', gap: '0.5rem' },
            children: [
              jsx('span', { style: { fontSize: '0.72rem', color: 'var(--ui-text-tertiary)' }, children: '卡片预览：' }),
              jsx(SegmentedControl, {
                sizing: 'content', value: previewDark ? 'dark' : 'light', onChange: val => setPreviewDark(val === 'dark'),
                options: [
                  { id: 'light', label: '浅色效果' },
                  { id: 'dark', label: '深色效果' }
                ]
              })
            ]
          })
        ]
      }),
      jsxs('div', {
        children: [
          jsxs('div', {
            style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: '0.65rem' },
            children: [
              jsx('h3', { style: { fontSize: '0.86rem', fontWeight: 600, margin: 0 }, children: '精选外观与版式预设' }),
              jsx('span', { style: { fontSize: '0.72rem', color: 'var(--ui-text-tertiary)' }, children: '每套预设均包含双色主题 + 阅读列宽 + 气泡与输入框造型 + 推荐密度（保留已选背景图）' })
            ]
          }),
          jsx('div', { className: 'hs-grid', children: builtin.map(renderCard) })
        ]
      }),
      custom.length > 0 && jsxs('div', {
        children: [
          jsx('h3', { style: { fontSize: '0.86rem', fontWeight: 600, margin: '0 0 0.65rem' }, children: `我的自定义预设 (${custom.length})` }),
          jsx('div', { className: 'hs-grid', children: custom.map(renderCard) })
        ]
      })
    ]
  })
}

function WallpaperTab({ ctrl }) {
  const state = useValue(ctrl.$state)
  const wp = { ...DEFAULT_WALLPAPER, ...(state.style.wallpaper || {}) }
  const [urlInput, setUrlInput] = useState(wp.url || '')
  const [dragOver, setDragOver] = useState(false)
  const fileInputRef = useRef(null)

  useEffect(() => {
    setUrlInput(wp.url || '')
  }, [wp.url])

  const onFiles = files => {
    const file = files && files[0]
    if (file) void ctrl.uploadLocalWallpaper(file)
  }

  return jsxs('div', {
    style: { display: 'flex', flexDirection: 'column', gap: '1rem' },
    children: [
      // Section 1: Upload local image or paste image URL
      jsxs('div', {
        className: 'hs-section',
        children: [
          jsxs('div', {
            className: 'hs-section-title',
            children: [
              jsx('span', { children: '自定义背景图片（本地上传 / 拖拽 / 网络链接）' }),
              wp.mode !== 'none' && jsx(Button, {
                size: 'xs', variant: 'ghost',
                onClick: () => ctrl.updateWallpaper({ mode: 'none' }),
                children: '关闭背景图'
              })
            ]
          }),
          jsx('input', {
            ref: fileInputRef,
            type: 'file',
            accept: 'image/*',
            style: { display: 'none' },
            onChange: e => {
              onFiles(e.target.files)
              e.target.value = ''
            }
          }),
          jsxs('div', {
            className: 'hs-dropzone',
            'data-drag': dragOver ? 'true' : 'false',
            onClick: () => fileInputRef.current?.click(),
            onDragOver: e => { e.preventDefault(); setDragOver(true) },
            onDragLeave: () => setDragOver(false),
            onDrop: e => {
              e.preventDefault()
              setDragOver(false)
              onFiles(e.dataTransfer?.files)
            },
            children: [
              jsx(icons.Upload, { size: 20, style: { color: 'var(--dt-primary)' } }),
              jsx('div', { style: { fontSize: '0.82rem', fontWeight: 500 }, children: '点击选择本地图片，或直接把图片拖到这里' }),
              jsx('div', { style: { fontSize: '0.71rem', color: 'var(--ui-text-tertiary)' }, children: '支持 PNG / JPG / WebP / GIF / AVIF / SVG（最大 25 MB），全分辨率保存在本机 IndexedDB，重启 Hermes 自动恢复' })
            ]
          }),
          state.localWallpapers.length > 0 && jsxs('div', {
            style: { display: 'flex', flexDirection: 'column', gap: '0.45rem' },
            children: [
              jsx('div', { style: { fontSize: '0.74rem', fontWeight: 500, color: 'var(--ui-text-secondary)' }, children: `我的本地壁纸库 (${state.localWallpapers.length}/${MAX_LOCAL_WALLPAPERS})` }),
              jsx('div', {
                className: 'hs-wp-grid',
                children: state.localWallpapers.map(item => {
                  const active = state.enabled && wp.mode === 'local' && wp.localId === item.id
                  return jsxs('div', {
                    className: 'hs-wp-card',
                    'data-active': active ? 'true' : 'false',
                    onClick: () => ctrl.updateWallpaper({ mode: 'local', localId: item.id, localName: item.name }),
                    children: [
                      jsx('div', {
                        className: 'hs-wp-swatch',
                        style: item.thumbUrl
                          ? { backgroundImage: `url("${item.thumbUrl}")` }
                          : { background: 'linear-gradient(135deg, var(--ui-bg-tertiary), var(--ui-bg-secondary))' }
                      }),
                      jsxs('div', {
                        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.25rem' },
                        children: [
                          jsx('span', { style: { fontSize: '0.72rem', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: item.name }),
                          jsx(Button, {
                            size: 'icon-xs', variant: 'ghost', 'aria-label': '删除本地壁纸',
                            onClick: e => { e.stopPropagation(); ctrl.deleteLocalWallpaper(item.id) },
                            children: jsx(icons.Trash2, { size: 11 })
                          })
                        ]
                      })
                    ]
                  }, item.id)
                })
              })
            ]
          }),
          jsx(ListRow, {
            title: '网络图片 URL',
            description: '支持 https:// 图片直链或 data:image/ 编码地址。',
            action: jsxs('div', {
              style: { display: 'flex', gap: '0.4rem', width: '100%' },
              children: [
                jsx(Input, {
                  size: 'sm',
                  placeholder: 'https://example.com/wallpaper.jpg',
                  value: urlInput,
                  onChange: e => setUrlInput(e.target.value)
                }),
                jsx(Button, {
                  size: 'sm',
                  disabled: !sanitizeImageUrl(urlInput),
                  onClick: () => {
                    const safe = sanitizeImageUrl(urlInput)
                    if (!safe) {
                      host.notifyError?.('请输入有效的 https:// 或 http:// 图片链接')
                      return
                    }
                    ctrl.updateWallpaper({ mode: 'url', url: safe })
                    host.notify?.({ kind: 'success', message: '已应用网络背景图片' })
                  },
                  children: '应用'
                })
              ]
            })
          })
        ]
      }),

      // Section 2: Built-in Zero-Network Ambient Wallpapers
      jsxs('div', {
        className: 'hs-section',
        children: [
          jsxs('div', {
            className: 'hs-section-title',
            children: [
              jsx('span', { children: '内置精选氛围背景（离线零请求）' }),
              jsx('span', { className: 'hs-section-sub', children: '搭配「Arc 悬浮岛屿」或低遮罩浓度效果最佳' })
            ]
          }),
          jsx('div', {
            className: 'hs-wp-grid',
            children: [
              jsxs('div', {
                className: 'hs-wp-card',
                'data-active': (!state.enabled || wp.mode === 'none') ? 'true' : 'false',
                onClick: () => ctrl.updateWallpaper({ mode: 'none' }),
                children: [
                  jsx('div', {
                    className: 'hs-wp-swatch',
                    style: { display: 'grid', placeItems: 'center', fontSize: '0.72rem', color: 'var(--ui-text-tertiary)', background: 'var(--ui-bg-tertiary)' },
                    children: '纯色无图'
                  }),
                  jsx('span', { style: { fontSize: '0.74rem', fontWeight: 600 }, children: '关闭背景图' }),
                  jsx('span', { style: { fontSize: '0.67rem', color: 'var(--ui-text-tertiary)' }, children: '使用当前主题纯色画布' })
                ]
              }, 'none'),
              ...BUILTIN_WALLPAPERS.map(item => {
                const active = state.enabled && wp.mode === 'builtin' && wp.builtinId === item.id
                return jsxs('div', {
                  className: 'hs-wp-card',
                  'data-active': active ? 'true' : 'false',
                  onClick: () => ctrl.updateWallpaper({ mode: 'builtin', builtinId: item.id }),
                  children: [
                    jsx('div', { className: 'hs-wp-swatch', style: { background: item.previewBg } }),
                    jsx('span', { style: { fontSize: '0.74rem', fontWeight: 600 }, children: item.name }),
                    jsx('span', { style: { fontSize: '0.67rem', color: 'var(--ui-text-tertiary)' }, children: item.desc })
                  ]
                }, item.id)
              })
            ]
          })
        ]
      }),

      // Section 3: Readability & Blending Controls
      jsxs('div', {
        className: 'hs-section',
        children: [
          jsxs('div', {
            className: 'hs-section-title',
            children: [
              jsx('span', { children: '背景融合与可读性微调' }),
              jsx('span', { className: 'hs-section-sub', children: '实时调节遮罩与模糊，让任意壁纸下文字依然清晰锐利' })
            ]
          }),
          jsx(ListRow, {
            title: '背景覆盖区域',
            description: '「整个窗口」让背景贯穿侧边栏与对话；「仅对话区」保持侧边栏纯色稳重。',
            action: jsx(SegmentedControl, {
              sizing: 'equal',
              value: wp.scope,
              onChange: val => ctrl.updateWallpaper({ scope: val }),
              options: [
                { id: 'window', label: '整个窗口' },
                { id: 'chat', label: '仅对话区' }
              ]
            })
          }),
          jsxs('div', {
            className: 'hs-slider-grid',
            children: [
              jsxs('div', {
                children: [
                  jsx('div', { style: { fontSize: '0.73rem', marginBottom: '0.25rem' }, children: `画布保护遮罩浓度：${wp.veil}%` }),
                  jsx('input', {
                    type: 'range', className: 'hs-range', min: 0, max: 94, step: 1, value: wp.veil,
                    onChange: e => ctrl.updateWallpaper({ veil: Number(e.target.value) })
                  }),
                  jsx('div', { style: { fontSize: '0.66rem', color: 'var(--ui-text-tertiary)' }, children: '越低越通透清晰，越高文字对比度越强' })
                ]
              }),
              jsxs('div', {
                children: [
                  jsx('div', { style: { fontSize: '0.73rem', marginBottom: '0.25rem' }, children: `背景图片不透明度：${wp.opacity}%` }),
                  jsx('input', {
                    type: 'range', className: 'hs-range', min: 10, max: 100, step: 1, value: wp.opacity,
                    onChange: e => ctrl.updateWallpaper({ opacity: Number(e.target.value) })
                  }),
                  jsx('div', { style: { fontSize: '0.66rem', color: 'var(--ui-text-tertiary)' }, children: '与当前主题底色自然融合' })
                ]
              }),
              jsxs('div', {
                children: [
                  jsx('div', { style: { fontSize: '0.73rem', marginBottom: '0.25rem' }, children: `背景高斯模糊：${wp.blur}px` }),
                  jsx('input', {
                    type: 'range', className: 'hs-range', min: 0, max: 28, step: 1, value: wp.blur,
                    onChange: e => ctrl.updateWallpaper({ blur: Number(e.target.value) })
                  }),
                  jsx('div', { style: { fontSize: '0.66rem', color: 'var(--ui-text-tertiary)' }, children: '仅模糊背景层，自动裁切边缘防漏光' })
                ]
              })
            ]
          }),
          jsx(ListRow, {
            title: '图片填充方式',
            action: jsx(SegmentedControl, {
              sizing: 'equal',
              value: wp.fit,
              onChange: val => ctrl.updateWallpaper({ fit: val }),
              options: [
                { id: 'cover', label: '铺满裁切' },
                { id: 'contain', label: '完整显示' },
                { id: 'tile', label: '平铺纹理' }
              ]
            })
          }),
          jsx(ListRow, {
            title: '画面焦点对齐',
            description: '人物 / 插画类壁纸建议选择「顶部优先」避免头部被裁切。',
            action: jsx(SegmentedControl, {
              sizing: 'equal',
              value: wp.position,
              onChange: val => ctrl.updateWallpaper({ position: val }),
              options: [
                { id: 'top', label: '顶部优先' },
                { id: 'center', label: '居中' },
                { id: 'bottom', label: '底部优先' }
              ]
            })
          }),
          jsx(ToggleRow, {
            label: '消息气泡、代码块与输入框磨砂玻璃',
            description: '开启背景图片时自动为前景交互卡片增加柔和毛玻璃背板，提升立体感与清晰度。',
            checked: Boolean(wp.cardFrost),
            onChange: val => ctrl.updateWallpaper({ cardFrost: val })
          })
        ]
      })
    ]
  })
}

function AppearanceTab({ ctrl }) {
  const state = useValue(ctrl.$state)
  const { availableThemes, themeName, setTheme, renderedMode } = useTheme()
  const st = state.style

  const [seeds, setSeeds] = useState(() => state.customPalette || {
    light: { bg: '#FBFBFD', sidebar: '#F3F4F6', card: '#FFFFFF', accent: '#0071E3' },
    dark: { bg: '#151619', sidebar: '#101114', card: '#1D1E22', accent: '#5E9EFF' }
  })
  const [editMode, setEditMode] = useState(renderedMode === 'dark' ? 'dark' : 'light')
  const [accentInput, setAccentInput] = useState(st.accentHex || '')

  const activeSeeds = seeds[editMode] || {}
  const ratio = contrastRatio(activeSeeds.accent || '#0071E3', activeSeeds.sidebar || (editMode === 'dark' ? '#101114' : '#F3F4F6'))

  const setSeedField = (key, val) => {
    setSeeds(prev => ({ ...prev, [editMode]: { ...prev[editMode], [key]: val } }))
  }

  return jsxs('div', {
    style: { display: 'flex', flexDirection: 'column', gap: '1rem' },
    children: [
      jsxs('div', {
        className: 'hs-section',
        children: [
          jsxs('div', {
            className: 'hs-section-title',
            children: [
              jsx('span', { children: '对话与窗口视觉版式' }),
              jsx('span', { className: 'hs-section-sub', children: '实时生效，可与任意原生或 VS Code 主题叠加使用' })
            ]
          }),
          jsx(ToggleRow, {
            label: '启用工坊视觉版式增强',
            description: '开启后应用下方的阅读列宽、圆角、气泡、输入框、背景图与面板卡片样式；关闭可瞬间还原原生样式。',
            checked: state.enabled,
            onChange: val => ctrl.setEnabled(val)
          }),
          jsx(ListRow, {
            title: '对话阅读宽度',
            description: '同时居中约束消息阅读列与底部输入框宽度，大屏下不再铺得过宽。',
            action: jsx(SegmentedControl, {
              sizing: 'content', value: st.chatWidth,
              onChange: val => ctrl.updateStyle({ chatWidth: val }),
              options: CHAT_WIDTH_OPTIONS
            })
          }),
          jsx(ListRow, {
            title: '全局圆角风格',
            description: '调整 Hermes 原生 --radius-scalar，从硬朗终端切换到柔和现代桌面风。',
            action: jsx(SegmentedControl, {
              sizing: 'equal', value: st.radius,
              onChange: val => ctrl.updateStyle({ radius: val }),
              options: [
                { id: 'sharp', label: '锐利' },
                { id: 'crisp', label: '精密' },
                { id: 'soft', label: '柔和' },
                { id: 'round', label: '圆润' }
              ]
            })
          }),
          jsx(ListRow, {
            title: '窗口面板形态',
            description: '「悬浮岛屿」类似 Arc / Zen 浏览器，让每个面板成为独立圆角卡片（配合背景图会透出缝隙光感）。',
            action: jsx(SegmentedControl, {
              sizing: 'content', value: st.surface,
              onChange: val => ctrl.updateStyle({ surface: val }),
              options: [
                { id: 'classic', label: '经典平铺' },
                { id: 'islands', label: '悬浮岛屿' },
                { id: 'borderless', label: '无界极简' },
                { id: 'glass', label: '磨砂通透' }
              ]
            })
          }),
          jsx(ListRow, {
            title: '用户消息气泡样式',
            description: '自定义你的提问在对话流中的视觉呈现。',
            action: jsx(SegmentedControl, {
              sizing: 'content', value: st.bubble,
              onChange: val => ctrl.updateStyle({ bubble: val }),
              options: [
                { id: 'default', label: '原生' },
                { id: 'pill-right', label: '右胶囊' },
                { id: 'card-soft', label: '柔和卡' },
                { id: 'editorial', label: '左竖线' },
                { id: 'minimal', label: '极简' }
              ]
            })
          }),
          jsx(ListRow, {
            title: '底部输入框造型',
            description: '改变输入框圆角、内边距与悬浮阴影层次。',
            action: jsx(SegmentedControl, {
              sizing: 'content', value: st.composer,
              onChange: val => ctrl.updateStyle({ composer: val }),
              options: [
                { id: 'default', label: '原生' },
                { id: 'floating-pill', label: '悬浮胶囊' },
                { id: 'clean-card', label: '干净卡片' },
                { id: 'minimal-bar', label: '紧凑底栏' }
              ]
            })
          }),
          jsx(ListRow, {
            title: '消息间距节奏',
            description: '控制多轮对话、工具块与段落间的垂直留白。',
            action: jsx(SegmentedControl, {
              sizing: 'equal', value: st.spacing,
              onChange: val => ctrl.updateStyle({ spacing: val }),
              options: [
                { id: 'compact', label: '紧凑' },
                { id: 'comfortable', label: '舒适' },
                { id: 'spacious', label: '舒展' }
              ]
            })
          }),
          jsx(ToggleRow, {
            label: '安静边框与精致代码块',
            description: '柔化底部状态栏与边框线条，给代码卡片增加精致微边框。',
            checked: Boolean(st.quietChrome),
            onChange: val => ctrl.updateStyle({ quietChrome: val })
          }),
          jsx(ToggleRow, {
            label: '切换会话平滑淡入',
            description: '使用官方 data-session-switching 契约，切换聊天时消除滚动跳动闪烁。',
            checked: Boolean(st.smoothSwitch),
            onChange: val => ctrl.updateStyle({ smoothSwitch: val })
          })
        ]
      }),
      jsxs('div', {
        className: 'hs-section',
        children: [
          jsxs('div', {
            className: 'hs-section-title',
            children: [
              jsx('span', { children: '底色主题与实时强调色染色 (OKLCH)' }),
              jsx('span', { className: 'hs-section-sub', children: `当前主题：${themeName}` })
            ]
          }),
          jsxs('div', {
            style: { display: 'flex', flexWrap: 'wrap', gap: '0.4rem' },
            children: availableThemes.map(t =>
              jsx(Button, {
                size: 'xs', variant: t.name === themeName ? 'default' : 'outline',
                onClick: () => { setTheme(t.name); haptic?.('tap') },
                children: t.label
              }, t.name)
            )
          }),
          jsx(ListRow, {
            title: '实时强调色覆盖',
            description: '基于 Hermes 内置 OKLCH 引擎重染当前主题所有高亮与选区，自动保障对比度。',
            action: jsxs('div', {
              style: { display: 'flex', flexDirection: 'column', gap: '0.5rem' },
              children: [
                jsx(ColorSwatches, {
                  swatches: ACCENT_SWATCHES,
                  value: st.accentHex || null,
                  clearLabel: '恢复主题自带强调色',
                  onChange: hex => { setAccentInput(hex || ''); ctrl.updateStyle({ accentHex: hex || null }) }
                }),
                jsxs('div', {
                  style: { display: 'flex', gap: '0.4rem', alignItems: 'center' },
                  children: [
                    jsx('input', {
                      type: 'color', className: 'hs-color-input',
                      value: normalizeHex(st.accentHex) || '#0071E3',
                      onChange: e => { setAccentInput(e.target.value); ctrl.updateStyle({ accentHex: e.target.value }) }
                    }),
                    jsx(Input, {
                      size: 'sm', placeholder: '#0071E3', value: accentInput,
                      onChange: e => {
                        const v = e.target.value
                        setAccentInput(v)
                        const hex = normalizeHex(v)
                        if (hex) ctrl.updateStyle({ accentHex: hex })
                      }
                    })
                  ]
                })
              ]
            })
          })
        ]
      }),
      jsxs('div', {
        className: 'hs-section',
        children: [
          jsxs('div', {
            className: 'hs-section-title',
            children: [
              jsx('span', { children: '自定义调色板工坊（注册为原生双色主题）' }),
              jsxs('div', {
                style: { display: 'flex', alignItems: 'center', gap: '0.5rem' },
                children: [
                  ratio !== null && jsx(Badge, { variant: ratio >= 4.5 ? 'success' : 'warn', size: 'xs', children: `强调色对比度 ${ratio.toFixed(1)}:1` }),
                  jsx(SegmentedControl, {
                    sizing: 'content', value: editMode, onChange: setEditMode,
                    options: [{ id: 'light', label: '浅色版' }, { id: 'dark', label: '深色版' }]
                  })
                ]
              })
            ]
          }),
          jsxs('div', {
            className: 'hs-color-grid',
            children: [
              ['bg', '主画布背景'],
              ['sidebar', '侧边栏背景'],
              ['card', '卡片与输入框'],
              ['accent', '品牌强调色']
            ].map(([key, label]) =>
              jsxs('label', {
                className: 'hs-color-field',
                children: [
                  jsx('input', {
                    type: 'color', className: 'hs-color-input',
                    value: normalizeHex(activeSeeds[key]) || '#888888',
                    onChange: e => setSeedField(key, e.target.value)
                  }),
                  jsxs('div', {
                    style: { display: 'flex', flexDirection: 'column', minWidth: 0 },
                    children: [
                      jsx('span', { style: { fontSize: '0.72rem', fontWeight: 500 }, children: label }),
                      jsx('span', { style: { fontSize: '0.68rem', fontFamily: 'var(--dt-font-mono)', color: 'var(--ui-text-tertiary)' }, children: activeSeeds[key] || '' })
                    ]
                  })
                ]
              }, `${editMode}-${key}`)
            )
          }),
          jsxs('div', {
            style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' },
            children: [
              jsx('span', { style: { fontSize: '0.72rem', color: 'var(--ui-text-tertiary)' }, children: '自动通过 OKLCH 推导出全部 25 个界面颜色变量、边框、气泡与标题栏色调。' }),
              jsx(Button, { size: 'sm', onClick: () => ctrl.applyCustomPalette(seeds), children: '生成并应用自定义配色' })
            ]
          })
        ]
      })
    ]
  })
}

function LayoutTab({ ctrl, ctx }) {
  const state = useValue(ctrl.$state)
  const [builderName, setBuilderName] = useState('')
  const [sidebarSide, setSidebarSide] = useState('left')
  const [template, setTemplate] = useState('writer-split')
  const [sidebarW, setSidebarW] = useState(0.9)
  const [chatW, setChatW] = useState(3.4)
  const [toolW, setToolW] = useState(1.25)

  const previewTree = useMemo(
    () => buildCustomLayoutTree({ id: 'preview', sidebarSide, template, sidebarW, chatW, toolW }),
    [sidebarSide, template, sidebarW, chatW, toolW]
  )

  const runPanelAction = (actionId, label) => {
    const res = ctx.runAction?.(actionId)
    haptic?.('tap')
    if (res && !res.ok) host.notifyError?.(`${label}失败：${res.error}`)
  }

  return jsxs('div', {
    style: { display: 'flex', flexDirection: 'column', gap: '1rem' },
    children: [
      jsxs('div', {
        className: 'hs-section',
        children: [
          jsxs('div', {
            className: 'hs-section-title',
            children: [
              jsx('span', { children: '原生分屏布局预设（已注册至 Hermes 布局选择器）' }),
              jsx(Badge, { variant: 'default', children: '按 ⌘⇧\\ 一键切换 / 拖拽分区' })
            ]
          }),
          jsx('p', {
            style: { fontSize: '0.74rem', color: 'var(--ui-text-secondary)', margin: 0, lineHeight: 1.5 },
            children: '以下 6 套工作区布局及你下方新建的自定义布局，均已通过原生 layouts 贡献接口注入 Hermes 布局引擎。按下快捷键 ⌘⇧\\（或 ⌘K 搜索「Toggle layout edit mode」）打开布局编辑栏，即可直接点击卡片切换或在窗口内自由拖拽面板。'
          }),
          jsx('div', {
            className: 'hs-layout-grid',
            children: [
              ...BUILTIN_LAYOUTS.map(l => ({ ...l, builtin: true })),
              ...state.customLayouts.map(l => ({ ...l, builtin: false }))
            ].map(layout =>
              jsxs('div', {
                className: 'hs-layout-card',
                children: [
                  jsx('div', { className: 'hs-thumb', children: jsx(LayoutTreePreview, { node: layout.tree }) }),
                  jsxs('div', {
                    style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.3rem' },
                    children: [
                      jsx('span', { style: { fontSize: '0.76rem', fontWeight: 600 }, children: layout.title }),
                      !layout.builtin && jsx(Button, {
                        size: 'icon-xs', variant: 'ghost', 'aria-label': '删除布局',
                        onClick: () => ctrl.deleteCustomLayout(layout.id),
                        children: jsx(icons.Trash2, { size: 12 })
                      })
                    ]
                  }),
                  jsx('span', { style: { fontSize: '0.68rem', color: 'var(--ui-text-tertiary)', lineHeight: 1.4 }, children: layout.desc })
                ]
              }, layout.id)
            )
          })
        ]
      }),
      jsxs('div', {
        className: 'hs-section',
        children: [
          jsxs('div', {
            className: 'hs-section-title',
            children: [
              jsx('span', { children: '自定义分屏布局生成器' }),
              jsx('span', { className: 'hs-section-sub', children: '实时预览并注册到 ⌘⇧\\ 布局面板' })
            ]
          }),
          jsx('div', {
            style: { height: '5.5rem', display: 'flex', padding: '0.45rem', borderRadius: '0.65rem', border: '1px solid var(--ui-stroke-secondary)', background: 'var(--dt-background)' },
            children: jsx(LayoutTreePreview, { node: previewTree })
          }),
          jsx(ListRow, {
            title: '布局名称',
            description: '将显示在 Hermes 布局编辑器的模板网格中。',
            action: jsx(Input, { size: 'sm', placeholder: '例如：我的大屏研发布局', value: builderName, onChange: e => setBuilderName(e.target.value) })
          }),
          jsx(ListRow, {
            title: '会话侧边栏位置',
            action: jsx(SegmentedControl, {
              sizing: 'equal', value: sidebarSide, onChange: setSidebarSide,
              options: [{ id: 'left', label: '左侧' }, { id: 'right', label: '右侧' }]
            })
          }),
          jsx(ListRow, {
            title: '面板排布结构',
            action: jsx(SegmentedControl, {
              sizing: 'content', value: template, onChange: setTemplate,
              options: [
                { id: 'zen', label: 'Zen 极简' },
                { id: 'writer-split', label: '双栏协作' },
                { id: 'ide-bottom', label: 'IDE 底终端' },
                { id: 'cockpit', label: '三栏座舱' },
                { id: 'bottom-bar', label: '全宽底栏' }
              ]
            })
          }),
          jsxs('div', {
            style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(11rem, 1fr))', gap: '0.8rem' },
            children: [
              jsxs('div', {
                children: [
                  jsx('div', { style: { fontSize: '0.72rem', marginBottom: '0.25rem' }, children: `会话栏权重：${sidebarW.toFixed(2)}` }),
                  jsx('input', { type: 'range', className: 'hs-range', min: 0.5, max: 1.8, step: 0.05, value: sidebarW, onChange: e => setSidebarW(Number(e.target.value)) })
                ]
              }),
              jsxs('div', {
                children: [
                  jsx('div', { style: { fontSize: '0.72rem', marginBottom: '0.25rem' }, children: `主对话权重：${chatW.toFixed(2)}` }),
                  jsx('input', { type: 'range', className: 'hs-range', min: 2.0, max: 5.5, step: 0.1, value: chatW, onChange: e => setChatW(Number(e.target.value)) })
                ]
              }),
              template !== 'zen' && jsxs('div', {
                children: [
                  jsx('div', { style: { fontSize: '0.72rem', marginBottom: '0.25rem' }, children: `工具栏权重：${toolW.toFixed(2)}` }),
                  jsx('input', { type: 'range', className: 'hs-range', min: 0.7, max: 2.4, step: 0.05, value: toolW, onChange: e => setToolW(Number(e.target.value)) })
                ]
              })
            ]
          }),
          jsxs('div', {
            style: { display: 'flex', justifyContent: 'flex-end' },
            children: [
              jsx(Button, {
                size: 'sm', disabled: !builderName.trim(),
                onClick: () => {
                  ctrl.addCustomLayout({
                    title: builderName,
                    desc: `${sidebarSide === 'right' ? '右侧栏' : '左侧栏'} · ${template} (${sidebarW.toFixed(1)}:${chatW.toFixed(1)}:${toolW.toFixed(1)})`,
                    sidebarSide, template, sidebarW, chatW, toolW
                  })
                  setBuilderName('')
                },
                children: '创建并注册该布局'
              })
            ]
          })
        ]
      }),
      jsxs('div', {
        className: 'hs-section',
        children: [
          jsx('div', { className: 'hs-section-title', children: jsx('span', { children: '快捷面板开关（原生窗口动作）' }) }),
          jsxs('div', {
            style: { display: 'flex', flexWrap: 'wrap', gap: '0.5rem' },
            children: [
              jsx(Button, { size: 'sm', variant: 'outline', onClick: () => runPanelAction('view.toggleSidebar', '切换左侧栏'), children: '切换左侧边栏 (⌘B)' }),
              jsx(Button, { size: 'sm', variant: 'outline', onClick: () => runPanelAction('view.toggleRightSidebar', '切换右侧栏'), children: '切换右侧工具栏 (⌘J)' }),
              jsx(Button, { size: 'sm', variant: 'outline', onClick: () => runPanelAction('view.toggleReview', '切换审查面板'), children: '切换代码审查 (⌘G)' }),
              jsx(Button, { size: 'sm', variant: 'outline', onClick: () => runPanelAction('view.toggleStatusbar', '切换状态栏'), children: '显示/隐藏底部状态栏 (⌘⇧S)' }),
              jsx(Button, { size: 'sm', variant: 'outline', onClick: () => runPanelAction('view.showFiles', '打开文件树'), children: '打开文件浏览器' }),
              jsx(Button, { size: 'sm', variant: 'outline', onClick: () => runPanelAction('view.showBrowser', '打开内置浏览器'), children: '打开预览浏览器 (⌘⇧L)' })
            ]
          })
        ]
      }),
      jsxs('div', {
        className: 'hs-section',
        children: [
          jsxs('div', {
            className: 'hs-section-title',
            children: [
              jsx('span', { children: '侧边栏导航精简' }),
              jsx('span', { className: 'hs-section-sub', children: '隐藏不常用入口，保持侧栏干净（「Capabilities」受系统保护始终保留）' })
            ]
          }),
          ...SIDEBAR_HIDEABLE_ROWS.map(row =>
            jsx(ToggleRow, {
              label: `隐藏「${row.label}」`,
              description: row.desc,
              checked: state.sidebarHide.includes(row.id),
              onChange: hidden => ctrl.setSidebarHide(row.id, hidden)
            }, row.id)
          )
        ]
      })
    ]
  })
}

function TypographyTab({ ctrl }) {
  const state = useValue(ctrl.$state)
  const st = state.style

  const [density, setDensity] = useHostSetting('sessionListDensity')
  const [textScale, setTextScale] = useHostSetting('chatTextScale')
  const [tabStrip, setTabStrip] = useHostSetting('tabStripDefault')
  const [backdrop, setBackdrop] = useHostSetting('backdrop.v1')
  const [reasoningCollapsed, setReasoningCollapsed] = useHostSetting('reasoning.collapsedByDefault')

  return jsxs('div', {
    style: { display: 'flex', flexDirection: 'column', gap: '1rem' },
    children: [
      jsxs('div', {
        className: 'hs-section',
        children: [
          jsx('div', { className: 'hs-section-title', children: jsx('span', { children: '字体与排版节奏' }) }),
          jsx(ListRow, {
            title: '界面字体风格',
            description: '切换无衬线、人文、书卷衬线或等宽字体栈（自动保留 Emoji 字体回退）。',
            action: jsx(SegmentedControl, {
              sizing: 'content', value: st.font, onChange: val => ctrl.updateStyle({ font: val }),
              options: [
                { id: 'system', label: '系统原生' },
                { id: 'humanist', label: '温润人文' },
                { id: 'editorial', label: '书卷衬线' },
                { id: 'mono', label: '等宽极客' }
              ]
            })
          }),
          jsx(ListRow, {
            title: '正文行高',
            description: '更宽松的行高能显著提升中文与长篇技术回复的可读性。',
            action: jsx(SegmentedControl, {
              sizing: 'equal', value: st.lineHeight || '1.58', onChange: val => ctrl.updateStyle({ lineHeight: val }),
              options: [
                { id: '1.45', label: '紧凑 1.45' },
                { id: '1.58', label: '舒适 1.58' },
                { id: '1.72', label: '舒展 1.72' }
              ]
            })
          })
        ]
      }),
      jsxs('div', {
        className: 'hs-section',
        children: [
          jsxs('div', {
            className: 'hs-section-title',
            children: [
              jsx('span', { children: 'Hermes 原生界面密度设置' }),
              jsx('span', { className: 'hs-section-sub', children: '直连 host.settings，保存自定义预设时会自动打包' })
            ]
          }),
          jsx(ListRow, {
            title: '对话字号缩放',
            description: '原生聊天文字大小比例（不影响窗口整体缩放）。',
            action: jsx(SegmentedControl, {
              sizing: 'content', value: String(textScale ?? 110), onChange: val => setTextScale(Number(val)),
              options: [90, 100, 110, 125, 150].map(n => ({ id: String(n), label: `${n}%` }))
            })
          }),
          jsx(ListRow, {
            title: '侧边栏会话列表密度',
            description: '紧凑模式可在一屏展示更多历史对话。',
            action: jsx(SegmentedControl, {
              sizing: 'equal', value: density || 'comfortable', onChange: setDensity,
              options: [{ id: 'compact', label: '紧凑' }, { id: 'comfortable', label: '舒适' }, { id: 'detailed', label: '详细' }]
            })
          }),
          jsx(ListRow, {
            title: '面板顶部标签栏显示策略',
            description: '单面板时选择「自动」或「从不」可让窗口界面更加极简清爽。',
            action: jsx(SegmentedControl, {
              sizing: 'equal', value: tabStrip || 'auto', onChange: setTabStrip,
              options: [{ id: 'auto', label: '自动' }, { id: 'always', label: '始终显示' }, { id: 'never', label: '极简隐藏' }]
            })
          }),
          jsx(ToggleRow, {
            label: '默认折叠思考过程',
            description: '让回复正文更干净直接，需要时点击再展开。',
            checked: Boolean(reasoningCollapsed),
            onChange: setReasoningCollapsed
          }),
          jsx(ToggleRow, {
            label: '对话背景动态纹理',
            description: '关闭后背景呈现纯粹干净的纯色画布（开启自定义背景图时建议关闭）。',
            checked: Boolean(backdrop),
            onChange: setBackdrop
          })
        ]
      })
    ]
  })
}

function CustomCssTab({ ctrl }) {
  const state = useValue(ctrl.$state)
  const { themeName } = useTheme()
  const [presetName, setPresetName] = useState('')
  const [presetDesc, setPresetDesc] = useState('')
  const [cssDraft, setCssDraft] = useState(state.style.customCSS || '')
  const [jsonText, setJsonText] = useState('')

  useEffect(() => { setCssDraft(state.style.customCSS || '') }, [state.style.customCSS])

  return jsxs('div', {
    style: { display: 'flex', flexDirection: 'column', gap: '1rem' },
    children: [
      jsxs('div', {
        className: 'hs-section',
        children: [
          jsxs('div', {
            className: 'hs-section-title',
            children: [
              jsx('span', { children: '将当前效果保存为新预设' }),
              jsx('span', { className: 'hs-section-sub', children: '打包当前主题 + 背景图设置 + 版式 + 排版 + 密度 + 自定义 CSS' })
            ]
          }),
          jsxs('div', {
            style: { display: 'grid', gridTemplateColumns: '1fr 1.4fr auto', gap: '0.5rem', alignItems: 'center' },
            children: [
              jsx(Input, { size: 'sm', placeholder: '预设名称（如：深夜写作）', value: presetName, onChange: e => setPresetName(e.target.value) }),
              jsx(Input, { size: 'sm', placeholder: '简短说明（可选）', value: presetDesc, onChange: e => setPresetDesc(e.target.value) }),
              jsx(Button, {
                size: 'sm', disabled: !presetName.trim(),
                onClick: () => {
                  ctrl.saveCustomPreset({ name: presetName, tagline: presetDesc, currentThemeName: themeName })
                  setPresetName('')
                  setPresetDesc('')
                },
                children: '保存预设'
              })
            ]
          })
        ]
      }),
      jsxs('div', {
        className: 'hs-section',
        children: [
          jsxs('div', {
            className: 'hs-section-title',
            children: [
              jsx('span', { children: '高级自定义 CSS' }),
              jsx('span', { className: 'hs-section-sub', children: '注入至独立样式层，随插件热更新与卸载自动清理，不修改 app.asar' })
            ]
          }),
          jsxs('div', {
            style: { display: 'flex', flexWrap: 'wrap', gap: '0.35rem' },
            children: CSS_SNIPPETS.map(snip =>
              jsx(Button, {
                size: 'xs', variant: 'chip',
                onClick: () => {
                  const next = cssDraft.trim() ? `${cssDraft.trim()}\n\n${snip.code}` : snip.code
                  setCssDraft(next)
                  ctrl.updateStyle({ customCSS: next })
                },
                children: `+ ${snip.label}`
              }, snip.label)
            )
          }),
          jsx(Textarea, {
            rows: 7,
            style: { fontFamily: 'var(--dt-font-mono)', fontSize: '0.75rem' },
            placeholder: '/* 在此编写任意 CSS，例如覆盖 --composer-width、--radius-scalar、代码块圆角等 */',
            value: cssDraft,
            onChange: e => setCssDraft(e.target.value)
          }),
          jsxs('div', {
            style: { display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' },
            children: [
              jsx(Button, { size: 'sm', variant: 'ghost', onClick: () => { setCssDraft(''); ctrl.updateStyle({ customCSS: '' }) }, children: '清空 CSS' }),
              jsx(Button, {
                size: 'sm',
                onClick: () => {
                  ctrl.updateStyle({ customCSS: cssDraft })
                  host.notify?.({ kind: 'success', message: '自定义 CSS 已实时生效' })
                },
                children: '应用 CSS'
              })
            ]
          })
        ]
      }),
      jsxs('div', {
        className: 'hs-section',
        children: [
          jsxs('div', {
            className: 'hs-section-title',
            children: [
              jsx('span', { children: '备份、导出与导入配置 (JSON)' }),
              jsxs('div', {
                style: { display: 'flex', gap: '0.4rem' },
                children: [
                  jsx(Button, {
                    size: 'xs', variant: 'outline',
                    onClick: () => {
                      const exported = ctrl.exportJson()
                      setJsonText(exported)
                      writeClipboardText?.(exported)
                      host.notify?.({ kind: 'success', message: '已导出并复制到剪贴板' })
                    },
                    children: '导出并复制'
                  }),
                  jsx(Button, {
                    size: 'xs', variant: 'default', disabled: !jsonText.trim(),
                    onClick: () => {
                      try { ctrl.importJson(jsonText) }
                      catch (err) { host.notifyError?.(`导入失败：${err?.message || err}`) }
                    },
                    children: '导入 JSON'
                  })
                ]
              })
            ]
          }),
          jsx(Textarea, {
            rows: 5,
            style: { fontFamily: 'var(--dt-font-mono)', fontSize: '0.72rem' },
            placeholder: '点击「导出并复制」生成当前全部预设与自定义配置 JSON，或粘贴他人分享的 JSON 后点击「导入 JSON」。',
            value: jsonText,
            onChange: e => setJsonText(e.target.value)
          })
        ]
      })
    ]
  })
}

// ---------------------------------------------------------------------------
// Full Studio Page (/hermes-studio)
// ---------------------------------------------------------------------------

function StudioPage({ ctrl, ctx }) {
  const state = useValue(ctrl.$state)
  const [tab, setTab] = useState('presets')
  const activePreset = ctrl.allPresets(state).find(p => p.id === state.activePresetId)
  const wpActive = state.enabled && state.style?.wallpaper?.mode !== 'none'

  return jsx('div', {
    className: 'hs-page',
    children: jsxs('div', {
      className: 'hs-wrap',
      children: [
        jsxs('header', {
          className: 'hs-header',
          children: [
            jsxs('div', {
              className: 'hs-title-group',
              children: [
                jsx('div', { className: 'hs-logo', children: jsx(icons.Palette, { size: 18 }) }),
                jsxs('div', {
                  children: [
                    jsxs('div', {
                      style: { display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' },
                      children: [
                        jsx('h1', { style: { fontSize: '1.05rem', fontWeight: 600, margin: 0 }, children: 'Hermes 外观与布局工坊' }),
                        jsx(Badge, {
                          variant: state.enabled ? 'success' : 'muted',
                          children: state.enabled ? (activePreset ? activePreset.name : '自定义生效中') : '未启用增强'
                        }),
                        wpActive && jsx(Badge, { variant: 'default', children: '背景图已启用' })
                      ]
                    }),
                    jsx('p', {
                      style: { fontSize: '0.74rem', color: 'var(--ui-text-tertiary)', margin: '0.15rem 0 0' },
                      children: '一键切换整套高颜值桌面外观与分屏预设，支持自定义本地/网络背景图片、配色、列宽、圆角、气泡、面板布局与 CSS。'
                    })
                  ]
                })
              ]
            }),
            jsxs('div', {
              style: { display: 'flex', alignItems: 'center', gap: '0.45rem' },
              children: [
                jsx(Button, {
                  size: 'sm', variant: 'outline',
                  onClick: () => ctrl.setEnabled(!state.enabled),
                  children: state.enabled ? '暂时关闭版式层' : '开启版式层'
                }),
                jsx(Button, { size: 'sm', variant: 'ghost', onClick: () => ctrl.resetAll(), children: '还原 Hermes 默认' })
              ]
            })
          ]
        }),
        jsx(SegmentedControl, {
          sizing: 'content',
          value: tab,
          onChange: setTab,
          options: [
            { id: 'presets', label: '精选预设', icon: icons.Palette },
            { id: 'appearance', label: '外观与版式', icon: icons.SlidersHorizontal },
            { id: 'wallpaper', label: '背景图片', icon: icons.ImageIcon },
            { id: 'layout', label: '分屏与面板', icon: icons.LayoutDashboard },
            { id: 'typography', label: '排版与密度', icon: icons.Settings2 },
            { id: 'custom', label: '保存与 CSS', icon: icons.Layers3 }
          ]
        }),
        tab === 'presets' && jsx(PresetsTab, { ctrl }),
        tab === 'appearance' && jsx(AppearanceTab, { ctrl }),
        tab === 'wallpaper' && jsx(WallpaperTab, { ctrl }),
        tab === 'layout' && jsx(LayoutTab, { ctrl, ctx }),
        tab === 'typography' && jsx(TypographyTab, { ctrl }),
        tab === 'custom' && jsx(CustomCssTab, { ctrl })
      ]
    })
  })
}

// ---------------------------------------------------------------------------
// Statusbar Quick Switcher Popover
// ---------------------------------------------------------------------------

function StatusbarQuickSwitcher({ ctrl, ctx }) {
  const state = useValue(ctrl.$state)
  const { mode, setMode, renderedMode } = useTheme()
  const [open, setOpen] = useState(false)
  const presets = ctrl.allPresets(state)
  const current = presets.find(p => p.id === state.activePresetId)
  const dark = renderedMode === 'dark'
  const wp = state.style?.wallpaper || DEFAULT_WALLPAPER

  return jsxs(Popover, {
    open,
    onOpenChange: setOpen,
    children: [
      jsx(PopoverTrigger, {
        asChild: true,
        children: jsx(Button, {
          variant: 'ghost',
          size: 'micro',
          className: 'gap-1 px-1.5 text-[0.6875rem] text-(--ui-text-secondary) hover:text-foreground',
          'aria-label': '快速切换 Hermes 外观与布局',
          children: jsxs(Fragment, {
            children: [
              jsx(icons.Palette, { size: 12 }),
              jsx('span', { children: state.enabled ? (current?.name || '自定义外观') : '外观工坊' })
            ]
          })
        })
      }),
      jsx(PopoverContent, {
        side: 'top',
        align: 'end',
        className: 'hs-popover',
        children: jsxs(Fragment, {
          children: [
            jsxs('div', {
              style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' },
              children: [
                jsx('span', { style: { fontSize: '0.76rem', fontWeight: 600 }, children: '快速切换外观与布局' }),
                jsx(SegmentedControl, {
                  sizing: 'content', value: mode, onChange: setMode,
                  options: [{ id: 'system', label: '自动' }, { id: 'light', label: '浅色' }, { id: 'dark', label: '深色' }]
                })
              ]
            }),
            jsx('div', {
              className: 'hs-pop-grid',
              children: presets.slice(0, 8).map(p => {
                const pal = getPreviewPalette(p, dark)
                const active = state.enabled && state.activePresetId === p.id
                return jsxs('button', {
                  type: 'button',
                  className: 'hs-pop-preset',
                  'data-active': active ? 'true' : 'false',
                  onClick: () => ctrl.applyPreset(p.id),
                  children: [
                    jsxs('span', {
                      className: 'hs-dot-pair',
                      children: [
                        jsx('span', { className: 'hs-dot', style: { background: pal.background } }),
                        jsx('span', { className: 'hs-dot', style: { background: pal.primary } })
                      ]
                    }),
                    jsx('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }, children: p.name }),
                    active && jsx(icons.Check, { size: 11 })
                  ]
                }, p.id)
              })
            }),
            jsxs('div', {
              style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', paddingTop: '0.2rem', borderTop: '1px solid var(--ui-stroke-tertiary)' },
              children: [
                jsx('span', { style: { fontSize: '0.68rem', color: 'var(--ui-text-tertiary)' }, children: '背景图' }),
                jsx(SegmentedControl, {
                  sizing: 'content',
                  value: wp.mode === 'none' ? 'none' : wp.mode === 'builtin' ? wp.builtinId : 'custom',
                  onChange: val => {
                    if (val === 'none') ctrl.updateWallpaper({ mode: 'none' })
                    else if (val === 'custom') { setOpen(false); host.navigate(ROUTE_PATH) }
                    else ctrl.updateWallpaper({ mode: 'builtin', builtinId: val })
                  },
                  options: [
                    { id: 'none', label: '无' },
                    { id: 'aurora-mist', label: '极光' },
                    { id: 'kyoto-sage', label: '青岚' },
                    { id: 'deep-cosmos', label: '星云' },
                    ...(wp.mode === 'local' || wp.mode === 'url' ? [{ id: 'custom', label: '自定义' }] : [])
                  ]
                })
              ]
            }),
            jsxs('div', {
              style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' },
              children: [
                jsx('span', { style: { fontSize: '0.68rem', color: 'var(--ui-text-tertiary)' }, children: '阅读列宽' }),
                jsx(SegmentedControl, {
                  sizing: 'content', value: state.style.chatWidth, onChange: val => ctrl.updateStyle({ chatWidth: val }),
                  options: [{ id: '42rem', label: '窄' }, { id: '48rem', label: '中' }, { id: '54rem', label: '宽' }, { id: '100%', label: '满' }]
                })
              ]
            }),
            jsxs('div', {
              style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' },
              children: [
                jsx('span', { style: { fontSize: '0.68rem', color: 'var(--ui-text-tertiary)' }, children: '面板形态' }),
                jsx(SegmentedControl, {
                  sizing: 'content', value: state.style.surface, onChange: val => ctrl.updateStyle({ surface: val }),
                  options: [{ id: 'classic', label: '平铺' }, { id: 'islands', label: '悬浮岛' }, { id: 'borderless', label: '无界' }, { id: 'glass', label: '磨砂' }]
                })
              ]
            }),
            jsxs('div', {
              style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', paddingTop: '0.25rem', borderTop: '1px solid var(--ui-stroke-tertiary)' },
              children: [
                jsx(Button, { size: 'xs', variant: 'ghost', onClick: () => { ctx.runAction?.('view.toggleSidebar'); haptic?.('tap') }, children: '侧栏' }),
                jsx(Button, { size: 'xs', variant: 'ghost', onClick: () => { ctx.runAction?.('view.toggleRightSidebar'); haptic?.('tap') }, children: '右栏' }),
                jsx(Button, { size: 'xs', variant: 'ghost', onClick: () => ctrl.resetAll(), children: '还原' }),
                jsx(Button, {
                  size: 'xs', variant: 'default',
                  onClick: () => { setOpen(false); host.navigate(ROUTE_PATH) },
                  children: '打开完整工坊'
                })
              ]
            })
          ]
        })
      })
    ]
  })
}

// ---------------------------------------------------------------------------
// Settings ▸ Appearance Extra Slot
// ---------------------------------------------------------------------------

function AppearanceExtraCard({ ctrl }) {
  const state = useValue(ctrl.$state)
  const presets = ctrl.allPresets(state)

  return jsxs('div', {
    style: {
      marginTop: '1rem', padding: '0.9rem 1rem', borderRadius: '0.75rem',
      border: '1px solid var(--ui-stroke-secondary)',
      background: 'color-mix(in srgb, var(--dt-card) 70%, transparent)',
      display: 'flex', flexDirection: 'column', gap: '0.65rem'
    },
    children: [
      jsxs('div', {
        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' },
        children: [
          jsxs('div', {
            style: { display: 'flex', alignItems: 'center', gap: '0.45rem' },
            children: [
              jsx(icons.Palette, { size: 15 }),
              jsx('span', { style: { fontSize: '0.82rem', fontWeight: 600 }, children: 'Hermes 外观与布局工坊' })
            ]
          }),
          jsx(Button, { size: 'xs', variant: 'default', onClick: () => host.navigate(ROUTE_PATH), children: '打开自定义工坊' })
        ]
      }),
      jsx('div', {
        style: { display: 'flex', flexWrap: 'wrap', gap: '0.4rem' },
        children: presets.map(p =>
          jsx(Button, {
            size: 'xs',
            variant: state.enabled && state.activePresetId === p.id ? 'default' : 'outline',
            onClick: () => ctrl.applyPreset(p.id),
            children: p.name
          }, p.id)
        )
      })
    ]
  })
}

// ---------------------------------------------------------------------------
// Plugin Export
// ---------------------------------------------------------------------------

export default {
  id: ID,
  name: '外观与布局工坊 (Hermes Studio)',
  description: '内置 6 套高颜值主题与布局预设，支持自定义本地/网络背景图片与内置氛围壁纸、实时自定义阅读宽度、圆角、悬浮岛屿面板、气泡造型、自定义配色、分屏布局生成器与 CSS。',
  defaultEnabled: true,

  register(ctx) {
    const ctrl = createController(ctx)
    const openStudio = () => host.navigate(ROUTE_PATH)

    // 1. Register 6 curated dual-mode themes into THEMES_AREA
    ctx.registerMany(
      BUILTIN_PRESETS.map(preset => ({
        id: `theme:${preset.themeName}`,
        area: THEMES_AREA,
        data: preset.theme
      }))
    )

    // 2. Register 6 curated native pane-tree layouts into LAYOUTS_AREA ('layouts')
    ctx.registerMany(
      BUILTIN_LAYOUTS.map(layout => ({
        id: layout.id,
        area: LAYOUTS_AREA,
        title: layout.title,
        order: layout.order,
        data: layout.tree
      }))
    )

    // 3. Register full Studio page + Sidebar Nav + Statusbar quick switcher + Appearance slot
    ctx.registerMany([
      {
        id: 'studio-page',
        area: ROUTES_AREA,
        title: '外观与布局工坊',
        data: { path: ROUTE_PATH },
        render: () => jsx(StudioPage, { ctrl, ctx })
      },
      {
        id: 'studio-nav',
        area: SIDEBAR_NAV_AREA,
        order: 65,
        data: { codicon: 'symbol-color', label: '外观工坊', path: ROUTE_PATH }
      },
      {
        id: 'quick-switcher',
        area: STATUSBAR_AREAS.right,
        order: 25,
        render: () => jsx(StatusbarQuickSwitcher, { ctrl, ctx })
      },
      {
        id: 'appearance-slot',
        area: APPEARANCE_AREAS.extra,
        order: 10,
        render: () => jsx(AppearanceExtraCard, { ctrl })
      }
    ])

    // 4. Register ⌘K Command Palette entries + Keybind (⌘⇧U)
    ctx.registerMany([
      {
        id: 'open-studio-keybind',
        area: KEYBINDS_AREA,
        data: {
          id: `${ID}.open`,
          category: 'view',
          defaults: ['mod+shift+u'],
          label: '打开外观与布局工坊 (Hermes Studio)',
          run: openStudio
        }
      },
      {
        id: 'open-studio-palette',
        area: PALETTE_AREA,
        data: {
          id: `${ID}.open`,
          action: `${ID}.open`,
          icon: icons.Palette,
          label: '打开外观与布局工坊 (Hermes Studio)',
          keywords: ['studio', 'theme', 'layout', 'appearance', 'wallpaper', 'background', '外观', '布局', '主题', '背景', '壁纸'],
          run: openStudio
        }
      },
      ...BUILTIN_PRESETS.map(preset => ({
        id: `palette-preset:${preset.id}`,
        area: PALETTE_AREA,
        data: {
          id: `${ID}.preset.${preset.id}`,
          icon: icons.Palette,
          label: `外观预设：${preset.name}`,
          keywords: ['studio', 'preset', 'theme', 'layout', preset.enName.toLowerCase(), preset.name],
          run: () => ctrl.applyPreset(preset.id)
        }
      })),
      {
        id: 'palette-clear-wallpaper',
        area: PALETTE_AREA,
        data: {
          id: `${ID}.clearWallpaper`,
          icon: icons.ImageIcon,
          label: '外观工坊：关闭自定义背景图片',
          keywords: ['studio', 'wallpaper', 'background', 'clear', '背景', '壁纸', '关闭'],
          run: () => {
            ctrl.updateWallpaper({ mode: 'none' })
            host.notify?.({ kind: 'info', message: '已关闭自定义背景图片' })
          }
        }
      },
      {
        id: 'palette-reset',
        area: PALETTE_AREA,
        data: {
          id: `${ID}.reset`,
          icon: icons.RefreshCw,
          label: '外观工坊：还原 Hermes 默认外观',
          keywords: ['studio', 'reset', 'default', '还原', '默认'],
          run: () => ctrl.resetAll()
        }
      }
    ])

    // 5. Register Settings ▸ Plugins page with sub-pages
    ctx.registerSettingsPage?.({
      id: 'studio',
      title: '外观与布局工坊',
      icon: 'symbol-color',
      order: 20,
      render: () => jsx(PresetsTab, { ctrl }),
      children: [
        { id: 'appearance', title: '外观与版式', render: () => jsx(AppearanceTab, { ctrl }) },
        { id: 'wallpaper', title: '背景图片', render: () => jsx(WallpaperTab, { ctrl }) },
        { id: 'layout', title: '分屏与面板', render: () => jsx(LayoutTab, { ctrl, ctx }) },
        { id: 'typography', title: '排版与密度', render: () => jsx(TypographyTab, { ctrl }) },
        { id: 'custom', title: '保存与 CSS', render: () => jsx(CustomCssTab, { ctrl }) }
      ]
    })
  }
}
