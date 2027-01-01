import { LuaFactory, LuaEngine } from 'wasmoon';
import wasmoonWasmUrl from 'wasmoon/dist/glue.wasm?url';
import { ASSProject, ASSStyle, DialogueLine, MacroMode, MacroRunResult } from '../types/ass';
import { makeId } from './ass';
import { cssToAssColor } from './color';

interface LoadedLuaRuntime {
  engine: LuaEngine;
  measureCanvas: HTMLCanvasElement;
}

let cachedRuntimePromise: Promise<LoadedLuaRuntime> | null = null;
let cachedLibs: { ke4: string; utils: string; yutils: string } | null = null;

async function fetchKaraEffectorLibs() {
  if (cachedLibs) return cachedLibs;
  const [ke4Res, utilsRes, yutilsRes] = await Promise.all([
    fetch('/kara_effector/effector-auto4.lua'),
    fetch('/kara_effector/utils-auto4.lua'),
    fetch('/kara_effector/Yutils.lua'),
  ]);
  if (!ke4Res.ok || !utilsRes.ok || !yutilsRes.ok) {
    throw new Error('Could not load Kara Effector 4 library files from /kara_effector/');
  }
  const [ke4, utils, yutils] = await Promise.all([
    ke4Res.text(),
    utilsRes.text(),
    yutilsRes.text(),
  ]);
  cachedLibs = { ke4, utils, yutils };
  return cachedLibs;
}

const LUA_SHIMS = `
unpack = unpack or table.unpack
loadstring = loadstring or load
math.atan2 = math.atan2 or math.atan
math.pow = math.pow or function(a, b) return a ^ b end
table.getn = table.getn or function(t) return #t end

package.preload["ffi"] = function()
  return {
    os = "Browser",
    C = {},
    load = function() return nil end,
    cdef = function() end,
    new = function() error("ffi unavailable in browser") end,
    gc = function(x) return x end,
    string = function(x) return tostring(x) end,
    cast = function(_, x) return x end,
  }
end

package.preload["aegisub.util"] = function()
  local u = {}
  function u.copy(t)
    if type(t) ~= "table" then return t end
    local r = {}
    for k, v in pairs(t) do r[k] = v end
    return r
  end
  function u.deep_copy(t)
    if type(t) ~= "table" then return t end
    local r = {}
    for k, v in pairs(t) do r[k] = u.deep_copy(v) end
    return r
  end
  function u.clamp(val, lo, hi)
    if val < lo then return lo end
    if val > hi then return hi end
    return val
  end
  function u.ass_color(r, g, b)
    return string.format(
      "&H%02X%02X%02X&",
      math.floor(u.clamp(b or 0, 0, 255)),
      math.floor(u.clamp(g or 0, 0, 255)),
      math.floor(u.clamp(r or 0, 0, 255))
    )
  end
  function u.ass_alpha(a)
    return string.format("&H%02X&", math.floor(u.clamp(a or 0, 0, 255)))
  end
  function u.extract_color(s)
    local h = tostring(s or "&H00FFFFFF&"):match("&H(%x+)&?") or "FFFFFF"
    if #h == 8 then
      return tonumber(h:sub(7, 8), 16), tonumber(h:sub(5, 6), 16), tonumber(h:sub(3, 4), 16), tonumber(h:sub(1, 2), 16)
    elseif #h == 6 then
      return tonumber(h:sub(5, 6), 16), tonumber(h:sub(3, 4), 16), tonumber(h:sub(1, 2), 16), 0
    end
    return 255, 255, 255, 0
  end
  function u.ass_style_color(r, g, b, a)
    return string.format(
      "&H%02X%02X%02X%02X",
      math.floor(u.clamp(a or 0, 0, 255)),
      math.floor(u.clamp(b or 0, 0, 255)),
      math.floor(u.clamp(g or 0, 0, 255)),
      math.floor(u.clamp(r or 0, 0, 255))
    )
  end
  function u.color_from_style(s) local r, g, b = u.extract_color(s); return r, g, b end
  function u.alpha_from_style(s) local _, _, _, a = u.extract_color(s); return a end
  function u.trim(s) return (tostring(s or ""):gsub("^%s+", ""):gsub("%s+$", "")) end
  function u.headtail(s) return tostring(s or ""):match("^(%S+)%s*(.*)$") end
  function u.words(s) return tostring(s or ""):gmatch("%S+") end
  function u.HSV_to_RGB(h, s, v)
    h = (h % 360) / 60
    local i = math.floor(h)
    local f = h - i
    local p = v * (1 - s)
    local q = v * (1 - s * f)
    local t = v * (1 - s * (1 - f))
    if i == 0 then return v * 255, t * 255, p * 255
    elseif i == 1 then return q * 255, v * 255, p * 255
    elseif i == 2 then return p * 255, v * 255, t * 255
    elseif i == 3 then return p * 255, q * 255, v * 255
    elseif i == 4 then return t * 255, p * 255, v * 255
    else return v * 255, p * 255, q * 255 end
  end
  function u.HSL_to_RGB(h, s, l)
    local c = (1 - math.abs(2 * l - 1)) * s
    local x = c * (1 - math.abs(((h / 60) % 2) - 1))
    local m = l - c / 2
    local r, g, b = 0, 0, 0
    local hp = (h % 360) / 60
    if hp < 1 then r, g, b = c, x, 0
    elseif hp < 2 then r, g, b = x, c, 0
    elseif hp < 3 then r, g, b = 0, c, x
    elseif hp < 4 then r, g, b = 0, x, c
    elseif hp < 5 then r, g, b = x, 0, c
    else r, g, b = c, 0, x end
    return (r + m) * 255, (g + m) * 255, (b + m) * 255
  end
  return u
end

unicode = unicode or {
  len = function(s) return utf8.len(tostring(s or "")) or #tostring(s or "") end,
  char = utf8.char,
  codepoint = utf8.codepoint,
  charpattern = utf8.charpattern,
  chars = function(s) return tostring(s or ""):gmatch(utf8.charpattern) end,
  sub = function(s, i, j)
    s = tostring(s or "")
    local chars = {}
    for ch in s:gmatch(utf8.charpattern) do chars[#chars + 1] = ch end
    local n = #chars
    local a = i or 1
    local b = j or n
    if a < 0 then a = n + a + 1 end
    if b < 0 then b = n + b + 1 end
    if a < 1 then a = 1 end
    if b > n then b = n end
    if a > b then return "" end
    return table.concat(chars, "", a, b)
  end,
  to_upper_case = function(s) return string.upper(tostring(s or "")) end,
  to_lower_case = function(s) return string.lower(tostring(s or "")) end,
}

local _koma_util = require("aegisub.util")
ass_color = ass_color or _koma_util.ass_color
ass_alpha = ass_alpha or _koma_util.ass_alpha
extract_color = extract_color or _koma_util.extract_color
HSV_to_RGB = HSV_to_RGB or _koma_util.HSV_to_RGB
HSL_to_RGB = HSL_to_RGB or _koma_util.HSL_to_RGB
clamp = clamp or _koma_util.clamp

interpolate = interpolate or function(t, a, b)
  return a + (b - a) * t
end

interpolate_color = interpolate_color or function(t, c1, c2)
  local r1, g1, b1 = _koma_util.extract_color(c1)
  local r2, g2, b2 = _koma_util.extract_color(c2)
  local r = r1 + (r2 - r1) * t
  local g = g1 + (g2 - g1) * t
  local b = b1 + (b2 - b1) * t
  return _koma_util.ass_color(r, g, b)
end

interpolate_alpha = interpolate_alpha or function(t, a1, a2)
  local _, _, _, v1 = _koma_util.extract_color(a1)
  local _, _, _, v2 = _koma_util.extract_color(a2)
  return _koma_util.ass_alpha(v1 + (v2 - v1) * t)
end
`;

