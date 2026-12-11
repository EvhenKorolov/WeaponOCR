/* Палитры и фоновые рисунки — перенесены из Рапорт-Контроля (ui/features.js, art.js, more5.js, i18n-en.js). */
/* ================= Фоновые рисунки особых тем (ДШВ, Україна) =================
   Рисуются векторно (SVG) на всё окно: preserveAspectRatio="xMidYMid slice" — картинка
   заполняет окно любой формы. Цвета приходят из темы (artC), поэтому один рисунок служит
   и тёмной, и светлой версии. */

const ART_W = 1600, ART_H = 1000;
const svgWrap = body => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ART_W} ${ART_H}" preserveAspectRatio="xMidYMid slice">${body}</svg>`;

/** ДШВ: как на эмблеме — два золотых топора и серебряные крылья, распахнутые на всё окно. */
function artDshv(c) {
  // правое крыло: «завиток» у топоров и семь перьев веером вверх-вправо, верхние длиннее
  let feathers = '';
  for (let i = 6; i >= 0; i--) {                 // нижние рисуем первыми — верхние ложатся поверх
    const a = -40 + i * 10, L = 640 - i * 62, w = 44 - i * 2.5;
    const y0 = -70 + i * 30, x0 = 120 + i * 6;
    feathers += `<path transform="translate(${x0} ${y0}) rotate(${a})" d="M0 ${-w} C${L * .45} ${-w * 1.25} ${L * .85} ${-w * .7} ${L} ${-w * .15} C${L * .8} ${w * .45} ${L * .45} ${w} 0 ${w} Q-14 0 0 ${-w}Z" fill="${c.wing}" stroke="${c.edge}" stroke-width="2.5"/>`;
  }
  const arc = 'M150 -110 A120 120 0 0 0 150 130';
  const curl = `<path d="${arc}" fill="none" stroke="${c.wing}" stroke-width="34" stroke-linecap="round"/><path d="${arc}" fill="none" stroke="${c.edge}" stroke-width="2.5"/>`;
  const wing = curl + feathers;
  // топоры: древки рядом, лезвия смотрят наружу
  const axe = `<g fill="${c.axe}" stroke="${c.axeEdge}" stroke-width="2">
    <rect x="770" y="150" width="24" height="760" rx="6"/><rect x="806" y="150" width="24" height="760" rx="6"/>
    <path d="M770 160 L690 140 Q655 205 690 270 L770 250 Z"/>
    <path d="M830 160 L910 140 Q945 205 910 270 L830 250 Z"/>
    <rect x="752" y="140" width="96" height="26" rx="5"/></g>`;
  // цвета непрозрачные, прозрачность — у всей группы: перья не темнеют там, где ложатся друг на друга
  return svgWrap(`<g opacity="${c.op}"><g transform="translate(800 470)">${wing}</g><g transform="translate(800 470) scale(-1 1)">${wing}</g>${axe}</g>`);
}

/** Прапор: синяя и жёлтая волны через всё окно. */
function artFlag(c) {
  const wave = (y, amp, ph) => {
    let d = `M0 ${y}`;
    for (let x = 40; x <= ART_W; x += 40) d += ` L${x} ${(y + Math.sin(x / 260 + ph) * amp).toFixed(1)}`;
    return d;
  };
  return svgWrap(`<path d="${wave(500, 60, 0)} L${ART_W} 0 L0 0Z" fill="${c.blue}"/>
    <path d="${wave(500, 60, 0)} L${ART_W} ${ART_H} L0 ${ART_H}Z" fill="${c.yellow}"/>
    <path d="${wave(300, 40, .6)}" fill="none" stroke="${c.line}" stroke-width="2"/>
    <path d="${wave(720, 46, .4)}" fill="none" stroke="${c.line}" stroke-width="2"/>`);
}

/** Поле: синее небо над жёлтым полем и колосья вдоль нижнего края. */
function artField(c) {
  let ears = '';
  let seed = 7;                                  // псевдослучайно, но одинаково при каждом запуске
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 34; i++) {
    const x = 20 + i * 47 + rnd() * 20, h = 150 + rnd() * 170, tilt = (rnd() - .5) * 16;
    let grains = '';
    for (let k = 0; k < 7; k++) {
      const y = -h + 12 + k * 15;
      grains += `<ellipse cx="-7" cy="${y}" rx="5.5" ry="11" transform="rotate(-24 -7 ${y})"/><ellipse cx="7" cy="${y + 7}" rx="5.5" ry="11" transform="rotate(24 7 ${y + 7})"/>`;
    }
    ears += `<g transform="translate(${x.toFixed(0)} ${ART_H}) rotate(${tilt.toFixed(1)})"><path d="M0 0 L0 ${-h + 10}" stroke="${c.wheat}" stroke-width="3" fill="none"/><g fill="${c.wheat}">${grains}</g></g>`;
  }
  return svgWrap(`<defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.sky}"/><stop offset="1" stop-color="${c.sky}" stop-opacity="0"/></linearGradient>
      <linearGradient id="fld" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.gold}" stop-opacity="0"/><stop offset="1" stop-color="${c.gold}"/></linearGradient></defs>
    <rect width="${ART_W}" height="560" fill="url(#sky)"/>
    <rect y="520" width="${ART_W}" height="480" fill="url(#fld)"/>${ears}`);
}

/** Вишиванка: полоса орнамента крестиком вдоль нижнего края (сверху мешала бы заголовку и поиску). */
function artVyshyvanka(c) {
  // мотив 13×13: восьмиконечная звезда (1 — основной цвет, 2 — второй)
  const M = [
    '0000002000000',
    '0000021200000',
    '0000211120000',
    '0002111112000',
    '2021110111202',
    '1211101011121',
    '2111010101112',
    '1211101011121',
    '2021110111202',
    '0002111112000',
    '0000211120000',
    '0000021200000',
    '0000002000000'];
  const px = 9;
  let cells = '';
  M.forEach((row, y) => [...row].forEach((v, x) => {
    if (v !== '0') cells += `<rect x="${x * px}" y="${y * px}" width="${px - 1}" height="${px - 1}" fill="${v === '1' ? c.red : c.black}"/>`;
  }));
  const tile = M.length * px + 18;
  const zig = `<path d="M0 ${tile - 6} ${Array.from({ length: 14 }, (_, i) => `L${i * 9 + 4.5} ${tile - (i % 2 ? 6 : 12)}`).join(' ')}" stroke="${c.black}" stroke-width="2" fill="none"/>`;
  const band = y => `<rect y="${y}" width="${ART_W}" height="${tile + 10}" fill="url(#vy)"/>`;
  return svgWrap(`<defs><pattern id="vy" width="${tile}" height="${tile + 10}" patternUnits="userSpaceOnUse">
      <g transform="translate(9 5)">${cells}</g>${zig}</pattern></defs>
    ${band(ART_H - tile - 10)}<rect y="${ART_H - tile - 22}" width="${ART_W}" height="3" fill="${c.red}"/>`);
}

