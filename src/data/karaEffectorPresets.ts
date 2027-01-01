import { MacroPreset } from '../types/ass';

export const KARA_EFFECTOR_PRESETS: MacroPreset[] = [
  {
    id: 'ke4-flames-syl2end',
    name: 'Flames syl2end',
    group: 'Kara Effector Demos',
    mode: 'templater',
    description: 'Official Kara Effector 4 flame rise using ke4.time.lo, ke4.tag.oscill & interpolate_color.',
    sourceUrl: '/kara_effector/demos/Flames%20syl2end.ass',
    source: `Comment: 0,0:00:00.00,0:00:00.00,Default,,0,0,0,template noblank loop 24,!retime( "syl2end", 1200 * (j - 1) / (maxj - 1), _G.ke4.time.lo( $si, $syln, 50 ) + 1200 * (1 + (j - 1) / (maxj - 1)) )!{\\an5\\pos($x,!$y - 50 * (j - 1) / (maxj - 1)!)\\bord0\\shad0\\org($x,!$y - 10000!)!_G.ke4.tag.oscill( line.duration, 400, "\\\\fr0.015", "\\\\fr-0.015" )!\\blur!1 + 2.4 * (j - 1) / (maxj - 1)!\\1c!_G.interpolate_color( (j - 1) / (maxj - 1), "&H03BCEB&", "&H0432F5&" )!\\1a!_G.ass_alpha( 90 + 150 * (j - 1) / (maxj - 1) )!\\fscx!100 - 25 * (j - 1) / (maxj - 1)!\\fscy!100 - 25 * (j - 1) / (maxj - 1)!\\fad(0,300)}`,
  },
  {
    id: 'ke4-hattori-cut',
    name: 'Hattori Syl Cut I [HL]',
    group: 'Kara Effector Demos',
    mode: 'templater',
    description: 'Official Kara Effector 4 diagonal split-cut using ke4.shape.centerpos, rotate & polar.',
    sourceUrl: '/kara_effector/demos/Hattori%20Syl%20Cut%20I%20%5BHL%5D.ass',
    source: `Comment: 0,0:00:00.00,0:00:00.00,Default,,0,0,0,code syl,Dxy = 12; theta = _G.Rs( 0, 75, 5 ); slider = function( val, angle ) local Shape = string.format( "m 0 %d l %d %d l %d 0 l 0 0 m 0 %d l %d %d ", val / 2, val, val / 2, val, val, val, val ) return _G.ke4.shape.centerpos( _G.ke4.shape.origin( _G.ke4.shape.rotate( Shape, angle ) ), line.left + syl.center, line.top ) end
Comment: 0,0:00:00.00,0:00:00.00,Default,,0,0,0,template noblank loop 2,!retime( "syl", 0, 300)!{\\an5\\move($x,$y,!$x + _G.ke4.math.polar( theta + 180 * (j - 1), Dxy, "x" )!,!$y + _G.ke4.math.polar( theta + 180 * (j - 1), Dxy, "y" )!)\\clip(!slider( syl.width + 4 * Dxy, theta + 180 * (j - 1) )!)\\fad(0,300)}`,
  },
  {
    id: 'ke4-spark-shine',
    name: 'Spark Shine IV Right [HL]',
    group: 'Kara Effector Demos',
    mode: 'templater',
    description: 'Official Kara Effector 4 rotational shine bursts using interpolate_alpha & \\org tilt.',
    sourceUrl: '/kara_effector/demos/Spark%20Shine%20IV%20Right%20%5BHL%5D.ass',
    source: `Comment: 0,0:00:00.00,0:00:00.00,Default,,0,0,0,code once,angle = 0.24; delay = 300; alpha1 = 100; alpha2 = 230
Comment: 0,0:00:00.00,0:00:00.00,Default,,0,0,0,template noblank loop 12,!retime( "syl", 0, delay)!{\\an5\\pos($x,$y)\\org($x,!$y - 10000!)\\1c&HFFFFFF&\\bord0\\shad0\\blur2.5\\1a!_G.ass_alpha( _G.interpolate_alpha( (j - 1) / (maxj - 1), alpha1, alpha2 ) )!\\t(0,83,\\fr!angle * (j - 1) / (maxj - 1)!)\\t(83,!line.duration!,\\fr0)\\fad(0,!delay!)}`,
  },
  {
    id: 'lua-rainbow-wave',
    name: 'KE4 Rainbow Wave',
    group: 'Lua / KE4 Macros',
    mode: 'lua',
    description: 'Direct Lua macro assigning animated HSV rainbow colors and scale bounce per syllable.',
    source: `-- Koma Lua Macro (Lua 5.4 + Kara Effector 4 + Yutils)
-- Generates colorful wave highlights on every syllable.
local count = 0
for _, ln in ipairs(lines) do
  local total = math.max(1, #ln.syls)
  for i, s in ipairs(ln.syls) do
    local hue = ((i - 1) / total) * 320
    local r, g, b = aegisub.util.HSV_to_RGB(hue, 0.82, 1.0)
    local col = ass_color(r, g, b)
    local dur = math.max(120, s.duration)
    local tags = string.format(
      "{\\\\an5\\\\pos(%.1f,%.1f)\\\\1c%s\\\\3c&H141413&\\\\bord2.5\\\\blur1.2\\\\fscx115\\\\fscy115\\\\t(0,%d,\\\\fscx100\\\\fscy100\\\\blur0)\\\\fad(40,120)}%s",
      s.x, s.y - 10, col, dur, s.text
    )
    emit(tags, {
      start_ms = ln.start_ms + s.start_ms,
      end_ms = ln.start_ms + s.end_ms + 180,
      layer = 3,
      style = ln.style,
      actor = "KE4",
    })
    count = count + 1
  end
end
print("Generated " .. count .. " rainbow wave syllable FX lines.")`,
  },
  {
    id: 'lua-yutils-starburst',
    name: 'Yutils Vector Starburst',
    group: 'Lua / KE4 Macros',
    mode: 'lua',
    description: 'Procedural vector sparkles using ke4.math.polar & Yutils.shape.move.',
    source: `-- Procedural starburst particles using ke4.math.polar + Yutils.shape
local spark = "m 0 -14 b 1 -3 3 -1 14 0 b 3 1 1 3 0 14 b -1 3 -3 1 -14 0 b -3 -1 -1 -3 0 -14"
local palette = { "&H08B3EA&", "&HD84E1D&", "&H2828D6&", "&HFFFFFF&" }
local totalFx = 0

for _, ln in ipairs(lines) do
  for si, s in ipairs(ln.syls) do
    local burst = 5
    for j = 1, burst do
      local angle = (360 / burst) * (j - 1) + R(0, 35)
      local dist = R(34, 86)
      local dx = ke4.math.polar(angle, dist, "x")
      local dy = ke4.math.polar(angle, dist, "y")
      local col = palette[((si + j) % #palette) + 1]
      local scl = math.random(55, 115)
      local t0 = ln.start_ms + s.start_ms
      local dur = math.random(380, 680)
      local shape = Yutils.shape.move(spark, 0, 0)
      local txt = string.format(
        "{\\\\an5\\\\move(%.1f,%.1f,%.1f,%.1f)\\\\p1\\\\bord0\\\\shad0\\\\blur1.2\\\\1c%s\\\\fscx%d\\\\fscy%d\\\\t(0,%d,\\\\fscx10\\\\fscy10\\\\frz%d)\\\\fad(30,220)}%s",
        s.x, s.y, s.x + dx, s.y + dy, col, scl, scl, dur, R(-120, 120), shape
      )
      emit(txt, {
        start_ms = t0,
        end_ms = t0 + dur,
        layer = 4,
        style = ln.style,
        actor = "Yutils",
      })
      totalFx = totalFx + 1
    end
  end
end
print("Emitted " .. totalFx .. " Yutils vector starburst shapes.")`,
  },
  {
    id: 'lua-ke4-oscill-glow',
    name: 'KE4 Oscillating Glow',
    group: 'Lua / KE4 Macros',
    mode: 'lua',
    description: 'Uses ke4.tag.oscill and ke4.time.lo to pulse border glow across every karaoke line.',
    source: `-- KE4 oscillating aura glow behind each karaoke line
local emitted = 0
for _, ln in ipairs(lines) do
  local osc = ke4.tag.oscill(ln.duration, 220, "\\\\blur6\\\\3a&H40&", "\\\\blur2\\\\3a&HAA&")
  local txt = string.format(
    "{\\\\an5\\\\pos(%.1f,%.1f)\\\\bord5\\\\shad0\\\\3c&H08B3EA&\\\\1a&HFF&%s\\\\fad(180,260)}%s",
    ln.x, ln.y, osc, ln.text
  )
  emit(txt, {
    start_ms = ln.start_ms,
    end_ms = ln.end_ms + 220,
    layer = 0,
    style = ln.style,
    actor = "KE4",
  })
  emitted = emitted + 1
end
print("Created " .. emitted .. " ke4.tag.oscill glow layers.")`,
  },
  {
    id: 'lua-custom-starter',
    name: 'Custom Lua Macro',
    group: 'Lua / KE4 Macros',
    mode: 'lua',
    description: 'Blank Lua 5.4 script with ke4, Yutils, meta, styles, lines, and emit().',
    source: `-- Write any Lua 5.4 macro using Kara Effector 4 (ke4) and Yutils.
-- Globals: meta, styles, lines, ke4, Yutils, aegisub, R, Rs, Rd,
--          ass_color, ass_alpha, interpolate_color, emit(text, opts)

print("Canvas:", meta.res_x .. "x" .. meta.res_y, "| Lines:", #lines)
for i, ln in ipairs(lines) do
  print(string.format("#%d %s (%d syls, %dms)", i, ln.text, #ln.syls, ln.duration))
end
`,
  },
];

