// render_previews.js — renders the final review stills from the staged preview scene
// (run in the live cazh-assets session AFTER preview_cazh_assets.js).
//   ba --session cazh-assets script --timeout_ms 900000 --root /home/ronin/Projects/cazh \
//      /home/ronin/Projects/cazh/assets/baku/render_previews.js
const R = '/home/ronin/Projects/cazh/assets/baku/renders';
const SHOTS = [
  ['hero_board.png', 'HeroCam', 'Hero board'],
  ['tile_closeup.png', 'TileCam', 'Tile close-up'],
  ['shard_view.png', 'ShardCam', 'Shard view'],
  ['shard_macro.png', 'ShardMacroCam', 'Shard macro'],
  ['board_top.png', 'TopCam', 'Board top'],
];
const out = [];
for (const [file, cam] of SHOTS) {
  const r = await ba.render.frame({ path: `${R}/${file}`, camera: cam, engine: 'CYCLES', samples: 160 });
  out.push({ file, camera: cam, ms: Math.round(r.render_ms), mean_luma: +r.stats.mean_luma.toFixed(4), clipped_pct: +r.stats.clipped_pct.toFixed(3), width: r.width, height: r.height });
}
const sheet = await ba.render.contact_sheet({
  path: `${R}/contact_sheet.png`,
  images: [`${R}/hero_board.png`, `${R}/tile_closeup.png`, `${R}/shard_view.png`, `${R}/board_top.png`],
  cols: 2,
  tile_width: 800,
});
fs.write('assets/baku/renders/render_report.json', JSON.stringify({ renders: out, contact_sheet: { path: sheet.path, cells: sheet.cells, cols: sheet.cols, rows: sheet.rows } }, null, 2));
return { out, sheet: sheet.path };