const ART = { dshv: artDshv, flag: artFlag, field: artField, vyshyvanka: artVyshyvanka };
/** Готовый url(...) для CSS. */
function artUrl(theme) {
  const f = theme && ART[theme.art];
  // одинарные кавычки: строка вставляется и в атрибут style="..." карточки темы
  return f ? `url('data:image/svg+xml;charset=utf-8,${encodeURIComponent(f(theme.artC)).replace(/'/g, '%27')}')` : '';
}

const THEMES = [
  { id: 'dark', dark: true, ru: 'Ночь', uk: 'Ніч', bg: '#0d1220', text: '#e6e9f2', base: '24,30,48', ink: '220,226,240', top: '#0e1424', bottom: '#0a0e1a',
    blobs: ['rgba(72,112,220,.34)', 'rgba(40,170,160,.14)', 'rgba(130,90,210,.30)', 'rgba(210,120,150,.12)'],
    accent: '#5b8def', sent: '#6b9cf0', recv: '#9a8ce0', done: '#3fb98a', late: '#e0697a', warn: '#d9a83c', p50: '#d6c13f', p75: '#e2873a', order: '#c9a54a' },
  { id: 'graphite', dark: true, ru: 'Графит', uk: 'Графіт', bg: '#121315', text: '#e8e8ea', base: '30,31,35', ink: '226,227,231', top: '#18191c', bottom: '#0e0f11',
    blobs: ['rgba(150,165,190,.16)', 'rgba(120,135,155,.08)', 'rgba(110,120,145,.16)', 'rgba(200,170,130,.07)'],
    accent: '#7aa2c8', sent: '#86a9cc', recv: '#a49cc9', done: '#5fb592', late: '#df7480', warn: '#d4a84e', p50: '#cfc057', p75: '#d98a4e', order: '#c3a464' },
  { id: 'olive', dark: true, ru: 'Хаки', uk: 'Хакі', bg: '#10130d', text: '#e7e9dc', base: '28,33,23', ink: '226,230,212', top: '#161b11', bottom: '#0b0d09',
    blobs: ['rgba(120,150,70,.28)', 'rgba(180,160,90,.12)', 'rgba(90,110,60,.28)', 'rgba(200,140,80,.10)'],
    accent: '#9bb661', sent: '#8fb4c8', recv: '#b3a3d6', done: '#74c08a', late: '#e07a6a', warn: '#d8ad4a', p50: '#cdbf4f', p75: '#dd8b45', order: '#d1aa5a' },
  { id: 'ocean', dark: true, ru: 'Океан', uk: 'Океан', bg: '#07141a', text: '#e2eef0', base: '14,32,40', ink: '214,232,236', top: '#0a1b22', bottom: '#050d11',
    blobs: ['rgba(30,150,170,.30)', 'rgba(40,110,200,.18)', 'rgba(20,120,140,.26)', 'rgba(120,200,190,.10)'],
    accent: '#2bb3a8', sent: '#4fa6d8', recv: '#8f9ce6', done: '#63c787', late: '#ec7a7f', warn: '#e0b04f', p50: '#d8c85a', p75: '#ea9150', order: '#d4b062' },
  { id: 'bordeaux', dark: true, ru: 'Бордо и золото', uk: 'Бордо і золото', bg: '#170b10', text: '#f1e6e8', base: '40,20,27', ink: '240,224,228', top: '#1e0e15', bottom: '#0f080b',
    blobs: ['rgba(150,40,70,.34)', 'rgba(200,150,70,.12)', 'rgba(110,30,60,.32)', 'rgba(220,120,100,.10)'],
    accent: '#d0a85a', sent: '#8fa8e0', recv: '#c79ad8', done: '#6cc18f', late: '#ff7a8a', warn: '#e3b45a', p50: '#d9c45a', p75: '#ec8f55', order: '#d8b26a' },
  { id: 'amethyst', dark: true, ru: 'Аметист', uk: 'Аметист', bg: '#110d1b', text: '#ebe6f6', base: '32,25,48', ink: '230,224,244', top: '#171226', bottom: '#0b0912',
    blobs: ['rgba(140,90,240,.32)', 'rgba(220,100,180,.14)', 'rgba(90,70,200,.30)', 'rgba(100,180,230,.10)'],
    accent: '#a78bfa', sent: '#7ea6f2', recv: '#d48be0', done: '#5fc79a', late: '#f07a92', warn: '#e2b04e', p50: '#d9c75a', p75: '#ec8e5a', order: '#d2ad62' },
  { id: 'emerald', dark: true, ru: 'Изумруд', uk: 'Смарагд', bg: '#07140f', text: '#e3f2ea', base: '16,36,28', ink: '220,240,230', top: '#0a1a13', bottom: '#050d09',
    blobs: ['rgba(30,180,120,.32)', 'rgba(40,140,200,.14)', 'rgba(20,130,90,.30)', 'rgba(200,210,120,.10)'],
    accent: '#34c38f', sent: '#5aa8e0', recv: '#a495e3', done: '#4fd08a', late: '#ef7b80', warn: '#e1b14c', p50: '#d6c75a', p75: '#ec9152', order: '#d4b062' },
  { id: 'sunset', dark: true, ru: 'Закат', uk: 'Захід сонця', bg: '#170c12', text: '#f5e9e6', base: '42,22,30', ink: '245,228,224', top: '#1f0f17', bottom: '#0f070b',
    blobs: ['rgba(240,110,70,.30)', 'rgba(250,180,90,.14)', 'rgba(170,50,110,.32)', 'rgba(120,90,200,.12)'],
    accent: '#ff8a5c', sent: '#8fa8f0', recv: '#cf9ae0', done: '#6cc995', late: '#ff6f86', warn: '#f0b44e', p50: '#e3cc5a', p75: '#ff9850', order: '#e5b766' },
  { id: 'steel', dark: true, ru: 'Сталь', uk: 'Сталь', bg: '#0e1318', text: '#e4eaf0', base: '26,34,42', ink: '222,230,238', top: '#121a21', bottom: '#0a0e12',
    blobs: ['rgba(90,140,190,.26)', 'rgba(120,170,190,.12)', 'rgba(70,100,150,.26)', 'rgba(190,200,220,.08)'],
    accent: '#6fa8dc', sent: '#7fb0e0', recv: '#a59ad8', done: '#5cc29a', late: '#e87885', warn: '#d9ac4f', p50: '#d1c15a', p75: '#df8f50', order: '#c9a865' },
  { id: 'coffee', dark: true, ru: 'Кофе', uk: 'Кава', bg: '#14100c', text: '#f0e8df', base: '38,30,23', ink: '240,230,218', top: '#1b1510', bottom: '#0d0a07',
    blobs: ['rgba(190,130,70,.28)', 'rgba(230,190,130,.12)', 'rgba(140,80,50,.28)', 'rgba(120,150,120,.10)'],
    accent: '#d39b5f', sent: '#8fa9d6', recv: '#c09ad0', done: '#6fbf8a', late: '#e57a72', warn: '#dcae55', p50: '#d4c05e', p75: '#e08f52', order: '#d8b070' },
  { id: 'cosmos', dark: true, ru: 'Космос', uk: "Космос", bg: '#0d0b19', text: '#eae9f2', base: '27,24,47', ink: '234,233,242', top: '#100e20', bottom: '#080710',
    blobs: ['rgba(143,156,255,.26)', 'rgba(186,71,209,.12)', 'rgba(68,52,178,.24)', 'rgba(190,204,102,.08)'],
    accent: '#8f9cff', sent: '#6ea4ee', recv: '#a597e6', done: '#4fc98e', late: '#ef7a86', warn: '#e0b04e', p50: '#d8c75a', p75: '#ea9152', order: '#d4ae62' },
  { id: 'pine', dark: true, ru: 'Хвоя', uk: "Хвоя", bg: '#0c170e', text: '#e9f2ea', base: '27,44,29', ink: '233,242,234', top: '#101e12', bottom: '#080f09',
    blobs: ['rgba(124,207,107,.26)', 'rgba(71,209,186,.12)', 'rgba(52,178,68,.24)', 'rgba(204,102,190,.08)'],
    accent: '#7ccf6b', sent: '#6ea4ee', recv: '#a597e6', done: '#4fc98e', late: '#ef7a86', warn: '#e0b04e', p50: '#d8c75a', p75: '#ea9152', order: '#d4ae62' },
  { id: 'plum', dark: true, ru: 'Слива', uk: "Слива", bg: '#180c18', text: '#f2e9f2', base: '45,27,45', ink: '242,233,242', top: '#1e101e', bottom: '#0f080f',
    blobs: ['rgba(217,139,217,.26)', 'rgba(209,71,140,.12)', 'rgba(178,52,178,.24)', 'rgba(102,204,102,.08)'],
    accent: '#d98bd9', sent: '#6ea4ee', recv: '#a597e6', done: '#4fc98e', late: '#ef7a86', warn: '#e0b04e', p50: '#d8c75a', p75: '#ea9152', order: '#d4ae62' },
  { id: 'ruby', dark: true, ru: 'Рубин', uk: "Рубін", bg: '#190a0c', text: '#f2e9ea', base: '48,24,27', ink: '242,233,234', top: '#210d10', bottom: '#100708',
    blobs: ['rgba(255,107,138,.26)', 'rgba(209,117,71,.12)', 'rgba(178,52,68,.24)', 'rgba(102,204,190,.08)'],
    accent: '#ff6b8a', sent: '#6ea4ee', recv: '#a597e6', done: '#4fc98e', late: '#ef7a86', warn: '#e0b04e', p50: '#d8c75a', p75: '#ea9152', order: '#d4ae62' },
  { id: 'teal', dark: true, ru: 'Бирюза', uk: "Бірюза", bg: '#0b1919', text: '#e9f1f2', base: '24,46,47', ink: '233,241,242', top: '#0e2020', bottom: '#071010',
    blobs: ['rgba(47,208,200,.26)', 'rgba(71,140,209,.12)', 'rgba(52,174,178,.24)', 'rgba(204,105,102,.08)'],
    accent: '#2fd0c8', sent: '#6ea4ee', recv: '#a597e6', done: '#4fc98e', late: '#ef7a86', warn: '#e0b04e', p50: '#d8c75a', p75: '#ea9152', order: '#d4ae62' },
  { id: 'amber', dark: true, ru: 'Янтарь', uk: "Бурштин", bg: '#19140b', text: '#f2eee9', base: '47,39,25', ink: '242,238,233', top: '#20190e', bottom: '#100d07',
    blobs: ['rgba(242,181,68,.26)', 'rgba(209,106,71,.12)', 'rgba(178,132,52,.24)', 'rgba(102,139,204,.08)'],
    accent: '#f2b544', sent: '#6ea4ee', recv: '#a597e6', done: '#4fc98e', late: '#ef7a86', warn: '#e0b04e', p50: '#d8c75a', p75: '#ea9152', order: '#d4ae62' },
  { id: 'oled', dark: true, ru: 'Чёрная', uk: "Чорна", bg: '#000000', text: '#ededed', base: '22,22,26', ink: '237,237,237', top: '#08080a', bottom: '#000000',
    blobs: ['rgba(10,132,255,.14)', 'rgba(90,90,110,.06)', 'rgba(60,60,80,.10)', 'rgba(255,255,255,.03)'],
    accent: '#0a84ff', sent: '#6ea4ee', recv: '#a597e6', done: '#4fc98e', late: '#ef7a86', warn: '#e0b04e', p50: '#d8c75a', p75: '#ea9152', order: '#d4ae62' },
  { id: 'fuchsia', dark: true, ru: 'Фуксия', uk: "Фуксія", bg: '#190b14', text: '#f2e9ee', base: '47,24,39', ink: '242,233,238', top: '#200e19', bottom: '#10070d',
    blobs: ['rgba(255,95,200,.26)', 'rgba(163,71,209,.12)', 'rgba(178,52,132,.24)', 'rgba(102,204,139,.08)'],
    accent: '#ff5fc8', sent: '#6ea4ee', recv: '#a597e6', done: '#4fc98e', late: '#ef7a86', warn: '#e0b04e', p50: '#d8c75a', p75: '#ea9152', order: '#d4ae62' },
  { id: 'twilight', dark: true, ru: 'Сумерки', uk: "Сутінки", bg: '#120b18', text: '#ede9f2', base: '36,25,46', ink: '237,233,242', top: '#170f1f', bottom: '#0b0710',
    blobs: ['rgba(255,164,92,.26)', 'rgba(209,117,71,.12)', 'rgba(115,52,178,.24)', 'rgba(153,204,102,.08)'],
    accent: '#ffa45c', sent: '#6ea4ee', recv: '#a597e6', done: '#4fc98e', late: '#ef7a86', warn: '#e0b04e', p50: '#d8c75a', p75: '#ea9152', order: '#d4ae62' },
  { id: 'nordic', dark: true, ru: 'Нордика', uk: "Нордика", bg: '#0e1115', text: '#eaedf1', base: '30,35,41', ink: '234,237,241', top: '#12161c', bottom: '#090b0e',
    blobs: ['rgba(136,192,208,.26)', 'rgba(71,186,209,.12)', 'rgba(52,104,178,.24)', 'rgba(204,162,102,.08)'],
    accent: '#88c0d0', sent: '#6ea4ee', recv: '#a597e6', done: '#4fc98e', late: '#ef7a86', warn: '#e0b04e', p50: '#d8c75a', p75: '#ea9152', order: '#d4ae62' },

  { id: 'light', dark: false, ru: 'День', uk: 'День', bg: '#e9edf5', text: '#182033', base: '250,251,254', ink: '22,30,52', top: '#fafbfe', bottom: '#f3f5fa',
    blobs: ['rgba(72,112,220,.34)', 'rgba(40,170,160,.14)', 'rgba(130,90,210,.30)', 'rgba(210,120,150,.12)'],
    accent: '#3f74df', sent: '#3d74d6', recv: '#6f5fc6', done: '#1f9467', late: '#c9475b', warn: '#b07f12', p50: '#a38d0c', p75: '#c4661c', order: '#a8821d' },
  { id: 'sand', dark: false, ru: 'Пергамент', uk: 'Пергамент', bg: '#f2ece0', text: '#2a2218', base: '253,250,244', ink: '42,34,24', shade: '90,70,40', top: '#faf6ee', bottom: '#efe7d8',
    blobs: ['rgba(214,160,90,.30)', 'rgba(170,190,120,.16)', 'rgba(200,120,80,.20)', 'rgba(230,190,120,.22)'],
    accent: '#a8742a', sent: '#3f6fb0', recv: '#7a5aa8', done: '#3f8a4f', late: '#b8453a', warn: '#a8780e', p50: '#8f830c', p75: '#b8621a', order: '#946a12' },
  { id: 'mint', dark: false, ru: 'Мята', uk: "М'ята", bg: '#e8f3ef', text: '#14302a', base: '248,253,251', ink: '20,48,42', shade: '30,80,70', top: '#f4fbf8', bottom: '#e3f0ea',
    blobs: ['rgba(60,180,150,.26)', 'rgba(90,170,220,.16)', 'rgba(120,200,170,.24)', 'rgba(240,200,120,.14)'],
    accent: '#1f8a70', sent: '#2f74b8', recv: '#6a58b8', done: '#2f9d55', late: '#c4475a', warn: '#a87a10', p50: '#8e870c', p75: '#c0651c', order: '#9c7a1c' },
  { id: 'lavender', dark: false, ru: 'Лаванда', uk: 'Лаванда', bg: '#eeebf8', text: '#241d3d', base: '251,250,255', ink: '36,29,61', shade: '70,60,120', top: '#f8f6fe', bottom: '#ebe7f8',
    blobs: ['rgba(140,110,230,.28)', 'rgba(230,140,200,.18)', 'rgba(110,130,230,.22)', 'rgba(240,190,150,.14)'],
    accent: '#6b5bd6', sent: '#4570d0', recv: '#b0479c', done: '#22906a', late: '#c9455e', warn: '#ab7c12', p50: '#988a0c', p75: '#c4641e', order: '#a07c22' },
  { id: 'cloud', dark: false, ru: 'Облако', uk: 'Хмара', bg: '#eef0f3', text: '#1d232c', base: '252,252,253', ink: '29,35,44', shade: '60,66,76', top: '#f8f9fa', bottom: '#eaecef',
    blobs: ['rgba(150,165,190,.24)', 'rgba(130,180,200,.12)', 'rgba(170,170,200,.20)', 'rgba(210,190,170,.10)'],
    accent: '#3a6ea5', sent: '#3d6fae', recv: '#6c62b4', done: '#26896a', late: '#bf4a5a', warn: '#a37812', p50: '#93860e', p75: '#bd641f', order: '#9e7d24' },
  { id: 'field', dark: false, ru: 'Полевая', uk: 'Польова', bg: '#eef0e3', text: '#262b1a', base: '251,252,245', ink: '38,43,26', shade: '70,80,40', top: '#f7f8ef', bottom: '#e8ebda',
    blobs: ['rgba(150,180,80,.28)', 'rgba(230,190,90,.18)', 'rgba(110,150,90,.22)', 'rgba(220,140,100,.12)'],
    accent: '#5f7a2e', sent: '#3e6ea8', recv: '#7a5aa8', done: '#2f8a4a', late: '#bf4a3e', warn: '#a37a0c', p50: '#8a8410', p75: '#bb6418', order: '#9a7416' },
  { id: 'sakura', dark: false, ru: 'Сакура', uk: 'Сакура', bg: '#f8ecef', text: '#3a1f28', base: '255,250,251', ink: '58,31,40', shade: '120,60,80', top: '#fdf6f8', bottom: '#f5e6eb',
    blobs: ['rgba(240,140,170,.28)', 'rgba(200,160,230,.18)', 'rgba(250,180,190,.26)', 'rgba(150,200,230,.14)'],
    accent: '#d14d7e', sent: '#3f72c4', recv: '#7a5cc0', done: '#2a9460', late: '#c43c52', warn: '#a8770e', p50: '#938a0e', p75: '#c2611c', order: '#a27b1c' },
  { id: 'peach', dark: false, ru: 'Персик', uk: 'Персик', bg: '#fbefe6', text: '#33221a', base: '255,251,247', ink: '51,34,26', shade: '120,80,50', top: '#fff8f2', bottom: '#f8e8dc',
    blobs: ['rgba(250,170,120,.30)', 'rgba(250,210,140,.20)', 'rgba(240,140,120,.22)', 'rgba(140,200,200,.14)'],
    accent: '#e06a3a', sent: '#3d70bd', recv: '#7a5ab8', done: '#2c9058', late: '#c8434e', warn: '#a8760c', p50: '#928a0e', p75: '#c45f18', order: '#a47a18' },
  { id: 'ice', dark: false, ru: 'Лёд', uk: 'Крига', bg: '#e8f2f8', text: '#162836', base: '248,252,255', ink: '22,40,54', shade: '40,80,110', top: '#f4f9fd', bottom: '#e2eef6',
    blobs: ['rgba(90,170,230,.28)', 'rgba(130,220,230,.20)', 'rgba(120,150,230,.22)', 'rgba(200,220,250,.18)'],
    accent: '#2b86c8', sent: '#2f6fc0', recv: '#6a5cc2', done: '#1f9466', late: '#c6445a', warn: '#a57a10', p50: '#8f880c', p75: '#c0641c', order: '#a07c1c' },
  { id: 'lemon', dark: false, ru: 'Лимон', uk: 'Лимон', bg: '#f6f4e2', text: '#2a2a14', base: '254,254,246', ink: '42,42,20', shade: '90,90,40', top: '#fcfbef', bottom: '#f2efd6',
    blobs: ['rgba(230,210,80,.30)', 'rgba(150,200,90,.18)', 'rgba(240,190,80,.22)', 'rgba(120,190,220,.14)'],
    accent: '#a8860a', sent: '#3b6db8', recv: '#7458b0', done: '#2c8c48', late: '#c0443e', warn: '#9a7408', p50: '#86800c', p75: '#bb6216', order: '#9a740e' },
  { id: 'paper', dark: false, ru: 'Бумага', uk: "Папір", bg: '#ededed', text: '#242424', base: '252,252,252', ink: '36,36,36', shade: '76,76,76', top: '#f9f9f9', bottom: '#e4e4e4',
    blobs: ['rgba(37,99,235,.18)', 'rgba(92,133,214,.14)', 'rgba(97,134,209,.18)', 'rgba(217,191,140,.10)'],
    accent: '#2563eb', sent: '#2f6fc0', recv: '#6a5cc2', done: '#1f8f5c', late: '#c4404f', warn: '#a5780e', p50: '#8c860c', p75: '#c0621a', order: '#9e7a18' },
  { id: 'coral', dark: false, ru: 'Коралл', uk: "Корал", bg: '#f7e6e3', text: '#311a16', base: '254,251,250', ink: '49,26,22', shade: '102,58,51', top: '#fcf6f5', bottom: '#f3d9d5',
    blobs: ['rgba(201,67,47,.18)', 'rgba(214,163,92,.14)', 'rgba(209,112,97,.18)', 'rgba(140,207,217,.10)'],
    accent: '#c9432f', sent: '#2f6fc0', recv: '#6a5cc2', done: '#1f8f5c', late: '#c4404f', warn: '#a5780e', p50: '#8c860c', p75: '#c0621a', order: '#9e7a18' },
  { id: 'sage', dark: false, ru: 'Шалфей', uk: "Шавлія", bg: '#e9f1e9', text: '#1e291e', base: '251,253,251', ink: '30,41,30', shade: '65,88,65', top: '#f7faf7', bottom: '#deeade',
    blobs: ['rgba(79,127,82,.18)', 'rgba(173,214,92,.14)', 'rgba(97,209,97,.18)', 'rgba(217,140,217,.10)'],
    accent: '#4f7f52', sent: '#2f6fc0', recv: '#6a5cc2', done: '#1f8f5c', late: '#c4404f', warn: '#a5780e', p50: '#8c860c', p75: '#c0621a', order: '#9e7a18' },
  { id: 'lilac', dark: false, ru: 'Сирень', uk: "Бузок", bg: '#f1e5f5', text: '#29182f', base: '253,251,253', ink: '41,24,47', shade: '87,56,97', top: '#faf6fb', bottom: '#ead8f0',
    blobs: ['rgba(138,79,196,.18)', 'rgba(214,92,173,.14)', 'rgba(181,97,209,.18)', 'rgba(159,217,140,.10)'],
    accent: '#8a4fc4', sent: '#2f6fc0', recv: '#6a5cc2', done: '#1f8f5c', late: '#c4404f', warn: '#a5780e', p50: '#8c860c', p75: '#c0621a', order: '#9e7a18' },
  { id: 'sea', dark: false, ru: 'Море', uk: "Море", bg: '#e4f3f6', text: '#172c30', base: '250,253,253', ink: '23,44,48', shade: '54,92,99', top: '#f5fbfc', bottom: '#d7edf2',
    blobs: ['rgba(10,122,149,.18)', 'rgba(92,214,173,.14)', 'rgba(97,190,209,.18)', 'rgba(217,153,140,.10)'],
    accent: '#0a7a95', sent: '#2f6fc0', recv: '#6a5cc2', done: '#1f8f5c', late: '#c4404f', warn: '#a5780e', p50: '#8c860c', p75: '#c0621a', order: '#9e7a18' },
  { id: 'berry', dark: false, ru: 'Ягода', uk: "Ягода", bg: '#f5e5f0', text: '#2f1828', base: '253,251,252', ink: '47,24,40', shade: '97,56,85', top: '#fbf6fa', bottom: '#f0d8e9',
    blobs: ['rgba(168,50,121,.18)', 'rgba(214,92,112,.14)', 'rgba(209,97,175,.18)', 'rgba(140,217,163,.10)'],
    accent: '#a83279', sent: '#2f6fc0', recv: '#6a5cc2', done: '#1f8f5c', late: '#c4404f', warn: '#a5780e', p50: '#8c860c', p75: '#c0621a', order: '#9e7a18' },
  { id: 'linen', dark: false, ru: 'Лён', uk: "Льон", bg: '#f3eee8', text: '#2b241c', base: '253,252,251', ink: '43,36,28', shade: '90,77,63', top: '#fbf9f7', bottom: '#ece5dc',
    blobs: ['rgba(138,90,43,.18)', 'rgba(214,214,92,.14)', 'rgba(209,157,97,.18)', 'rgba(140,176,217,.10)'],
    accent: '#8a5a2b', sent: '#2f6fc0', recv: '#6a5cc2', done: '#1f8f5c', late: '#c4404f', warn: '#a5780e', p50: '#8c860c', p75: '#c0621a', order: '#9e7a18' },
  { id: 'fog', dark: false, ru: 'Туман', uk: "Туман", bg: '#ebedf0', text: '#202327', base: '251,252,253', ink: '32,35,39', shade: '65,75,88', top: '#f8f8fa', bottom: '#e0e4e8',
    blobs: ['rgba(71,85,105,.18)', 'rgba(92,173,214,.14)', 'rgba(97,144,209,.18)', 'rgba(217,185,140,.10)'],
    accent: '#475569', sent: '#2f6fc0', recv: '#6a5cc2', done: '#1f8f5c', late: '#c4404f', warn: '#a5780e', p50: '#8c860c', p75: '#c0621a', order: '#9e7a18' },
  { id: 'violet', dark: false, ru: 'Фиалка', uk: "Фіалка", bg: '#ebe4f6', text: '#201730', base: '252,250,253', ink: '32,23,48', shade: '70,54,99', top: '#f8f5fc', bottom: '#e1d7f2',
    blobs: ['rgba(109,75,214,.18)', 'rgba(214,92,214,.14)', 'rgba(138,97,209,.18)', 'rgba(189,217,140,.10)'],
    accent: '#6d4bd6', sent: '#2f6fc0', recv: '#6a5cc2', done: '#1f8f5c', late: '#c4404f', warn: '#a5780e', p50: '#8c860c', p75: '#c0621a', order: '#9e7a18' },
  { id: 'vanilla', dark: false, ru: 'Ваниль', uk: "Ваніль", bg: '#f7f2e3', text: '#312b16', base: '254,253,250', ink: '49,43,22', shade: '102,90,51', top: '#fcfaf5', bottom: '#f3ecd5',
    blobs: ['rgba(176,83,44,.18)', 'rgba(214,133,92,.14)', 'rgba(209,183,97,.18)', 'rgba(140,158,217,.10)'],
    accent: '#b0532c', sent: '#2f6fc0', recv: '#6a5cc2', done: '#1f8f5c', late: '#c4404f', warn: '#a5780e', p50: '#8c860c', p75: '#c0621a', order: '#9e7a18' },
  // ---- ДШВ: эмблема (крылья и топоры) на всё окно ----
  { id: 'dshv_bordo', group: 'dshv', dark: true, ru: 'ДШВ · Бордо', uk: 'ДШВ · Бордо', bg: '#1b0a10', text: '#f1e7e9', base: '46,20,28', ink: '242,230,233', top: '#260d16', bottom: '#12060a',
    blobs: ['rgba(150,30,55,.38)', 'rgba(212,162,76,.10)', 'rgba(120,24,48,.34)', 'rgba(212,162,76,.12)'],
    accent: '#d4a24c', sent: '#6b9cf0', recv: '#a99be0', done: '#4cbf8e', late: '#ef6f80', warn: '#dcae46', p50: '#d6c13f', p75: '#e2873a', order: '#d4a24c',
    art: 'dshv', artC: { wing: '#e8eaf0', edge: '#ffffff', axe: '#d8a845', axeEdge: '#f3cc72', op: .09 } },
  { id: 'dshv_night', group: 'dshv', dark: true, ru: 'ДШВ · Ночь', uk: 'ДШВ · Ніч', bg: '#0c0f16', text: '#e7eaf1', base: '24,28,38', ink: '228,232,240', top: '#111521', bottom: '#080a10',
    blobs: ['rgba(130,24,48,.26)', 'rgba(90,110,150,.12)', 'rgba(70,90,140,.20)', 'rgba(212,162,76,.08)'],
    accent: '#c9a24e', sent: '#6b9cf0', recv: '#9a8ce0', done: '#3fb98a', late: '#e0697a', warn: '#d9a83c', p50: '#d6c13f', p75: '#e2873a', order: '#c9a54a',
    art: 'dshv', artC: { wing: '#c9d0de', edge: '#ffffff', axe: '#c9a24e', axeEdge: '#e8c574', op: .08 } },
  { id: 'dshv_day', group: 'dshv', dark: false, ru: 'ДШВ · День', uk: 'ДШВ · День', bg: '#f3edec', text: '#2a1519', base: '253,251,251', ink: '42,21,25', shade: '92,40,50', top: '#faf6f5', bottom: '#ece3e1',
    blobs: ['rgba(142,27,50,.16)', 'rgba(200,150,60,.12)', 'rgba(142,27,50,.12)', 'rgba(200,150,60,.10)'],
    accent: '#8e1b32', sent: '#2f6fc0', recv: '#6a5cc2', done: '#1f8f5c', late: '#c4404f', warn: '#a5780e', p50: '#8c860c', p75: '#c0621a', order: '#9e7a18',
    art: 'dshv', artC: { wing: '#8e1b32', edge: '#5c0f1f', axe: '#c08a2e', axeEdge: '#8a5f16', op: .11 } },
  { id: 'dshv_sand', group: 'dshv', dark: false, ru: 'ДШВ · Песок', uk: 'ДШВ · Пісок', bg: '#efe8da', text: '#2e2618', base: '252,250,245', ink: '46,38,24', shade: '96,82,52', top: '#f8f3e9', bottom: '#e6dcc6',
    blobs: ['rgba(122,28,44,.12)', 'rgba(184,140,60,.16)', 'rgba(140,120,80,.14)', 'rgba(122,28,44,.08)'],
    accent: '#7a1c2c', sent: '#2f6fc0', recv: '#6a5cc2', done: '#1f8f5c', late: '#c4404f', warn: '#a5780e', p50: '#8c860c', p75: '#c0621a', order: '#9e7a18',
    art: 'dshv', artC: { wing: '#6b5a3a', edge: '#3e321c', axe: '#b8862e', axeEdge: '#7e5a16', op: .12 } },
  // ---- Україна: прапор, поле, вишиванка ----
  { id: 'ua_flag', group: 'ua', dark: true, ru: 'Украина · Флаг', uk: 'Україна · Прапор', bg: '#091222', text: '#e8edf6', base: '20,30,50', ink: '230,236,246', top: '#0c1830', bottom: '#070d18',
    blobs: ['rgba(0,87,183,.30)', 'rgba(255,213,0,.08)', 'rgba(0,87,183,.22)', 'rgba(255,213,0,.10)'],
    accent: '#ffcf33', sent: '#5b9cf0', recv: '#9a8ce0', done: '#3fb98a', late: '#e0697a', warn: '#e0b43a', p50: '#d6c13f', p75: '#e2873a', order: '#e6be3c',
    art: 'flag', artC: { blue: 'rgba(0,87,183,.30)', yellow: 'rgba(255,213,0,.11)', line: 'rgba(255,255,255,.05)' } },
  { id: 'ua_vysh_night', group: 'ua', dark: true, ru: 'Украина · Вышиванка ночь', uk: 'Україна · Вишиванка ніч', bg: '#120d0d', text: '#f0e9e6', base: '34,26,26', ink: '240,233,230', top: '#191212', bottom: '#0b0808',
    blobs: ['rgba(190,40,40,.26)', 'rgba(220,170,80,.08)', 'rgba(150,30,30,.20)', 'rgba(220,170,80,.08)'],
    accent: '#e0574a', sent: '#6b9cf0', recv: '#a99be0', done: '#4cbf8e', late: '#f0707a', warn: '#dcae46', p50: '#d6c13f', p75: '#e2873a', order: '#d4a24c',
    art: 'vyshyvanka', artC: { red: 'rgba(210,50,45,.55)', black: 'rgba(230,190,120,.30)' } },
  { id: 'ua_field', group: 'ua', dark: false, ru: 'Украина · Поле', uk: 'Україна · Поле', bg: '#eef2f8', text: '#16233a', base: '252,253,255', ink: '22,35,58', shade: '50,70,110', top: '#f7f9fd', bottom: '#f4efdc',
    blobs: ['rgba(0,87,183,.16)', 'rgba(255,213,0,.16)', 'rgba(0,87,183,.12)', 'rgba(255,213,0,.12)'],
    accent: '#0057b7', sent: '#2f6fc0', recv: '#6a5cc2', done: '#1f8f5c', late: '#c4404f', warn: '#a5780e', p50: '#8c860c', p75: '#c0621a', order: '#9e7a18',
    art: 'field', artC: { sky: 'rgba(0,87,183,.14)', gold: 'rgba(255,205,0,.28)', wheat: 'rgba(170,120,15,.36)' } },
  { id: 'ua_vysh', group: 'ua', dark: false, ru: 'Украина · Вышиванка', uk: 'Україна · Вишиванка', bg: '#f6f2ea', text: '#2a1f1c', base: '255,253,250', ink: '42,31,28', shade: '90,60,50', top: '#fbf9f4', bottom: '#efe8dc',
    blobs: ['rgba(180,38,30,.12)', 'rgba(40,40,40,.06)', 'rgba(180,38,30,.10)', 'rgba(200,160,90,.10)'],
    accent: '#b3261e', sent: '#2f6fc0', recv: '#6a5cc2', done: '#1f8f5c', late: '#c4404f', warn: '#a5780e', p50: '#8c860c', p75: '#c0621a', order: '#9e7a18',
    art: 'vyshyvanka', artC: { red: 'rgba(190,36,32,.5)', black: 'rgba(30,26,24,.4)' } },
];
const THEME_GROUPS = ['dshv', 'ua'];
const themeById = id => THEMES.find(x => x.id === id);
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(', ');
const STATUS_KEYS = ['accent', 'sent', 'recv', 'done', 'late', 'warn', 'p50', 'p75', 'order'];


