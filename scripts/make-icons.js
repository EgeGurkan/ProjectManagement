// Uygulama ikonunu (Kule logosu) uretir: assets/icon-only.png, icon-foreground.png, icon-background.png
const fs = require('fs');
const sharp = require('sharp');

const defs = `<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#16224a"/><stop offset="0.55" stop-color="#0b1020"/><stop offset="1" stop-color="#1b1145"/></linearGradient>
  <radialGradient id="glow" cx="0.5" cy="0.42" r="0.55"><stop offset="0" stop-color="#4cc2ff" stop-opacity="0.38"/><stop offset="1" stop-color="#4cc2ff" stop-opacity="0"/></radialGradient>
  <linearGradient id="tw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fe0ff"/><stop offset="0.5" stop-color="#4cc2ff"/><stop offset="1" stop-color="#3a63d8"/></linearGradient>
  <linearGradient id="tw2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7b8cff"/><stop offset="1" stop-color="#3a3fb8"/></linearGradient>
  <filter id="sh" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="18"/></filter>
</defs>`;

let wins = '';
for (let r = 0; r < 7; r++) for (let c = 0; c < 2; c++) {
  wins += `<rect x="${558 + c * 58}" y="${290 + r * 58}" width="30" height="30" rx="7" fill="#fff" opacity="${r % 3 === 1 && c === 0 ? 0.95 : 0.45}"/>`;
}
const tower = `
  <g>
    <ellipse cx="512" cy="760" rx="230" ry="26" fill="#4cc2ff" opacity="0.25" filter="url(#sh)"/>
    <rect x="330" y="420" width="88" height="320" rx="16" fill="url(#tw2)" opacity="0.95"/>
    <rect x="428" y="420" width="88" height="320" rx="16" fill="url(#tw2)" opacity="0.8"/>
    <rect x="536" y="246" width="150" height="494" rx="20" fill="url(#tw)"/>
    <line x1="611" y1="196" x2="611" y2="246" stroke="#9fe0ff" stroke-width="10" stroke-linecap="round"/>
    <circle cx="611" cy="190" r="11" fill="#fff"/>
    ${wins}
    <path d="M296 764h432" stroke="#c4d4ee" stroke-width="14" stroke-linecap="round"/>
  </g>`;

const svg = (body, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">${defs}${bg}${body}</svg>`;
const bgLayer = `<rect width="1024" height="1024" fill="url(#bg)"/><rect width="1024" height="1024" fill="url(#glow)"/>`;

fs.mkdirSync('assets', { recursive: true });
const out = (name, s) => sharp(Buffer.from(s)).png().toFile(`assets/${name}.png`);
Promise.all([
  out('icon-only', svg(tower, bgLayer)),
  out('icon-foreground', svg(tower, '')),
  out('icon-background', svg('', bgLayer)),
]).then(() => console.log('ikonlar hazir'));
