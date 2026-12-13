const DEFAULTS = {
  enabled: true, intensity: 70, size: 30, blur: 60, saturation: 140,
  smooth: 55, fps: 30, darkOnly: false, showButton: true
};
const SLIDERS = { intensity: '%', size: '%', blur: 'px', saturation: '%', smooth: '%' };
const $ = (id) => document.getElementById(id);

let cfg = { ...DEFAULTS };
let saveTimer = null;

function save(partial) {
  Object.assign(cfg, partial);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => chrome.storage.local.set(partial), 40);
}

function paintSlider(id) {
  const el = $(id);
  const p = ((el.value - el.min) / (el.max - el.min)) * 100;
  el.style.setProperty('--p', p + '%');
  $('o-' + id).textContent = el.value + SLIDERS[id];
}

function paintPreview() {
  const root = document.documentElement.style;
  // the preview "video" is ~5x smaller than a real player, so scale blur down
  root.setProperty('--halo-blur', cfg.blur / 5 + 'px');
  root.setProperty('--halo-scale', 1 + cfg.size / 100);
  root.setProperty('--halo-opacity', cfg.intensity / 100);
  root.setProperty('--halo-sat', cfg.saturation + '%');
  $('stage').classList.toggle('off', !cfg.enabled);
}

function render() {
  $('enabled').checked = cfg.enabled;
  $('darkOnly').checked = cfg.darkOnly;
  $('showButton').checked = cfg.showButton;
  for (const id of Object.keys(SLIDERS)) { $(id).value = cfg[id]; paintSlider(id); }
  document.querySelectorAll('input[name="fps"]').forEach((r) => { r.checked = +r.value === cfg.fps; });
  paintPreview();
}

function wire() {
  $('enabled').addEventListener('change', (e) => { save({ enabled: e.target.checked }); paintPreview(); });
  for (const id of Object.keys(SLIDERS)) {
    $(id).addEventListener('input', (e) => {
      paintSlider(id);
      save({ [id]: +e.target.value });
      paintPreview();
    });
  }
  document.querySelectorAll('input[name="fps"]').forEach((r) =>
    r.addEventListener('change', () => save({ fps: +r.value })));
  $('darkOnly').addEventListener('change', (e) => save({ darkOnly: e.target.checked }));
  $('showButton').addEventListener('change', (e) => save({ showButton: e.target.checked }));
  $('reset').addEventListener('click', () => {
    cfg = { ...DEFAULTS };
    chrome.storage.local.set(DEFAULTS);
    render();
  });
}

chrome.storage.local.get(DEFAULTS, (items) => {
  cfg = { ...DEFAULTS, ...items };
  render();
  wire();
});