function measureTextWithCanvas(
  canvas: HTMLCanvasElement,
  fontName: string,
  fontSize: number,
  bold: boolean,
  italic: boolean,
  text: string
): { width: number; height: number; descent: number; extlead: number } {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { width: text.length * fontSize * 0.54, height: fontSize * 1.15, descent: fontSize * 0.22, extlead: 0 };
  }
  ctx.font = `${italic ? 'italic ' : ''}${bold ? '700 ' : '400 '}${Math.max(8, fontSize)}px "${fontName}", "Plus Jakarta Sans", sans-serif`;
  const m = ctx.measureText(text || ' ');
  const width = Math.max(0, m.width);
  const ascent = m.actualBoundingBoxAscent || fontSize * 0.85;
  const descent = m.actualBoundingBoxDescent || fontSize * 0.22;
  return {
    width,
    height: Math.max(fontSize * 0.9, ascent + descent),
    descent,
    extlead: 0,
  };
}

export async function getLuaRuntime(): Promise<LoadedLuaRuntime> {
  if (cachedRuntimePromise) return cachedRuntimePromise;

  cachedRuntimePromise = (async () => {
    const libs = await fetchKaraEffectorLibs();
    const factory = new LuaFactory(wasmoonWasmUrl);
    const engine = await factory.createEngine();
    const measureCanvas = document.createElement('canvas');

    engine.global.set('__koma_src_yutils', libs.yutils);
    engine.global.set('__koma_src_ke4', libs.ke4);
    engine.global.set('__koma_src_utils', libs.utils);
    engine.global.set('__koma_log_cb', (_msg: string) => {});
    engine.global.set('__koma_meta_res', { x: 1920, y: 1080, fps: 30 });
    engine.global.set(
      '__koma_measure_text',
      (fontName: string, fontSize: number, bold: boolean, italic: boolean, text: string) => {
        return measureTextWithCanvas(measureCanvas, fontName, fontSize, bold, italic, text);
      }
    );

    await engine.doString(LUA_SHIMS);
    await engine.doString(`
aegisub = {
  video_size = function()
    return __koma_meta_res.x or 1920, __koma_meta_res.y or 1080
  end,
  ms_from_frame = function(n)
    local fps = __koma_meta_res.fps or 30
    return (n - 1) * (1000 / fps)
  end,
  frame_from_ms = function(ms)
    local fps = __koma_meta_res.fps or 30
    return math.floor(ms * fps / 1000) + 1
  end,
  text_extents = function(style, text)
    local fn = (style and style.fontname) or "Plus Jakarta Sans"
    local fs = (style and style.fontsize) or 68
    local b = style and (style.bold == true or style.bold == -1) or false
    local it = style and (style.italic == true or style.italic == -1) or false
    local m = __koma_measure_text(fn, fs, b, it, tostring(text or ""))
    if m then
      return m.width, m.height, m.descent, m.extlead
    end
    return #(tostring(text or "")) * fs * 0.52, fs * 1.15, fs * 0.22, 0
  end,
  debug = {
    out = function(...)
      local parts = {}
      for i = 1, select("#", ...) do parts[#parts + 1] = tostring(select(i, ...)) end
      __koma_log_cb(table.concat(parts, " "))
    end
  },
  log = function(...)
    local parts = {}
    for i = 1, select("#", ...) do parts[#parts + 1] = tostring(select(i, ...)) end
    __koma_log_cb(table.concat(parts, " "))
  end,
  progress = {
    set = function() end,
    task = function() end,
    is_cancelled = function() return false end,
  },
}

function print(...)
  local parts = {}
  for i = 1, select("#", ...) do parts[#parts + 1] = tostring(select(i, ...)) end
  __koma_log_cb(table.concat(parts, "\\t"))
end
log = print

local yf, yerr = load(__koma_src_yutils, "Yutils.lua")
assert(yf, yerr)
Yutils = yf()
package.preload["Yutils"] = function() return Yutils end

local kf, kerr = load(__koma_src_ke4, "effector-auto4.lua")
assert(kf, kerr)
local km = kf()
if km then ke4 = km end
package.preload["effector-auto4"] = function() return ke4 end

local uf, uerr = load(__koma_src_utils, "utils-auto4.lua")
assert(uf, uerr)
uf()

__koma_src_yutils, __koma_src_ke4, __koma_src_utils = nil, nil, nil
`);

    return { engine, measureCanvas };
  })();

  try {
    return await cachedRuntimePromise;
  } catch (err) {
    cachedRuntimePromise = null;
    throw err;
  }
}

