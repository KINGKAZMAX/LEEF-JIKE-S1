import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import vm from 'node:vm';

// Keep the exported silhouettes, cores and eye geometry aligned with the Web catalogue.
const [sourcePath, outputDir] = process.argv.slice(2);
const html = readFileSync(sourcePath, 'utf8');
const begin = html.indexOf('const coreIcons = [');
const marker = 'window.LeefAvatarCatalog={agents,coreIcons,corePalettes,agentSVG,coreIconSVG};';
const end = html.indexOf(marker, begin);
if (begin < 0 || end < 0) throw new Error('The original LEEF avatar catalogue was not found.');
const context = {window: {}};
vm.runInNewContext(html.slice(begin, end + marker.length), context, {timeout: 1000});
const {agents, agentSVG} = context.window.LeefAvatarCatalog;

// Period (ms), lift (px), sway (px), tilt (degrees), scale variation.
const motion = {
  '灵感': [3800, 8, 4, 2.8, 0.030],
  '甜心': [4300, 7, 5, 2.2, 0.025],
  '眨眼': [3500, 8, 4, 2.8, 0.025],
  '出神': [5150, 7, 8, 3.2, 0.022],
  '晕乎': [3800, 6, 9, 6.0, 0.021],
  '探头': [4650, 5, 12, 3.5, 0.034],
  '心动': [3500, 9, 4, 2.4, 0.048],
  '安静': [5600, 5, 3, 1.1, 0.018],
  '开心': [3200, 11, 5, 4.8, 0.036],
  '躲猫猫': [4700, 10, 9, 2.8, 0.032],
  '好奇': [4450, 7, 9, 5.3, 0.022],
  '温柔': [5400, 7, 5, 2.0, 0.023],
};
if (agents.length !== Object.keys(motion).length || agents.some(({name}) => !motion[name])) {
  throw new Error('The project no longer contains the expected twelve LEEF portraits.');
}

function png(index, suffix) {
  const svg = agentSVG(index, 'k151-' + suffix)
    .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
    .replace('</defs>', '</defs><style>.lfa-shell-fill{opacity:.94}.lfa-core{filter:blur(2.2px)}</style>');
  return execFileSync('rsvg-convert', ['-w', '192', '-h', '192'], {input: svg, maxBuffer: 2000000});
}

function closedEyes(eyes) {
  const y = [...eyes.matchAll(/\bd="([^"]+)"/g)].flatMap(([, path]) =>
    (path.match(/-?\d+(?:\.\d+)?/g) || []).map(Number).filter((_, index) => index % 2 === 1));
  const middle = y.length ? (Math.min(...y) + Math.max(...y)) / 2 : 58;
  return '<g transform="translate(0 ' + middle + ') scale(1 .23) translate(0 ' + -middle + ')">' + eyes + '</g>';
}

const lines = ['#include "assets.h"', 'namespace leef {'];
const manifest = [];
function appendTexture(name, bytes) {
  lines.push('alignas(4) static const uint8_t ' + name + '[] = {');
  for (let offset = 0; offset < bytes.length; offset += 24) {
    lines.push('    ' + Array.from(bytes.subarray(offset, offset + 24)).join(',') + ',');
  }
  lines.push('};');
}

for (const [index, agent] of agents.entries()) {
  appendTexture('open' + index, png(index, 'open'));
  const eyes = agent.eyes;
  agent.eyes = closedEyes(eyes);
  appendTexture('closed' + index, png(index, 'closed'));
  agent.eyes = eyes;

  const slug = agent.en.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
  manifest.push({index, name: agent.name, file: String(index + 1).padStart(2, '0') + '-' + slug + '.gif',
    periodMs: motion[agent.name][0]});
}

lines.push('const Portrait portraits[portraitCount] = {');
for (const [index, agent] of agents.entries()) {
  const timing = motion[agent.name].map((value, i) => i === 0 ? String(value) : value.toFixed(3) + 'f');
  lines.push('    {' + JSON.stringify(agent.name) + ', {open' + index + ', sizeof(open' + index +
    ')}, {closed' + index + ', sizeof(closed' + index + ')}, ' + timing.join(', ') + '},');
}
lines.push('};', '}', '');
writeFileSync(join(outputDir, 'portraits.cpp'), lines.join('\n'));
writeFileSync(join(outputDir, 'portraits.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('Exported ' + manifest.length + ' LEEF portraits from the original Web catalogue.');
