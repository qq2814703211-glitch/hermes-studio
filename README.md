# Hermes Studio — 外观与布局工坊

A zero-build, native **Hermes Desktop** plugin (`@hermes/plugin-sdk`) that transforms Hermes Desktop's visual style, workspace pane layout, and custom wallpapers — with curated presets and a live visual customizer.

面向 **Hermes Desktop** 的免编译原生外观与布局插件：内置多套高颜值预设、自定义本地/网络背景图片、原生分屏布局预设与可视化定制工坊，不修改 `app.asar`，随 Hermes 更新持久保留。

---

## Features / 核心特性

### 1. 6 Curated Appearance & Layout Presets / 6 套精选外观与版式预设
Each preset ships a full dual-mode (Light + Dark) `DesktopTheme` + terminal ANSI palette + centered reading column + corner radius + bubble & composer styling + native density defaults:

| Preset / 预设 | Style / 风格 | Highlights / 特点 |
|---|---|---|
| **Apple 原生极简** (`studio-apple-clean`) | macOS Native Clean | 48rem centered column, soft corners, right-aligned pill bubbles, floating pill composer |
| **Claude 温润书卷** (`studio-claude-editorial`) | Warm Paper Editorial | Warm alabaster/espresso palette, spacious 1.72 line height, soft parchment cards |
| **Linear 精密工作台** (`studio-linear-precision`) | Crisp Monochrome + Indigo | 1px hairlines, left-accent user prompt cards, compact high-signal density |
| **Arc 悬浮岛屿** (`studio-arc-islands`) | Floating Island Cards | Rounded floating pane islands over tinted canvas or custom wallpaper |
| **森境护眼禅意** (`studio-nord-zen`) | Low-Glare Forest Zen | Calm sage-slate palette, narrow 42rem focus column, minimal chrome |
| **东京夜霓工程台** (`studio-tokyo-workbench`) | Tokyo Night Pro IDE | Wide 66rem code column, Tokyo Night palette & terminal colors, compact bar |

### 2. Custom Background Images & Wallpapers / 自定义背景图片
- **Local Image Upload & Drag-and-Drop**: PNG / JPG / WebP / GIF / AVIF / SVG (up to 25 MB), stored full-resolution in local **IndexedDB** with a personal wallpaper library (up to 8 saved wallpapers) that restores automatically across restarts.
- **Image URL**: Paste any `https://` image link or `data:image/` URI.
- **6 Built-in Offline Ambient Wallpapers**: Aurora Mist (`极光云雾`), Warm Dusk (`暖霞晨光`), Deep Cosmos (`深空星云`), Kyoto Sage (`京都青岚`), Liquid Prism (`流光棱镜`), Blueprint Grid (`精密网格`) — zero external network requests.
- **Fine Blending & Readability Controls**:
  - Coverage scope: **Whole Window** (`window`) or **Chat Area Only** (`chat`)
  - Readability Veil slider (`0%–94%`), Image Opacity (`10%–100%`), Gaussian Blur (`0–28px`, edge-safe auto-scale)
  - Image Fit (`cover` / `contain` / `tile`), Focal Alignment (`top` / `center` / `bottom`)
  - Frosted Glass toggle for composer, user bubbles, and code cards

### 3. Native Pane-Tree Layout Presets + Custom Layout Builder / 原生分屏布局与生成器
- Registers **6 curated pane-tree layouts** (`Zen`, `Right Sidebar`, `Writer Split`, `IDE Bottom Terminal`, `Cockpit`, `Widescreen Quad`) directly into Hermes Desktop's native `layouts` contribution registry.
- Includes a visual **Custom Pane-Tree Layout Builder** (sidebar side, arrangement template, column weight ratios) that registers your custom layouts live into Hermes's native Layout Picker (`⌘⇧\`).

### 4. Full Live Customizer Studio / 实时自定义工坊
- Reading column width (`42rem` / `48rem` / `54rem` / `66rem` / `100%`)
- Global corner radius (`--radius-scalar`: Sharp / Crisp / Soft / Round)
- Window surface style (Classic / Floating Islands / Borderless / Glass)
- 5 user bubble styles & 4 composer styles
- Live OKLCH accent retinting + dual-mode Custom Palette Builder with WCAG contrast readout
- Typography stacks, line height, and native `host.settings` controls (`chatTextScale`, `sessionListDensity`, `tabStripDefault`, `backdrop.v1`, `reasoning.collapsedByDefault`)
- Sidebar navigation hygiene (`SIDEBAR_NAV_PREFS_AREA`) and quick panel action buttons (`ctx.runAction`)
- Freeform Custom CSS editor, Save Current as Custom Preset, JSON Export / Import, and 1-Click Reset

---

## Installation / 安装方式

### Method 1: Install directly in Hermes Desktop (Recommended)
1. Open **Capabilities → Plugins** in Hermes Desktop.
2. Click **Install from GitHub / URL** and paste:
   ```
   https://github.com/qq2814703211-glitch/hermes-studio
   ```
3. Confirm installation — Hermes clones `plugin.js` into `~/.hermes/desktop-plugins/hermes-studio/` and loads it automatically.

### Method 2: Manual Drop-in (Zero Build)
```bash
mkdir -p ~/.hermes/desktop-plugins/hermes-studio
curl -fsSL https://raw.githubusercontent.com/qq2814703211-glitch/hermes-studio/main/plugin.js \
  -o ~/.hermes/desktop-plugins/hermes-studio/plugin.js
```
Then wait a couple seconds for auto-reload, or press `⌘K` → **Reload desktop plugins**.

---

## Usage / 使用入口

- **Sidebar Navigation**: Click **外观工坊**
- **Keyboard Shortcut**: Press **`⌘⇧U`** (rebindable in Settings → Keyboard Shortcuts)
- **Status Bar Quick Switcher**: Click **外观工坊** in the bottom-right status bar
- **Command Palette**: Press **`⌘K`** and search `外观` / `studio` / preset names
- **Native Pane Layouts**: Press **`⌘⇧\`** to open Hermes's Layout Edit Mode and click any `Studio ·` or `★` card
- **Settings**: Also embedded under **Settings → Appearance** and **Settings → Plugins → 外观与布局工坊**

---

## Architecture & Security Disclosure

- Pure single-file ESM (`plugin.js`) importing only `@hermes/plugin-sdk`, `react`, and `react/jsx-runtime`.
- No build step, no `eval`, no `new Function`, no `MutationObserver`, no `app.asar` patching, no telemetry, and no outbound network requests (except any `https://` background image URL explicitly entered by the user).
- Settings persist locally in `ctx.storage` (`hermes.plugin.hermes-studio.studio.v1`); local uploaded wallpaper blobs persist locally in browser IndexedDB (`hermes-studio-assets`).
- Disabling or removing the plugin cleanly tears down all `<style>` elements, Object URLs, accent overrides, themes, layouts, and sidebar preferences via `ctx.onDispose`.

## License

MIT