function sceneRnd(seed) { return () => (seed = (seed * 9301 + 49297) % 233280) / 233280; }
function sceneStars(c, n, seed, maxY = ART_H) {
  const r = sceneRnd(seed); let s = '';
  for (let i = 0; i < n; i++) s += `<circle cx="${(r() * ART_W).toFixed(0)}" cy="${(r() * maxY).toFixed(0)}" r="${(0.6 + r() * 1.6).toFixed(1)}" fill="${c.star}" opacity="${(0.3 + r() * 0.7).toFixed(2)}"/>`;
  return s;
}
/** Хребты: несколько слоёв гор от дальнего к ближнему; луна или солнце; звёзды — если заданы. */
function artMountains(c) {
  const ridge = (base, amp, seed) => {
    const r = sceneRnd(seed); let d = `M0 ${ART_H} L0 ${base}`, y = base;
    for (let x = 0; x <= ART_W; x += 40) { y = Math.min(ART_H - 40, Math.max(base - amp, y + (r() - .5) * amp * .45)); d += ` L${x} ${y.toFixed(0)}`; }
    return d + ` L${ART_W} ${ART_H}Z`;
  };
  return svgWrap(`<defs><radialGradient id="glow"><stop offset="0" stop-color="${c.sun}" stop-opacity=".55"/><stop offset="1" stop-color="${c.sun}" stop-opacity="0"/></radialGradient></defs>
    ${c.star ? sceneStars(c, 140, 11, 560) : ''}
    <circle cx="1180" cy="250" r="260" fill="url(#glow)"/><circle cx="1180" cy="250" r="${c.sunR || 70}" fill="${c.sun}"/>
    <path d="${ridge(560, 220, 3)}" fill="${c.l1}"/><path d="${ridge(660, 200, 8)}" fill="${c.l2}"/>
    <path d="${ridge(760, 160, 21)}" fill="${c.l3}"/><path d="${ridge(860, 110, 34)}" fill="${c.l4}"/>`);
}
/** Северное сияние: размытые полотна света над тёмным горизонтом и звёзды. */
function artAurora(c) {
  const curtain = (y, amp, ph, col, w) => {
    let d = `M-50 ${y}`;
    for (let x = 0; x <= ART_W + 50; x += 50) d += ` L${x} ${(y + Math.sin(x / 210 + ph) * amp + Math.sin(x / 90 + ph * 2) * amp * .25).toFixed(0)}`;
    return `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" filter="url(#bl)"/>`;
  };
  return svgWrap(`<defs><filter id="bl" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="38"/></filter></defs>
    ${sceneStars(c, 180, 5)}
    ${curtain(300, 90, 0, c.a1, 120)}${curtain(380, 70, 1.7, c.a2, 90)}${curtain(250, 60, 3.1, c.a3, 70)}
    <path d="M0 ${ART_H} L0 880 Q400 820 800 870 T1600 850 L1600 ${ART_H}Z" fill="${c.ground}"/>`);
}
/** Звёздное небо: россыпь звёзд, полоса Млечного Пути и пара созвездий. */
function artStars(c) {
  const con = pts => `<path d="M${pts.map(p => p.join(' ')).join(' L')}" fill="none" stroke="${c.line}" stroke-width="1.2"/>` + pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="${c.star}"/>`).join('');
  return svgWrap(`<defs><filter id="mw"><feGaussianBlur stdDeviation="60"/></filter></defs>
    <path d="M-100 900 Q600 500 1700 80" stroke="${c.milky}" stroke-width="260" fill="none" filter="url(#mw)"/>
    ${sceneStars(c, 320, 17)}
    ${con([[180, 160], [260, 210], [330, 190], [400, 250], [470, 230], [520, 300]])}
    ${con([[1250, 640], [1320, 590], [1400, 610], [1450, 540], [1380, 500]])}`);
}
/** Топокарта: изолинии рельефа вокруг нескольких вершин. */
function artTopo(c) {
  const hill = (cx, cy, n, seed) => {
    const r = sceneRnd(seed); let s = '';
    const k = Array.from({ length: 6 }, () => r() * 2 * Math.PI);
    for (let i = 1; i <= n; i++) {
      const R = i * 34; let d = '';
      for (let a = 0; a <= 64; a++) {
        const t = a / 64 * 2 * Math.PI;
        const rr = R * (1 + .16 * Math.sin(3 * t + k[0]) + .1 * Math.sin(5 * t + k[1]) + .06 * Math.sin(2 * t + k[2] + i * .2));
        d += `${a ? 'L' : 'M'}${(cx + rr * Math.cos(t)).toFixed(0)} ${(cy + rr * .78 * Math.sin(t)).toFixed(0)}`;
      }
      s += `<path d="${d}Z" fill="none" stroke="${i % 5 ? c.line : c.major}" stroke-width="${i % 5 ? 1.3 : 2.2}"/>`;
    }
    return s;
  };
  return svgWrap(hill(260, 820, 14, 4) + hill(1350, 180, 12, 9) + hill(1450, 900, 8, 13) + hill(620, 120, 6, 2));
}
/** Бриз: слои мягких волн у нижнего края и солнце. */
function artSea(c) {
  const wave = (y, amp, len, ph, col) => {
    let d = `M0 ${ART_H} L0 ${y}`;
    for (let x = 0; x <= ART_W; x += 20) d += ` L${x} ${(y + Math.sin(x / len + ph) * amp).toFixed(1)}`;
    return `<path d="${d} L${ART_W} ${ART_H}Z" fill="${col}"/>`;
  };
  return svgWrap(`<defs><radialGradient id="sg"><stop offset="0" stop-color="${c.sun}" stop-opacity=".6"/><stop offset="1" stop-color="${c.sun}" stop-opacity="0"/></radialGradient></defs>
    <circle cx="360" cy="230" r="300" fill="url(#sg)"/><circle cx="360" cy="230" r="80" fill="${c.sun}"/>
    ${wave(640, 22, 120, 0, c.w1)}${wave(720, 26, 150, 1.3, c.w2)}${wave(800, 22, 110, 2.4, c.w3)}${wave(880, 18, 90, .7, c.w4)}`);
}
Object.assign(ART, { mountains: artMountains, aurora: artAurora, stars: artStars, topo: artTopo, sea: artSea });
const ST = { sent: '#6b9cf0', recv: '#a99be0', done: '#4cbf8e', late: '#ef6f80', warn: '#dcae46', p50: '#d6c13f', p75: '#e2873a', order: '#d4a24c' };
const STL = { sent: '#2f6fc0', recv: '#6a5cc2', done: '#1f8f5c', late: '#c4404f', warn: '#a5780e', p50: '#8c860c', p75: '#c0621a', order: '#9e7a18' };
THEMES.push(
  { id: 'sc_aurora', group: 'scene', dark: true, ru: 'Северное сияние', uk: 'Північне сяйво', bg: '#061015', text: '#e6f2f0', base: '14,30,36', ink: '226,242,240', top: '#071419', bottom: '#04090c',
    blobs: ['rgba(60,220,160,.22)', 'rgba(120,90,230,.14)', 'rgba(40,160,200,.20)', 'rgba(200,90,200,.10)'], accent: '#4fe0b0', ...ST,
    art: 'aurora', artC: { star: 'rgba(255,255,255,.55)', a1: 'rgba(70,230,170,.42)', a2: 'rgba(130,100,240,.34)', a3: 'rgba(60,190,230,.30)', ground: 'rgba(2,8,10,.85)' } },
  { id: 'sc_peaks_night', group: 'scene', dark: true, ru: 'Горы · Ночь', uk: 'Гори · Ніч', bg: '#0b1020', text: '#e8ebf5', base: '22,28,48', ink: '230,234,246', top: '#0e1428', bottom: '#070a14',
    blobs: ['rgba(90,120,230,.24)', 'rgba(170,190,255,.08)', 'rgba(120,100,220,.20)', 'rgba(240,220,160,.06)'], accent: '#8fa8ff', ...ST,
    art: 'mountains', artC: { star: 'rgba(255,255,255,.5)', sun: 'rgba(244,241,225,.75)', sunR: 54, l1: 'rgba(60,72,120,.55)', l2: 'rgba(40,50,92,.7)', l3: 'rgba(26,33,66,.85)', l4: 'rgba(14,19,40,.95)' } },
  { id: 'sc_sunset', group: 'scene', dark: true, ru: 'Закат', uk: 'Захід сонця', bg: '#1a0d14', text: '#f6ebe6', base: '46,24,34', ink: '246,235,230', top: '#24101a', bottom: '#10070b',
    blobs: ['rgba(255,120,80,.26)', 'rgba(255,190,90,.12)', 'rgba(190,60,120,.24)', 'rgba(110,80,200,.10)'], accent: '#ff8a5c', ...ST,
    art: 'mountains', artC: { sun: 'rgba(255,170,100,.42)', sunR: 90, l1: 'rgba(160,60,90,.45)', l2: 'rgba(110,40,75,.62)', l3: 'rgba(70,26,52,.8)', l4: 'rgba(36,14,28,.95)' } },
  { id: 'sc_stars', group: 'scene', dark: true, ru: 'Звёздное небо', uk: 'Зоряне небо', bg: '#05060f', text: '#e9eaf6', base: '16,18,36', ink: '233,234,246', top: '#070818', bottom: '#030308',
    blobs: ['rgba(120,110,255,.18)', 'rgba(80,160,255,.10)', 'rgba(170,110,240,.16)', 'rgba(255,200,140,.06)'], accent: '#a79bff', ...ST,
    art: 'stars', artC: { star: 'rgba(255,255,255,.6)', line: 'rgba(170,160,255,.28)', milky: 'rgba(150,140,255,.16)' } },
  { id: 'sc_peaks_day', group: 'scene', dark: false, ru: 'Горы · День', uk: 'Гори · День', bg: '#eaf1f8', text: '#15233a', base: '251,253,255', ink: '21,35,58', shade: '40,70,110', top: '#f4f8fc', bottom: '#e4edf5',
    blobs: ['rgba(80,150,230,.18)', 'rgba(120,200,180,.12)', 'rgba(80,120,220,.14)', 'rgba(255,210,140,.14)'], accent: '#2f7fd8', ...STL,
    art: 'mountains', artC: { sun: 'rgba(255,205,120,.45)', sunR: 64, l1: 'rgba(120,160,210,.28)', l2: 'rgba(90,135,190,.32)', l3: 'rgba(70,115,170,.36)', l4: 'rgba(55,95,150,.4)' } },
  { id: 'sc_topo', group: 'scene', dark: false, ru: 'Топокарта', uk: 'Топокарта', bg: '#f1efe6', text: '#262318', base: '253,252,247', ink: '38,35,24', shade: '80,70,40', top: '#f7f5ee', bottom: '#ebe7da',
    blobs: ['rgba(140,160,90,.16)', 'rgba(200,170,110,.14)', 'rgba(110,140,90,.12)', 'rgba(210,150,90,.10)'], accent: '#5f7d32', ...STL,
    art: 'topo', artC: { line: 'rgba(120,100,50,.13)', major: 'rgba(120,100,50,.24)' } },
  { id: 'sc_sea', group: 'scene', dark: false, ru: 'Бриз', uk: 'Бриз', bg: '#e9f4f7', text: '#11293a', base: '250,254,255', ink: '17,41,58', shade: '30,80,110', top: '#f3fafc', bottom: '#e0eff4',
    blobs: ['rgba(40,170,210,.18)', 'rgba(255,200,120,.14)', 'rgba(60,140,220,.14)', 'rgba(120,220,200,.12)'], accent: '#1689b8', ...STL,
    art: 'sea', artC: { sun: 'rgba(255,205,120,.5)', w1: 'rgba(60,170,210,.16)', w2: 'rgba(40,140,200,.2)', w3: 'rgba(30,115,180,.24)', w4: 'rgba(20,90,150,.28)' } },
);
THEME_GROUPS.push('scene');

const THEME_EN = {
  dark: 'Night', graphite: 'Graphite', olive: 'Khaki', ocean: 'Ocean', bordeaux: 'Bordeaux and gold', amethyst: 'Amethyst', emerald: 'Emerald',
  sunset: 'Sunset', steel: 'Steel', coffee: 'Coffee', cosmos: 'Cosmos', pine: 'Pine', plum: 'Plum', ruby: 'Ruby', teal: 'Turquoise',
  amber: 'Amber', oled: 'Black', fuchsia: 'Fuchsia', twilight: 'Twilight', nordic: 'Nordic', light: 'Day', sand: 'Parchment', mint: 'Mint',
  lavender: 'Lavender', cloud: 'Cloud', field: 'Field', sakura: 'Sakura', peach: 'Peach', ice: 'Ice', lemon: 'Lemon', paper: 'Paper',
  coral: 'Coral', sage: 'Sage', lilac: 'Lilac', sea: 'Sea', berry: 'Berry', linen: 'Linen', fog: 'Fog', violet: 'Violet', vanilla: 'Vanilla',
  dshv_bordo: 'Air Assault · Bordeaux', dshv_night: 'Air Assault · Night', dshv_day: 'Air Assault · Day', dshv_sand: 'Air Assault · Sand',
  ua_flag: 'Ukraine · Flag', ua_vysh_night: 'Ukraine · Embroidery night', ua_field: 'Ukraine · Field', ua_vysh: 'Ukraine · Embroidery',
};
if (typeof THEMES !== 'undefined') for (const x of THEMES) x.en = THEME_EN[x.id] || x.ru;
