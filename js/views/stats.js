/* Stats view — personal analytics per game:
   personal best, 7-day moving average (vs the prior week), standard-deviation
   consistency score, a trend sparkline, and the per-tag correlation engine. */

import { el, mount } from '../util/dom.js';
import { navigate } from '../router.js';
import { GAME_META, summarize, tagCorrelation } from '../state/stats.js';
import { clearGame } from '../state/persistence.js';
import { confirmModal, toast } from '../ui/overlay.js';
import { signed } from '../util/format.js';

export function renderStats({ main }) {
  mount(main, el('div.view', {}, [
    el('div.section-head', {}, [
      el('div', {}, [
        el('div.eyebrow', {}, 'Self-competition'),
        el('h1.page-title', {}, 'Your focus stats'),
        el('p.page-sub', {}, 'Peak scores against a rolling 7-day average, timing consistency, and how your tags correlate with performance.'),
      ]),
    ]),
    el('div.grid', { id: 'statsGrid', style: { gap: 'var(--s6)' } }, el('div.empty', {}, el('div.spinner'))),
  ]));

  load();

  async function load() {
    const grid = document.getElementById('statsGrid');
    const blocks = [];
    for (const meta of Object.values(GAME_META)) {
      const s = await summarize(meta.id);
      const tags = await tagCorrelation(meta.id);
      blocks.push(gameBlock(meta, s, tags, load));
    }
    mount(grid, ...blocks);
  }
}

function gameBlock(meta, s, tags, reload) {
  const hasData = s.count > 0;
  const unit = meta.unit;

  const deltaEl = s.avgDelta != null
    ? el('span', { class: 'd ' + improved(meta, s.avgDelta) }, trendArrow(meta, s.avgDelta) + ' ' + Math.abs(Math.round(s.avgDelta)) + ' vs last week')
    : el('span.d.muted', {}, 'Building trend…');

  return el('div.card.card--pad', {}, [
    el('div.row.between.center', {}, [
      el('div.row.center.gap-3', {}, [
        el('div.game-icon', { style: { background: meta.soft, width: '44px', height: '44px', fontSize: '22px', margin: '0' } }, meta.emoji),
        el('div', {}, [
          el('h3', { style: { fontSize: 'var(--fs-lg)' } }, meta.name),
          el('div.muted', { style: { fontSize: 'var(--fs-sm)' } }, s.count + ' run' + (s.count === 1 ? '' : 's') + ' logged'),
        ]),
      ]),
      el('div.row.gap-2', {}, [
        el('button.btn.btn--sm', { onclick: () => navigate('/play/' + meta.id) }, 'Play'),
        hasData ? el('button.btn.btn--sm.btn--ghost', {
          onclick: async () => {
            if (await confirmModal({ title: 'Clear ' + meta.name + ' history?', message: 'This deletes all logged runs, the personal best, and the ghost for this game.', confirmText: 'Clear', danger: true })) {
              await clearGame(meta.id); toast(meta.name + ' history cleared', 'ok'); reload();
            }
          },
        }, 'Clear') : null,
      ]),
    ]),

    hasData ? el('div', {}, [
      el('div.stat-tiles', { style: { marginTop: 'var(--s5)' } }, [
        tile('Personal best', s.pb ? Math.round(s.pb.metric).toLocaleString() : '—', unit),
        tileWith('7-day average', s.avg7 != null ? Math.round(s.avg7).toLocaleString() : '—', unit, deltaEl),
        tile('Consistency', s.consistency != null ? s.consistency : '—', s.consistency != null ? '%' : ''),
        tile('Std deviation', s.stdev != null ? Math.round(s.stdev) : '—', s.stdev != null ? 'ms' : ''),
      ]),
      sparkline(s.trend, meta),
      tags.length ? tagBars(meta, tags) : null,
    ]) : el('div.empty', { style: { padding: 'var(--s8)' } }, [
      el('p.muted', {}, 'No runs yet.'),
      el('button.btn.btn--primary.btn--sm.mt-4', { onclick: () => navigate('/play/' + meta.id) }, 'Play ' + meta.short),
    ]),
  ]);
}

function tile(k, v, unit) {
  return el('div.stat-tile', {}, [
    el('div.k', {}, k),
    el('div.v', {}, [String(v), unit ? el('small', {}, ' ' + unit) : null]),
  ]);
}
function tileWith(k, v, unit, extra) {
  return el('div.stat-tile', {}, [
    el('div.k', {}, k),
    el('div.v', {}, [String(v), unit ? el('small', {}, ' ' + unit) : null]),
    extra,
  ]);
}

function improved(meta, delta) {
  // For 'lower is better', a negative delta (avg went down) is improvement.
  const better = meta.better === 'lower' ? delta < 0 : delta > 0;
  return better ? 'delta-up' : 'delta-down';
}
function trendArrow(meta, delta) {
  const better = meta.better === 'lower' ? delta < 0 : delta > 0;
  return better ? '▲' : '▼';
}

function sparkline(trend, meta) {
  if (!trend || trend.length < 2) return null;
  const w = 100, h = 30, pad = 2;
  const min = Math.min(...trend), max = Math.max(...trend);
  const range = max - min || 1;
  const pts = trend.map((v, i) => {
    const x = pad + (i / (trend.length - 1)) * (w - 2 * pad);
    const norm = (v - min) / range;
    const y = meta.better === 'lower' ? pad + norm * (h - 2 * pad) : h - pad - norm * (h - 2 * pad);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return el('div', { style: { marginTop: 'var(--s5)' }, html:
    `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="width:100%;height:44px;overflow:visible" aria-label="Recent trend">
       <polyline points="${pts}" fill="none" stroke="${meta.glow}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
     </svg>` });
}

function tagBars(meta, tags) {
  const vals = tags.map((t) => t.avg);
  const max = Math.max(...vals), min = Math.min(...vals);
  const range = max - min || 1;
  return el('div', { style: { marginTop: 'var(--s6)' } }, [
    el('div.eyebrow', { style: { marginBottom: 'var(--s3)' } }, 'Tag correlation'),
    ...tags.map((t) => {
      const norm = meta.better === 'lower' ? 1 - (t.avg - min) / range : (t.avg - min) / range;
      const width = 30 + norm * 70;
      return el('div.row.center.gap-3', { style: { marginBottom: '8px' } }, [
        el('div', { style: { width: '110px', fontSize: 'var(--fs-sm)', fontWeight: '600' } }, '#' + t.tag),
        el('div', { style: { flex: '1', height: '10px', background: 'var(--surface-2)', borderRadius: '999px', overflow: 'hidden' } },
          el('div', { style: { width: width + '%', height: '100%', background: meta.glow, borderRadius: '999px' } })),
        el('div.mono', { style: { width: '64px', textAlign: 'right', fontSize: 'var(--fs-sm)' } }, Math.round(t.avg) + ' ' + meta.unit),
      ]);
    }),
  ]);
}