function styleToLuaObj(s: ASSStyle) {
  return {
    name: s.name,
    fontname: s.fontName,
    fontsize: s.fontSize,
    color1: cssToAssColor(s.primaryColor, s.primaryAlpha),
    color2: cssToAssColor(s.secondaryColor, s.secondaryAlpha),
    color3: cssToAssColor(s.outlineColor, s.outlineAlpha),
    color4: cssToAssColor(s.backColor, s.backAlpha),
    bold: s.bold,
    italic: s.italic,
    underline: s.underline,
    strikeout: s.strikeOut,
    scale_x: s.scaleX,
    scale_y: s.scaleY,
    spacing: s.spacing,
    angle: s.angle,
    borderstyle: s.borderStyle,
    outline: s.outline,
    shadow: s.shadow,
    align: s.alignment,
    margin_l: s.marginL,
    margin_r: s.marginR,
    margin_v: s.marginV,
    encoding: s.encoding,
  };
}

function computeLineGeometry(
  canvas: HTMLCanvasElement,
  line: DialogueLine,
  style: ASSStyle,
  playResX: number,
  playResY: number
) {
  const plainText = line.syllables.map((s) => s.text).join('');
  const fullM = measureTextWithCanvas(canvas, style.fontName, style.fontSize, style.bold, style.italic, plainText);
  const ml = line.marginL || style.marginL;
  const mr = line.marginR || style.marginR;
  const mv = line.marginV || style.marginV;

  let left = (playResX - fullM.width) / 2;
  if (line.posX !== undefined) {
    left = line.posX - fullM.width / 2;
  } else if ([1, 4, 7].includes(style.alignment)) {
    left = ml;
  } else if ([3, 6, 9].includes(style.alignment)) {
    left = playResX - mr - fullM.width;
  }

  let top = playResY - mv - fullM.height;
  if (line.posY !== undefined) {
    top = line.posY - fullM.height / 2;
  } else if ([7, 8, 9].includes(style.alignment)) {
    top = mv;
  } else if ([4, 5, 6].includes(style.alignment)) {
    top = (playResY - fullM.height) / 2;
  }

  let cursorX = left;
  let relMs = 0;
  const syls = line.syllables.map((s, idx) => {
    const m = measureTextWithCanvas(canvas, style.fontName, style.fontSize, style.bold, style.italic, s.text);
    const durMs = Math.max(10, s.durationCs * 10);
    const sylObj = {
      i: idx + 1,
      text: s.text,
      text_stripped: s.text,
      width: m.width,
      height: m.height,
      left: cursorX - left,
      center: cursorX - left + m.width / 2,
      right: cursorX - left + m.width,
      x: cursorX + m.width / 2,
      y: top + fullM.height / 2,
      start_ms: relMs,
      start_time: relMs,
      end_ms: relMs + durMs,
      end_time: relMs + durMs,
      mid_time: relMs + durMs / 2,
      duration: durMs,
      kdur: s.durationCs,
      tag: s.mode,
      inline_fx: '',
    };
    cursorX += m.width;
    relMs += durMs;
    return sylObj;
  });

  return {
    id: line.id,
    layer: line.layer,
    style: line.style,
    actor: line.actor,
    effect: line.effect,
    text: plainText,
    text_stripped: plainText,
    start_ms: Math.round(line.start * 1000),
    start_time: Math.round(line.start * 1000),
    end_ms: Math.round(line.end * 1000),
    end_time: Math.round(line.end * 1000),
    duration: Math.max(1, Math.round((line.end - line.start) * 1000)),
    width: fullM.width,
    height: fullM.height,
    descent: fullM.descent,
    left,
    center: left + fullM.width / 2,
    right: left + fullM.width,
    top,
    middle: top + fullM.height / 2,
    bottom: top + fullM.height,
    x: left + fullM.width / 2,
    y: top + fullM.height / 2,
    syln: syls.length,
    syls,
    kara: syls,
  };
}