export interface Ke4ApiEntry {
  category: string;
  sig: string;
  snippet: string;
  desc: string;
}

export const KE4_API_DOCS: Ke4ApiEntry[] = [
  { category: 'time', sig: 'ke4.time.lo(i, max, delay)', snippet: 'ke4.time.lo(i, total, 50)', desc: 'Linear ramp delay out across syllables.' },
  { category: 'time', sig: 'ke4.time.li(i, max, delay)', snippet: 'ke4.time.li(i, total, 50)', desc: 'Linear ramp delay in across syllables.' },
  { category: 'time', sig: 'ke4.time.loop(j, maxj, delay, mode)', snippet: 'ke4.time.loop(j, maxj, 40, 1)', desc: 'Staggered loop timing offset.' },
  { category: 'math', sig: 'ke4.math.polar(angle, radius, axis)', snippet: 'ke4.math.polar(45, 60, "x")', desc: 'Polar offset x/y from angle in degrees.' },
  { category: 'math', sig: 'R(min, max)', snippet: 'R(10, 60)', desc: 'Random integer in [min, max].' },
  { category: 'math', sig: 'Rs(val)', snippet: 'Rs(80)', desc: 'Random sign: +val or -val.' },
  { category: 'math', sig: 'ke4.math.clamp(v, lo, hi)', snippet: 'ke4.math.clamp(v, 0, 255)', desc: 'Clamp numeric value.' },
  { category: 'color', sig: 'interpolate_color(t, c1, c2)', snippet: 'interpolate_color(0.5, "&H03BCEB&", "&H0432F5&")', desc: 'Blend two ASS hex colors.' },
  { category: 'color', sig: 'ass_color(r, g, b)', snippet: 'ass_color(234, 179, 8)', desc: 'Convert RGB 0–255 to &HBBGGRR&.' },
  { category: 'color', sig: 'ass_alpha(a)', snippet: 'ass_alpha(128)', desc: 'Convert alpha 0–255 to &HAA&.' },
  { category: 'color', sig: 'aegisub.util.HSV_to_RGB(h, s, v)', snippet: 'aegisub.util.HSV_to_RGB(180, 0.8, 1)', desc: 'Convert HSV to RGB.' },
  { category: 'tag', sig: 'ke4.tag.oscill(dur, step, t1, t2)', snippet: 'ke4.tag.oscill(1000, 250, "\\\\fr1", "\\\\fr-1")', desc: 'Generate alternating \\t() tag chain.' },
  { category: 'tag', sig: 'ke4.tag.glitter(t1, t2, step)', snippet: 'ke4.tag.glitter(0, 1000, 180)', desc: 'Flicker alpha/scale glitter tags.' },
  { category: 'shape', sig: 'ke4.shape.centerpos(shape, x, y)', snippet: 'ke4.shape.centerpos("m 0 0 l 20 0 l 20 20 l 0 20", 960, 540)', desc: 'Center vector drawing at (x, y).' },
  { category: 'shape', sig: 'ke4.shape.rotate(shape, angle)', snippet: 'ke4.shape.rotate(shape, 45)', desc: 'Rotate ASS vector path by degrees.' },
  { category: 'shape', sig: 'Yutils.shape.move(shape, x, y)', snippet: 'Yutils.shape.move(shape, 10, -20)', desc: 'Translate Yutils vector drawing.' },
  { category: 'shape', sig: 'Yutils.shape.flatten(shape)', snippet: 'Yutils.shape.flatten("m 0 0 b 10 0 10 10 20 10")', desc: 'Convert Bezier curves to line segments.' },
  { category: 'templater', sig: 'retime(mode, addS, addE)', snippet: '!retime("syl", 0, 300)!', desc: 'Karaoke Templater time mode (syl/syl2end/line/pre-line).' },
];
