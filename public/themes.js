/* themes.js — seven themes, each generated from a small seed so that every
   derived colour (washes, borders, label inks) is computed to meet contrast
   rather than hand-picked and hoped for. Works in the browser and in Node. */
(function(root){
'use strict';

/* ——— colour maths ——— */
function hex2rgb(h){ h = h.replace('#',''); return [0,2,4].map(function(i){ return parseInt(h.substr(i,2),16); }); }
function rgb2hex(c){ return '#' + c.map(function(v){
  return Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0'); }).join('').toUpperCase(); }
function mix(a,b,t){ var x=hex2rgb(a), y=hex2rgb(b);
  return rgb2hex([0,1,2].map(function(i){ return x[i] + (y[i]-x[i])*t; })); }
function lum(h){ var c = hex2rgb(h).map(function(v){ v/=255;
  return v<=.03928 ? v/12.92 : Math.pow((v+.055)/1.055, 2.4); });
  return .2126*c[0] + .7152*c[1] + .0722*c[2]; }
function ratio(a,b){ var x=lum(a), y=lum(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); }
/* the better of black or white over this colour */
function onTop(bg){ return ratio('#FFFFFF',bg) >= ratio('#0B0D12',bg) ? '#FFFFFF' : '#0B0D12'; }
/* push a hue toward ink or paper until it is legible on the given background */
function legible(colour, bg, want){
  want = want || 4.5;
  var target = lum(bg) > .3 ? '#000000' : '#FFFFFF';
  for (var t = 0; t <= 1.001; t += .04){
    var c = mix(colour, target, t);
    if (ratio(c, bg) >= want) return c;
  }
  return target;
}

var SANS  = "system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',sans-serif";
var SERIF = "Georgia,'Iowan Old Style','Palatino Linotype','Book Antiqua',serif";
var MONO  = "ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,monospace";

/* Each mode seed: canvas, raised surface, inset surface, three inks, a line,
   an accent, and the three semantic hues. Everything else is derived. */
var THEMES = {
  porcelain: {
    name:'Porcelain & Ink', blurb:'Cool and modern. The default.',
    fonts:{ display:SANS, body:SANS, num:SANS, mono:MONO },
    shape:{ xs:'5px', md:'9px', lg:'12px', xl:'16px', pill:'999px' },
    display:{ weight:'650', tracking:'-.025em' },
    light:{ canvas:'#EDF0F5', base:'#FFFFFF', inset:'#F5F7FA', ink:'#131C32', ink2:'#414E6B',
            ink3:'#6A7489', line:'#D4DBE6', accent:'#2A3F6E', pos:'#1B6B45', cau:'#9A5B00', crit:'#A8291D' },
    dark: { canvas:'#0E1320', base:'#161C2C', inset:'#1D2435', ink:'#EDF1F8', ink2:'#B2BBCE',
            ink3:'#848EA4', line:'#2A3346', accent:'#8FA6DC', pos:'#6FC396', cau:'#D9A75E', crit:'#E88A80' }
  },
  obsidian: {
    name:'Obsidian & Brass', blurb:'Near-black with one brass line. Serif figures.',
    fonts:{ display:SERIF, body:SANS, num:SERIF, mono:MONO },
    shape:{ xs:'3px', md:'4px', lg:'6px', xl:'8px', pill:'999px' },
    display:{ weight:'400', tracking:'-.012em' },
    light:{ canvas:'#F4F2EC', base:'#FFFFFF', inset:'#FAF8F3', ink:'#1A1812', ink2:'#4C4738',
            ink3:'#6F6A5A', line:'#DED9CC', accent:'#8A6A12', pos:'#2C6246', cau:'#8A5410', crit:'#9E2C22' },
    dark: { canvas:'#0A0C11', base:'#141821', inset:'#1A1F2B', ink:'#F2EFE8', ink2:'#B6B2A6',
            ink3:'#8B8778', line:'#262C3A', accent:'#C9A227', pos:'#79C18C', cau:'#E0A36B', crit:'#E88A80' }
  },
  navy: {
    name:'Navy & Cream', blurb:'Cream paper framed by navy.',
    fonts:{ display:SERIF, body:SANS, num:SANS, mono:MONO },
    shape:{ xs:'2px', md:'3px', lg:'4px', xl:'6px', pill:'999px' },
    display:{ weight:'400', tracking:'-.012em' },
    light:{ canvas:'#E7EBF1', base:'#FAF7EF', inset:'#F2EFE5', ink:'#14202E', ink2:'#43515F',
            ink3:'#6B7682', line:'#D7D2C2', accent:'#1C3A5E', pos:'#2A5A38', cau:'#8A5E12', crit:'#9E2C22' },
    dark: { canvas:'#0C1B2E', base:'#122339', inset:'#17293F', ink:'#EFE9DB', ink2:'#AFBCCC',
            ink3:'#8392A4', line:'#22334A', accent:'#D2A33C', pos:'#86C99A', cau:'#E8AF7C', crit:'#EB8F84' }
  },
  teal: {
    name:'Teal & Sand', blurb:'Warmer and softer. Rounded.',
    fonts:{ display:SANS, body:SANS, num:SANS, mono:MONO },
    shape:{ xs:'7px', md:'11px', lg:'15px', xl:'20px', pill:'999px' },
    display:{ weight:'620', tracking:'-.022em' },
    light:{ canvas:'#E9F0ED', base:'#FFFFFF', inset:'#F3F8F6', ink:'#10251F', ink2:'#3C544C',
            ink3:'#64786F', line:'#CFDFD8', accent:'#0F5A4C', pos:'#1B6B45', cau:'#8A5A12', crit:'#A32C22' },
    dark: { canvas:'#07231F', base:'#0D2E29', inset:'#113830', ink:'#EDE6D6', ink2:'#A8BDB5',
            ink3:'#7E958C', line:'#19453C', accent:'#E3C27E', pos:'#8AD3A3', cau:'#EDB47E', crit:'#EB9086' }
  },
  ivory: {
    name:'Ivory Press', blurb:'Paper, forest green, square corners.',
    fonts:{ display:SERIF, body:SANS, num:SERIF, mono:MONO },
    shape:{ xs:'0px', md:'0px', lg:'2px', xl:'2px', pill:'2px' },
    display:{ weight:'400', tracking:'-.015em' },
    light:{ canvas:'#F6F6F2', base:'#FFFFFF', inset:'#FAFAF6', ink:'#1B1A15', ink2:'#4B4A40',
            ink3:'#6E6D60', line:'#DFDED4', accent:'#1F4D3F', pos:'#1F4D3F', cau:'#7E5212', crit:'#99291F' },
    dark: { canvas:'#13130F', base:'#1C1C17', inset:'#23231D', ink:'#F2F1E8', ink2:'#B5B4A6',
            ink3:'#8B8A7C', line:'#2C2C24', accent:'#8FC2AE', pos:'#8FC2AE', cau:'#D9AE6B', crit:'#E58C82' }
  },
  graphite: {
    name:'Graphite', blurb:'No colour but what the data needs.',
    fonts:{ display:SANS, body:SANS, num:SANS, mono:MONO },
    shape:{ xs:'2px', md:'3px', lg:'4px', xl:'6px', pill:'999px' },
    display:{ weight:'620', tracking:'-.032em' },
    light:{ canvas:'#F4F4F2', base:'#FFFFFF', inset:'#FAFAF8', ink:'#171614', ink2:'#45433E',
            ink3:'#6B6960', line:'#D9D8D4', accent:'#171614', pos:'#1E5329', cau:'#7A5410', crit:'#A02A1E' },
    dark: { canvas:'#121211', base:'#1B1B19', inset:'#222220', ink:'#F5F4F1', ink2:'#B3B1AB',
            ink3:'#87857E', line:'#2B2B28', accent:'#F0EEE9', pos:'#7FC08E', cau:'#D6A95F', crit:'#E58C82' }
  },
  oxblood: {
    name:'Oxblood & Slate', blurb:'Warm grey with oxblood doing a blue\u2019s job.',
    fonts:{ display:SERIF, body:SANS, num:SANS, mono:MONO },
    shape:{ xs:'4px', md:'6px', lg:'8px', xl:'10px', pill:'999px' },
    display:{ weight:'400', tracking:'-.015em' },
    light:{ canvas:'#ECEAE5', base:'#FFFFFF', inset:'#F7F5F1', ink:'#201B1B', ink2:'#4C4541',
            ink3:'#6F6762', line:'#D8D4CC', accent:'#7A2730', pos:'#2A5327', cau:'#7E5612', crit:'#A02A1E' },
    dark: { canvas:'#17120F', base:'#201A17', ink:'#F3EDE7', inset:'#28211D', ink2:'#B7ADA4',
            ink3:'#8C837B', line:'#312823', accent:'#D98A8A', pos:'#85C293', cau:'#D9A96B', crit:'#E88A80' }
  }
};

var ORDER = ['porcelain','obsidian','navy','teal','ivory','graphite','oxblood'];

/* Expand a seed into the full token set the stylesheet expects. */
function expand(theme, mode){
  var s = theme[mode], dark = mode === 'dark';
  var W = dark ? .18 : .10;              // how far a wash travels from the surface
  var B = dark ? .34 : .30;              // how far a wash's border travels
  function wash(c){ return mix(s.base, c, W); }
  function edge(c){ return mix(s.base, c, B); }

  /* secondary and muted ink must clear 4.5:1 on whichever surface is least
     forgiving, so solve against that rather than trusting the seed */
  var hardest = [s.base, s.inset, s.canvas].reduce(function(a,b){
    return ratio(s.ink3, b) < ratio(s.ink3, a) ? b : a; });
  var ink2 = legible(s.ink2, hardest), ink3 = legible(s.ink3, hardest);

  var t = {
    'surface-base':   s.base,
    'surface-inset':  s.inset,
    'surface-sunken': s.canvas,
    'ink-primary':    s.ink,
    'ink-secondary':  ink2,
    'ink-muted':      ink3,
    'ink-inverse':    onTop(s.ink),
    'border-subtle':  mix(s.base, s.line, .62),
    'border-default': ratio(s.line, s.base) >= 1.25 ? s.line
                        : mix(s.line, onTop(s.base), .22),
    'border-strong':  mix(s.line, s.ink, .34),
    'accent':         s.accent,
    'accent-hover':   dark ? mix(s.accent,'#FFFFFF',.16) : mix(s.accent,'#000000',.18),
    'accent-ink':     onTop(s.accent),
    'accent-wash':    wash(s.accent),
    'accent-border':  edge(s.accent),
    'positive':       s.pos,
    'positive-wash':  wash(s.pos),
    'caution':        s.cau,
    'caution-wash':   wash(s.cau),
    'critical':       s.crit,
    'critical-wash':  wash(s.crit),
    'focus-ring':     s.accent
  };
  /* the label inks sit on their own wash, so solve for them rather than guess */
  t['positive-ink'] = legible(s.pos, t['positive-wash']);
  t['caution-ink']  = legible(s.cau, t['caution-wash']);
  t['critical-ink'] = legible(s.crit, t['critical-wash']);
  /* chevron states: the numeral must read against each state's own ground */
  t['chev-done-num'] = legible(s.pos, t['positive-wash'], 3);
  t['chev-here-num'] = mix(t['accent-ink'], s.accent, .38);
  t['chev-next-num'] = legible(s.accent, t['accent-wash'], 3);
  t['chev-later-ink'] = legible(ink3, s.inset);
  t['chev-next-ink'] = legible(s.accent, t['accent-wash'], 4.5);

  t['font-sans'] = theme.fonts.body;
  t['font-display'] = theme.fonts.display;
  t['font-num'] = theme.fonts.num;
  t['font-mono'] = theme.fonts.mono;
  t['radius-xs'] = theme.shape.xs; t['radius-md'] = theme.shape.md;
  t['radius-lg'] = theme.shape.lg; t['radius-xl'] = theme.shape.xl;
  t['radius-pill'] = theme.shape.pill;
  t['display-weight'] = theme.display.weight;
  t['display-tracking'] = theme.display.tracking;
  var sh = dark ? '0,0,0' : '20,22,31';
  t['shadow-sm'] = '0 1px 2px rgba('+sh+',' + (dark?.5:.05) + ')';
  t['shadow-md'] = '0 2px 8px rgba('+sh+',' + (dark?.55:.07) + ')';
  t['shadow-lg'] = '0 12px 32px rgba('+sh+',' + (dark?.6:.12) + ')';
  return t;
}

var API = { THEMES:THEMES, ORDER:ORDER, expand:expand, ratio:ratio, legible:legible, mix:mix };

/* ——— applying, in the browser ——— */
if (typeof document !== 'undefined'){
  var KEY = 'itr-theme';
  API.resolveMode = function(mode){
    if (mode === 'light' || mode === 'dark') return mode;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  };
  API.apply = function(id, mode){
    var theme = THEMES[id] || THEMES.porcelain;
    var m = API.resolveMode(mode);
    var t = expand(theme, m), el = document.documentElement;
    for (var k in t) el.style.setProperty('--'+k, t[k]);
    el.setAttribute('data-theme', id);
    el.setAttribute('data-mode', m);
    el.style.colorScheme = m;
    try { localStorage.setItem(KEY, JSON.stringify({id:id, mode:mode})); } catch(e){}
    API.current = { id:id, mode:mode, resolved:m };
    return t;
  };
  API.load = function(){
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch(e){}
    return API.apply(saved && saved.id || 'porcelain', saved && saved.mode || 'system');
  };
  if (window.matchMedia){
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var onChange = function(){ if (API.current && API.current.mode === 'system') API.apply(API.current.id, 'system'); };
    mq.addEventListener ? mq.addEventListener('change', onChange) : mq.addListener(onChange);
  }
}

if (typeof module !== 'undefined' && module.exports) module.exports = API;
root.Themes = API;
})(typeof self !== 'undefined' ? self : this);