interface ParsedTemplateRow {
  kind: 'code_once' | 'code_line' | 'code_syl' | 'template_syl' | 'template_line' | 'template_char';
  loopCount: number;
  noblank: boolean;
  notext: boolean;
  layer: number;
  style: string;
  body: string;
}

function parseTemplaterScript(source: string): ParsedTemplateRow[] {
  const rows: ParsedTemplateRow[] = [];
  const lines = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (!trimmed.startsWith('Comment:')) continue;
    const bodyAfterPrefix = trimmed.slice('Comment:'.length).trim();
    const parts: string[] = [];
    let cursor = 0;
    for (let i = 0; i < 9; i++) {
      const idx = bodyAfterPrefix.indexOf(',', cursor);
      if (idx === -1) break;
      parts.push(bodyAfterPrefix.slice(cursor, idx));
      cursor = idx + 1;
    }
    parts.push(bodyAfterPrefix.slice(cursor));
    if (parts.length < 10) continue;

    const layer = parseInt(parts[0], 10) || 0;
    const style = parts[3].trim();
    const eff = parts[8].trim().toLowerCase();
    const text = parts[9];

    if (eff.startsWith('code once')) {
      rows.push({ kind: 'code_once', loopCount: 1, noblank: false, notext: false, layer, style, body: text });
    } else if (eff.startsWith('code line')) {
      rows.push({ kind: 'code_line', loopCount: 1, noblank: false, notext: false, layer, style, body: text });
    } else if (eff.startsWith('code syl')) {
      rows.push({ kind: 'code_syl', loopCount: 1, noblank: false, notext: false, layer, style, body: text });
    } else if (eff.startsWith('template')) {
      const loopMatch = eff.match(/loop\s+(\d+)/);
      const loopCount = loopMatch ? Math.max(1, Math.min(260, parseInt(loopMatch[1], 10))) : 1;
      const noblank = eff.includes('noblank');
      const notext = eff.includes('notext');
      const isChar = /\bchar\b/.test(eff);
      const isLine = eff.includes('pre-line') || /\bline\b/.test(eff);
      rows.push({
        kind: isChar ? 'template_char' : isLine ? 'template_line' : 'template_syl',
        loopCount,
        noblank,
        notext,
        layer,
        style,
        body: text,
      });
    }
  }
  return rows;
}

const TEMPLATER_RUNNER_LUA = `
local function _koma_expand_vars(expr, ctx)
  local out = tostring(expr or "")
  local replacements = {
    ["$si"] = tostring(ctx.si or 1),
    ["$syln"] = tostring(ctx.syln or 1),
    ["$sstart"] = tostring(ctx.sstart or 0),
    ["$send"] = tostring(ctx.send or 0),
    ["$smid"] = tostring(ctx.smid or 0),
    ["$sdur"] = tostring(ctx.sdur or 0),
    ["$lstart"] = tostring(ctx.lstart or 0),
    ["$lend"] = tostring(ctx.lend or 0),
    ["$lmid"] = tostring(ctx.lmid or 0),
    ["$ldur"] = tostring(ctx.ldur or 0),
    ["$start"] = tostring(ctx.start_ms or 0),
    ["$end"] = tostring(ctx.end_ms or 0),
    ["$mid"] = tostring(ctx.mid_ms or 0),
    ["$dur"] = tostring(ctx.dur_ms or 0),
    ["$x"] = string.format("%.2f", ctx.x or 0),
    ["$y"] = string.format("%.2f", ctx.y or 0),
    ["$left"] = string.format("%.2f", ctx.left or 0),
    ["$center"] = string.format("%.2f", ctx.center or 0),
    ["$right"] = string.format("%.2f", ctx.right or 0),
    ["$top"] = string.format("%.2f", ctx.top or 0),
    ["$middle"] = string.format("%.2f", ctx.middle or 0),
    ["$bottom"] = string.format("%.2f", ctx.bottom or 0),
    ["$layer"] = tostring(ctx.layer or 0),
    ["$syl"] = tostring(ctx.syl_text or ""),
    ["$text"] = tostring(ctx.line_text or ""),
    ["$ci"] = tostring(ctx.ci or ctx.si or 1),
    ["$width"] = string.format("%.2f", ctx.width or 0),
    ["$height"] = string.format("%.2f", ctx.height or 0),
  }
  -- Longest keys first to avoid prefix collisions
  local keys = {}
  for k in pairs(replacements) do keys[#keys + 1] = k end
  table.sort(keys, function(a, b) return #a > #b end)
  for _, k in ipairs(keys) do
    local esc = k:gsub("([%$%.])", "%%%1")
    out = out:gsub(esc, replacements[k])
  end
  return out
end

function _koma_run_templater(rows, linesData, stylesData, metaData)
  local emitted = {}
  meta = metaData
  styles = stylesData
  local recall = {}
  _G.recall = recall

  local current_out = nil
  function retime(mode, add_start, add_end)
    if not current_out then return "" end
    local aS = tonumber(add_start) or 0
    local aE = tonumber(add_end) or 0
    local l = current_out._line
    local s = current_out._syl
    local m = tostring(mode or "syl"):lower()
    if m == "syl" and s then
      current_out.start_ms = l.start_ms + s.start_ms + aS
      current_out.end_ms = l.start_ms + s.end_ms + aE
    elseif m == "syl2end" and s then
      current_out.start_ms = l.start_ms + s.start_ms + aS
      current_out.end_ms = l.end_ms + aE
    elseif m == "start2syl" and s then
      current_out.start_ms = l.start_ms + aS
      current_out.end_ms = l.start_ms + s.start_ms + aE
    elseif m == "presyl" and s then
      current_out.start_ms = l.start_ms + s.start_ms + aS
      current_out.end_ms = l.start_ms + s.start_ms + aE
    elseif m == "postsyl" and s then
      current_out.start_ms = l.start_ms + s.end_ms + aS
      current_out.end_ms = l.start_ms + s.end_ms + aE
    elseif m == "line" then
      current_out.start_ms = l.start_ms + aS
      current_out.end_ms = l.end_ms + aE
    elseif m == "preline" or m == "pre-line" then
      current_out.start_ms = l.start_ms + aS
      current_out.end_ms = l.start_ms + aE
    elseif m == "postline" or m == "post-line" then
      current_out.start_ms = l.end_ms + aS
      current_out.end_ms = l.end_ms + aE
    end
    return ""
  end

  function relayer(n)
    if current_out then current_out.layer = tonumber(n) or current_out.layer end
    return ""
  end

  function maxloop(n)
    local lim = math.min(260, math.max(1, math.floor(tonumber(n) or 1)))
    if current_out then current_out._maxloop = lim end
    _G.maxj = lim
    return ""
  end

  local function eval_template_body(tpl, ctx, out_rec)
    current_out = out_rec
    -- Replace !...! expressions after expanding $vars inside them
    local rendered = tpl:gsub("!(.-)!", function(expr)
      local expanded = _koma_expand_vars(expr, ctx)
      local fn, err = load("return (" .. expanded .. ")", "template_expr")
      if not fn then
        error("Template expr error [" .. expanded .. "]: " .. tostring(err), 0)
      end
      local res = fn()
      if res == nil then return "" end
      return tostring(res)
    end)
    rendered = _koma_expand_vars(rendered, ctx)
    return rendered
  end

  -- 1. code once
  for _, r in ipairs(rows) do
    if r.kind == "code_once" then
      local fn, err = load(r.body, "code_once")
      if not fn then error("code once syntax error: " .. tostring(err), 0) end
      fn()
    end
  end

  -- 2. iterate lines
  for li = 1, #linesData do
    local ln = linesData[li]
    orgline = ln
    line = ln
    local st = stylesData[ln.style]
    line.styleref = st

    for _, r in ipairs(rows) do
      if r.kind == "code_line" then
        local fn, err = load(r.body, "code_line")
        if not fn then error("code line syntax error: " .. tostring(err), 0) end
        fn()
      end
    end

    -- template line
    for _, r in ipairs(rows) do
      if r.kind == "template_line" then
        local jj = 1
        local total_loops = r.loopCount
        while jj <= total_loops do
          j = jj
          maxj = total_loops
          _G.j = jj
          _G.maxj = total_loops
          local out_rec = {
            _line = ln,
            _syl = nil,
            start_ms = ln.start_ms,
            end_ms = ln.end_ms,
            layer = math.max(1, r.layer + 1),
            style = ln.style,
            actor = "KE4",
          }
          local ctx = {
            si = 1, syln = math.max(1, ln.syln),
            lstart = ln.start_ms, lend = ln.end_ms, lmid = ln.start_ms + ln.duration / 2, ldur = ln.duration,
            start_ms = ln.start_ms, end_ms = ln.end_ms, mid_ms = ln.start_ms + ln.duration / 2, dur_ms = ln.duration,
            x = ln.x, y = ln.y, left = ln.left, center = ln.center, right = ln.right,
            top = ln.top, middle = ln.middle, bottom = ln.bottom,
            width = ln.width, height = ln.height,
            layer = out_rec.layer, line_text = ln.text, syl_text = ln.text,
          }
          local tags = eval_template_body(r.body, ctx, out_rec)
          if out_rec._maxloop and out_rec._maxloop > total_loops then
            total_loops = out_rec._maxloop
          end
          if out_rec.end_ms > out_rec.start_ms then
            emitted[#emitted + 1] = {
              layer = out_rec.layer,
              start_ms = out_rec.start_ms,
              end_ms = out_rec.end_ms,
              style = out_rec.style,
              actor = "KE4",
              text = r.notext and tags or (tags .. ln.text),
            }
          end
          jj = jj + 1
        end
      end
    end

    -- syllables & chars
    for si_idx = 1, #ln.syls do
      local sy = ln.syls[si_idx]
      syl = sy
      _G.syl = sy
      local is_blank = (sy.text:gsub("%s+", "") == "")
      for _, r in ipairs(rows) do
        if r.kind == "code_syl" and not is_blank then
          local fn, err = load(r.body, "code_syl")
          if not fn then error("code syl syntax error: " .. tostring(err), 0) end
          fn()
        end
      end

      for _, r in ipairs(rows) do
        if r.kind == "template_syl" and not (r.noblank and is_blank) then
          local jj = 1
          local total_loops = r.loopCount
          while jj <= total_loops do
            j = jj
            maxj = total_loops
            _G.j = jj
            _G.maxj = total_loops
            local out_rec = {
              _line = ln,
              _syl = sy,
              start_ms = ln.start_ms + sy.start_ms,
              end_ms = ln.start_ms + sy.end_ms,
              layer = math.max(1, r.layer + 1),
              style = ln.style,
              actor = "KE4",
            }
            local ctx = {
              si = si_idx, syln = math.max(1, ln.syln),
              sstart = sy.start_ms, send = sy.end_ms, smid = sy.mid_time, sdur = sy.duration,
              lstart = ln.start_ms, lend = ln.end_ms, lmid = ln.start_ms + ln.duration / 2, ldur = ln.duration,
              start_ms = ln.start_ms + sy.start_ms, end_ms = ln.start_ms + sy.end_ms,
              mid_ms = ln.start_ms + sy.mid_time, dur_ms = sy.duration,
              x = sy.x, y = sy.y,
              left = ln.left + sy.left, center = ln.left + sy.center, right = ln.left + sy.right,
              top = ln.top, middle = ln.middle, bottom = ln.bottom,
              width = sy.width, height = sy.height,
              layer = out_rec.layer, line_text = ln.text, syl_text = sy.text,
            }
            local tags = eval_template_body(r.body, ctx, out_rec)
            if out_rec._maxloop and out_rec._maxloop > total_loops then
              total_loops = out_rec._maxloop
            end
            if out_rec.end_ms > out_rec.start_ms then
              emitted[#emitted + 1] = {
                layer = out_rec.layer,
                start_ms = out_rec.start_ms,
                end_ms = out_rec.end_ms,
                style = out_rec.style,
                actor = "KE4",
                text = r.notext and tags or (tags .. sy.text),
              }
            end
            jj = jj + 1
          end
        elseif r.kind == "template_char" then
          local chars = {}
          for ch in sy.text:gmatch(utf8.charpattern) do chars[#chars + 1] = ch end
          local char_count = math.max(1, #chars)
          local cw = (sy.width or 0) / char_count
          for ci_idx, ch in ipairs(chars) do
            local ch_blank = (ch:gsub("%s+", "") == "")
            if not (r.noblank and ch_blank) then
              local ch_left = ln.left + sy.left + (ci_idx - 1) * cw
              local ch_obj = {
                i = ci_idx, text = ch, text_stripped = ch,
                width = cw, height = sy.height,
                left = sy.left + (ci_idx - 1) * cw,
                center = sy.left + (ci_idx - 0.5) * cw,
                right = sy.left + ci_idx * cw,
                x = ch_left + cw / 2, y = sy.y,
                start_ms = sy.start_ms, end_ms = sy.end_ms,
                duration = sy.duration, mid_time = sy.mid_time,
              }
              syl = ch_obj
              _G.syl = ch_obj
              local jj = 1
              local total_loops = r.loopCount
              while jj <= total_loops do
                j = jj
                maxj = total_loops
                _G.j = jj
                _G.maxj = total_loops
                local out_rec = {
                  _line = ln,
                  _syl = ch_obj,
                  start_ms = ln.start_ms + sy.start_ms,
                  end_ms = ln.start_ms + sy.end_ms,
                  layer = math.max(1, r.layer + 1),
                  style = ln.style,
                  actor = "KE4",
                }
                local ctx = {
                  si = si_idx, ci = ci_idx, syln = math.max(1, ln.syln),
                  sstart = sy.start_ms, send = sy.end_ms, smid = sy.mid_time, sdur = sy.duration,
                  lstart = ln.start_ms, lend = ln.end_ms, lmid = ln.start_ms + ln.duration / 2, ldur = ln.duration,
                  start_ms = ln.start_ms + sy.start_ms, end_ms = ln.start_ms + sy.end_ms,
                  mid_ms = ln.start_ms + sy.mid_time, dur_ms = sy.duration,
                  x = ch_obj.x, y = ch_obj.y,
                  left = ch_left, center = ch_left + cw / 2, right = ch_left + cw,
                  top = ln.top, middle = ln.middle, bottom = ln.bottom,
                  width = cw, height = sy.height,
                  layer = out_rec.layer, line_text = ln.text, syl_text = ch,
                }
                local tags = eval_template_body(r.body, ctx, out_rec)
                if out_rec._maxloop and out_rec._maxloop > total_loops then
                  total_loops = out_rec._maxloop
                end
                if out_rec.end_ms > out_rec.start_ms then
                  emitted[#emitted + 1] = {
                    layer = out_rec.layer,
                    start_ms = out_rec.start_ms,
                    end_ms = out_rec.end_ms,
                    style = out_rec.style,
                    actor = "KE4",
                    text = r.notext and tags or (tags .. ch),
                  }
                end
                jj = jj + 1
              end
            end
          end
          syl = sy
          _G.syl = sy
        end
      end
    end
  end

  return emitted
end
`;

export function detectMacroMode(source: string): MacroMode {
  const lines = source.split('\n');
  for (const l of lines) {
    const t = l.trim();
    if (t.startsWith('Comment:') && (/\btemplate\b/i.test(t) || /\bcode\s+(once|line|syl)\b/i.test(t))) {
      return 'templater';
    }
  }
  return 'lua';
}

export async function runLuaMacro(params: {
  source: string;
  mode: MacroMode;
  project: ASSProject;
  targetLines: DialogueLine[];
  fps?: number;
}): Promise<MacroRunResult> {
  const t0 = performance.now();
  const logs: string[] = [];
  const { source, mode, project, targetLines, fps = 30 } = params;

  try {
    const { engine, measureCanvas } = await getLuaRuntime();
    const resX = project.scriptInfo.playResX || 1920;
    const resY = project.scriptInfo.playResY || 1080;

    engine.global.set('__koma_log_cb', (msg: string) => {
      if (logs.length < 150) logs.push(String(msg));
    });
    engine.global.set('__koma_meta_res', { x: resX, y: resY, fps });

    const styleMap = new Map(project.styles.map((s) => [s.name, s]));
    const luaStyles: Record<string, ReturnType<typeof styleToLuaObj>> = {};
    for (const s of project.styles) {
      luaStyles[s.name] = styleToLuaObj(s);
    }

    const fallbackStyle = project.styles[0];
    const luaLines = targetLines.map((ln) => {
      const st = styleMap.get(ln.style) ?? fallbackStyle;
      return computeLineGeometry(measureCanvas, ln, st, resX, resY);
    });

    const emittedRaw: Array<{
      layer?: number;
      start_ms?: number;
      end_ms?: number;
      style?: string;
      actor?: string;
      text?: string;
    }> = [];

    engine.global.set('__koma_collect_emit', (text: string, opts?: Record<string, unknown>) => {
      if (emittedRaw.length >= 2000) return;
      emittedRaw.push({
        text: String(text ?? ''),
        layer: typeof opts?.layer === 'number' ? opts.layer : 2,
        start_ms: typeof opts?.start_ms === 'number' ? opts.start_ms : 0,
        end_ms: typeof opts?.end_ms === 'number' ? opts.end_ms : 1000,
        style: typeof opts?.style === 'string' ? opts.style : fallbackStyle?.name || 'Default',
        actor: typeof opts?.actor === 'string' ? opts.actor : 'KE4',
      });
    });

    if (mode === 'templater') {
      const rows = parseTemplaterScript(source);
      if (rows.length === 0) {
        return {
          ok: false,
          mode,
          events: [],
          logs,
          durationMs: Math.round(performance.now() - t0),
          error: 'No Karaoke Templater Comment: rows found (expected "code once", "code syl", or "template ...").',
        };
      }
      engine.global.set('__koma_rows', rows);
      engine.global.set('__koma_lines', luaLines);
      engine.global.set('__koma_styles', luaStyles);
      engine.global.set('__koma_meta', {
        title: project.scriptInfo.title,
        res_x: resX,
        res_y: resY,
        fps,
      });

      await engine.doString(TEMPLATER_RUNNER_LUA);
      await engine.doString(`
        local _res = _koma_run_templater(__koma_rows, __koma_lines, __koma_styles, __koma_meta)
        for i = 1, #_res do
          local r = _res[i]
          __koma_collect_emit(r.text, {
            layer = r.layer,
            start_ms = r.start_ms,
            end_ms = r.end_ms,
            style = r.style,
            actor = r.actor,
          })
        end
        __koma_rows, __koma_lines, __koma_styles, __koma_meta = nil, nil, nil, nil
      `);
      logs.unshift(`Ran ${rows.length} Kara Effector template row(s) across ${luaLines.length} dialog line(s).`);
    } else {
      engine.global.set('__koma_lines', luaLines);
      engine.global.set('__koma_styles', luaStyles);
      engine.global.set('__koma_meta', {
        title: project.scriptInfo.title,
        res_x: resX,
        res_y: resY,
        fps,
      });
      engine.global.set('__koma_user_script', source);

      await engine.doString(`
        lines = __koma_lines
        styles = __koma_styles
        meta = __koma_meta
        emit = function(text, opts)
          __koma_collect_emit(tostring(text or ""), opts or {})
        end
        add_line = emit
        local fn, serr = load(__koma_user_script, "macro.lua")
        if not fn then error(tostring(serr), 0) end
        fn()
        __koma_lines, __koma_styles, __koma_meta, __koma_user_script = nil, nil, nil, nil
      `);
    }

    const events: DialogueLine[] = emittedRaw
      .filter((r) => typeof r.text === 'string' && r.text.length > 0 && (r.end_ms ?? 0) > (r.start_ms ?? 0))
      .map((r) => ({
        id: makeId('ke4'),
        layer: Math.max(0, Math.round(r.layer ?? 2)),
        start: Math.max(0, (r.start_ms ?? 0) / 1000),
        end: Math.max(0.05, (r.end_ms ?? 1000) / 1000),
        style: r.style || fallbackStyle?.name || 'Default',
        actor: r.actor || 'KE4',
        effect: 'ke4-fx',
        marginL: 0,
        marginR: 0,
        marginV: 0,
        syllables: [],
        isParticle: true,
        rawText: r.text,
      }));

    return {
      ok: true,
      mode,
      events,
      logs,
      durationMs: Math.round(performance.now() - t0),
    };
  } catch (err) {
    return {
      ok: false,
      mode,
      events: [],
      logs,
      durationMs: Math.round(performance.now() - t0),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
