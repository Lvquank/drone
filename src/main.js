import '@fontsource/barlow/vietnamese-400.css';
import '@fontsource/barlow/vietnamese-500.css';
import '@fontsource/barlow/vietnamese-600.css';
import '@fontsource/barlow/vietnamese-700.css';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './styles.css';
import { createAudioEngine } from './audio.js';
import { COURSES } from './courses.js';
import { canInteract, createFlight, interactFlight, startFlight, updateFlight } from './flight.js';
import { createGamepad, normalizeGamepadSettings } from './gamepad.js';
import { LANG_STORAGE_KEY, TRANSLATIONS, getCourseCopy } from './i18n.js';
import { icon } from './icons.js';
import { drawRadar } from './radar.js';
import { createScene } from './scene.js';

const cameraIds = ['follow', 'fpv', 'ground'];
const envIds = ['day', 'sunset', 'night'];
const guideKey = 'hera-flight-lab/guide-v1';
const gamepadKey = 'hera-flight-lab/gamepad-v1';
const envKey = 'hera-flight-lab/env-v1';
const soundKey = 'hera-flight-lab/sound-v1';
const recordsKey = 'hera-flight-lab/records-v1';
const DISPLAY_SPECS = [
  { key: 'showTrail', storageKey: 'hera-flight-lab/trail-v1', btn: '#trail-toggle', input: '#trail-setting', labelKey: 'trailLabel', titleKey: 'trailTitle' },
  { key: 'showGuides', storageKey: 'hera-flight-lab/guides-v1', btn: '#guides-toggle', input: '#guides-setting', labelKey: 'guidesLabel', titleKey: 'guidesTitle' },
];

function readStorage(key) {
  try { return JSON.parse(localStorage.getItem(key)); }
  catch { return null; }
}

function writeStorage(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* Preferences remain available during this visit. */ }
}

let lang = readStorage(LANG_STORAGE_KEY) === 'en' ? 'en' : 'vi';
const t = () => TRANSLATIONS[lang];

const keyRow = ([label, keys]) => `<li><span>${label}</span><span class="key-group">${keys.map((key) => `<kbd>${key}</kbd>`).join('')}</span></li>`;

const stat = (symbol, labelKey, name, units) => `<div class="stat">
  <span class="stat-icon">${icon(symbol)}</span><div><span class="stat-label" data-stat-label="${labelKey}"></span>
  <div class="stat-reading"><span id="${name}"></span>${units ? `<small>${units}</small>` : ''}</div></div></div>`;

const courseCard = (course) => `<button class="course-card" type="button" data-course="${course.id}" aria-pressed="false">
  <canvas class="course-art" width="190" height="122" aria-hidden="true"></canvas>
  <span class="course-caption"><span class="course-number"></span><span class="course-title"></span></span>
  <span class="course-arrow">${icon('chevron')}</span>
</button>`;

const joystick = (id, key) => `<div class="stick-group">
  <div class="stick" id="${id}" role="group">
    <span class="stick-mark up">↑</span><span class="stick-mark down">↓</span>
    <span class="stick-mark left">←</span><span class="stick-mark right">→</span><span class="stick-knob"></span>
  </div><span class="stick-label" data-stick-label="${key}"></span>
</div>`;

const closeButton = `<button class="icon-button" type="button" data-close>${icon('close')}</button>`;

document.querySelector('#app').innerHTML = `<header class="site-header">
  <div class="shell topbar">
    <a class="brand" href="#main" aria-label="HERA Flight Lab">
      <img class="brand-mark" src="${import.meta.env.BASE_URL}hera-mark.svg" width="36" height="36" alt="">
      <span class="brand-name">HERA<span>FLIGHT LAB</span></span>
    </a>
    <nav class="header-actions" id="header-nav">
      <div class="lang-switch" id="lang-switch" role="group">
        <button class="lang-button" type="button" data-lang="vi" aria-pressed="${lang === 'vi'}">VI</button>
        <button class="lang-button" type="button" data-lang="en" aria-pressed="${lang === 'en'}">EN</button>
      </div>
      <button id="open-help" class="header-button" type="button">${icon('help')}<span></span></button>
      <button id="open-settings" class="icon-button header-settings" type="button">${icon('settings')}</button>
    </nav>
  </div>
</header>
<main class="shell" id="main">
  <div class="page-intro">
    <h1 id="page-heading"></h1>
  </div>
  <div class="dashboard">
    <section class="simulator panel" id="simulator" aria-labelledby="flight-heading">
      <header class="sim-toolbar">
        <div class="sim-identity"><span class="status-dot" aria-hidden="true"></span><h2 id="flight-heading"></h2></div>
        <div class="toolbar-actions" role="group" hidden>
          <button id="mode-toggle" class="tool-button" type="button">Angle</button>
          <button id="wind-toggle" class="tool-button" type="button" aria-pressed="false">${icon('wind')}<span></span></button>
          <button id="change-camera" class="tool-button" type="button">${icon('camera')}<span id="camera-name"></span></button>
          <button id="open-gamepad" class="tool-button" type="button" aria-haspopup="dialog">${icon('gamepad')}<span class="gamepad-label"></span><span class="gamepad-short" aria-hidden="true"></span></button>
          <button id="pause-flight" class="icon-button" type="button">${icon('pause')}</button>
          <button id="reset-flight" class="icon-button" type="button">${icon('reset')}</button>
          <button id="exit-flight" class="icon-button" type="button">${icon('close')}</button>
        </div>
      </header>
      <div class="viewport" id="viewport">
        <canvas id="scene" role="img"></canvas>
        <div class="viewport-shade" aria-hidden="true"></div>
        <div class="viewport-top">
          <div class="objective"><span class="objective-icon">${icon('target')}</span><div><div class="objective-meta"><span id="objective-meta-label"></span> <span id="objective-count"></span></div><strong id="objective-title" aria-live="polite"></strong><p id="objective-details" hidden></p></div></div>
          <div class="hud-right">
            <div class="state-stack">
              <div class="collision-count" id="collision-count" hidden>${icon('alert')}<span></span></div>
              <div class="flight-state" id="flight-state"><span aria-hidden="true"></span><strong id="state-label"></strong></div>
            </div>
            <div class="hud-quick-controls">
              <button id="trail-toggle" class="hud-chip" type="button" aria-pressed="true">${icon('trail')}<span></span></button>
              <button id="guides-toggle" class="hud-chip" type="button" aria-pressed="true">${icon('guide')}<span></span></button>
              <button id="env-toggle" class="hud-chip" type="button">${icon('sun')}<span></span></button>
              <button id="sound-toggle" class="hud-chip" type="button" aria-pressed="true">${icon('volume')}</button>
            </div>
          </div>
        </div>
        <div class="fpv-hud" id="fpv-hud" aria-hidden="true" hidden>
          <svg viewBox="0 0 360 220" preserveAspectRatio="xMidYMid meet">
            <g id="fpv-horizon" transform="translate(180 110)">
              <line x1="-84" y1="0" x2="-24" y2="0" />
              <line x1="24" y1="0" x2="84" y2="0" />
              <line x1="-38" y1="-22" x2="-14" y2="-22" />
              <line x1="14" y1="-22" x2="38" y2="-22" />
              <line x1="-38" y1="22" x2="-14" y2="22" stroke-dasharray="4 3" />
              <line x1="14" y1="22" x2="38" y2="22" stroke-dasharray="4 3" />
            </g>
            <path class="fpv-reticle" d="M168 110h7l5 5 5-5h7M180 99v4" />
            <g class="fpv-box">
              <rect x="148" y="10" width="64" height="20" rx="4" />
              <text id="fpv-hdg" x="180" y="24" text-anchor="middle">090°</text>
            </g>
            <g class="fpv-box">
              <rect x="14" y="92" width="60" height="36" rx="5" />
              <text id="fpv-alt-label" class="fpv-sub" x="44" y="105" text-anchor="middle">ALT</text>
              <text id="fpv-alt" x="44" y="121" text-anchor="middle">0.0 m</text>
            </g>
            <g class="fpv-box">
              <rect x="286" y="92" width="60" height="36" rx="5" />
              <text id="fpv-spd-label" class="fpv-sub" x="316" y="105" text-anchor="middle">SPD</text>
              <text id="fpv-spd" x="316" y="121" text-anchor="middle">0.0</text>
            </g>
            <g id="fpv-wind-box" class="fpv-box" hidden>
              <rect x="134" y="186" width="92" height="22" rx="5" />
              <text id="fpv-wind-text" x="180" y="201" text-anchor="middle"></text>
            </g>
          </svg>
        </div>
        <div class="flight-notice" id="flight-notice" aria-live="polite" hidden></div>
        <div class="flight-alert" id="flight-alert" role="alert" aria-live="assertive" hidden>${icon('alert')}<span id="alert-text"></span></div>
        <div class="flight-debrief" id="flight-debrief" role="region" aria-labelledby="debrief-title" hidden>
          <div class="debrief-top">
            <div class="debrief-grade-badge" id="debrief-grade">S</div>
            <div class="debrief-head">
              <div class="debrief-title-row"><strong id="debrief-title"></strong><span class="debrief-record-tag" id="debrief-record-tag" hidden></span></div>
              <div class="debrief-score-line"><span id="debrief-score"></span><small id="debrief-grade-label"></small></div>
            </div>
          </div>
          <div class="debrief-metrics">
            <div><span id="debrief-time-label"></span><strong id="debrief-time"></strong></div>
            <div><span id="debrief-acc-label"></span><strong id="debrief-acc"></strong></div>
            <div><span id="debrief-err-label"></span><strong id="debrief-err"></strong></div>
            <div><span id="debrief-hits-label"></span><strong id="debrief-hits"></strong></div>
          </div>
          <div class="debrief-actions">
            <button id="debrief-restart" class="primary-button" type="button">${icon('reset')}<span></span></button>
            <button id="debrief-inspect" class="debrief-secondary" type="button"></button>
          </div>
        </div>
        <div class="viewport-bottom">
          <div class="flight-actions">
            <button class="primary-button" id="flight-action" type="button"></button>
            <button class="payload-button" id="payload-action" type="button" hidden></button>
          </div>
          <div class="radar"><div class="radar-heading"><span id="radar-title"></span></div><canvas width="260" height="150" id="radar" role="img"></canvas></div>
        </div>
      </div>
      <div class="telemetry" id="telemetry">
        ${stat('altitude', 'altitude', 'altitude', 'm')}${stat('speed', 'speed', 'speed', 'm/s')}
        ${stat('compass', 'heading', 'heading', '°')}${stat('timer', 'elapsed', 'elapsed', '')}
      </div>
      <section class="touch-controls" id="touch-controls">
        ${joystick('left-stick', 'left')}
        <div class="touch-center"><button id="touch-payload" class="touch-payload" type="button" hidden>${icon('box')}<span></span></button></div>
        ${joystick('right-stick', 'right')}
      </section>
      <dialog id="first-guide" class="dialog" aria-labelledby="first-guide-title">
        <div class="dialog-top"><h2 id="first-guide-title"></h2>${closeButton}</div>
        <p id="first-guide-body"></p>
        <ul class="key-list dialog-keys first-guide-keys"></ul>
        <p class="touch-instructions first-guide-touch"></p>
        <p class="guide-rescue" hidden></p>
        <button id="dismiss-first-guide" class="primary-button" type="button" autofocus>${icon('play')}<span></span></button>
      </dialog>
      <dialog id="gamepad-dialog" class="dialog" aria-labelledby="gamepad-title">
        <div class="dialog-top"><h2 id="gamepad-title"></h2>${closeButton}</div>
        <p id="gamepad-help"></p>
        <p class="gamepad-status" id="gamepad-status" role="status"></p>
        <details id="gamepad-mapping" class="gamepad-mapping">
          <summary id="gamepad-mapping-summary"></summary>
          <div id="gamepad-bindings"></div>
          <button id="gamepad-defaults" class="text-button" type="button"></button>
        </details>
      </dialog>
    </section>
    <aside class="side-panels" id="side-panels">
      <section class="panel course-panel" aria-labelledby="course-heading">
        <div class="panel-heading"><span>${icon('layers')}</span><h2 id="course-heading"></h2></div>
        <div class="course-list">${COURSES.map(courseCard).join('')}</div>
        <p class="course-info" id="course-description"></p>
        <p class="course-record" id="course-record" hidden>${icon('award')}<span></span></p>
        <button class="text-button" id="open-plan" type="button">${icon('map')}<span></span>${icon('chevron')}</button>
      </section>
      <section class="panel key-panel" aria-labelledby="key-heading">
        <div class="panel-heading"><span>${icon('keyboard')}</span><h2 id="key-heading"></h2></div>
        <ul class="key-list" id="side-key-list"></ul>
        <p class="touch-instructions" id="side-touch-instructions"></p>
        <button class="text-button" id="open-shortcuts" type="button">${icon('help')}<span></span>${icon('chevron')}</button>
      </section>
    </aside>
  </div>
</main>
<dialog id="help-dialog" class="dialog" aria-labelledby="help-title">
  <div class="dialog-top"><h2 id="help-title"></h2>${closeButton}</div>
  <p id="help-intro"></p>
  <ul class="key-list dialog-keys" id="help-key-list"></ul>
  <p id="help-mobile"></p>
  <p id="help-gamepad"></p>
</dialog>
<dialog id="settings-dialog" class="dialog" aria-labelledby="settings-title">
  <div class="dialog-top"><h2 id="settings-title"></h2>${closeButton}</div>
  <label class="setting"><span><strong id="wind-setting-title"></strong><small id="wind-setting-desc"></small></span><input type="checkbox" role="switch" id="wind-setting"></label>
  <label class="setting"><span><strong id="acro-setting-title"></strong><small id="acro-setting-desc"></small></span><input type="checkbox" role="switch" id="inertia-setting"></label>
  <label class="setting"><span><strong id="sound-setting-title"></strong><small id="sound-setting-desc"></small></span><input type="checkbox" role="switch" id="sound-setting"></label>
  <label class="setting"><span><strong id="trail-setting-title"></strong><small id="trail-setting-desc"></small></span><input type="checkbox" role="switch" id="trail-setting"></label>
  <label class="setting"><span><strong id="guides-setting-title"></strong><small id="guides-setting-desc"></small></span><input type="checkbox" role="switch" id="guides-setting"></label>
  <label class="setting"><strong id="camera-setting-title"></strong><select id="camera-setting">${cameraIds.map((id) => `<option value="${id}"></option>`).join('')}</select></label>
  <label class="setting"><strong id="env-setting-title"></strong><select id="env-setting">${envIds.map((id) => `<option value="${id}"></option>`).join('')}</select></label>
</dialog>
<dialog id="plan-dialog" class="dialog plan-dialog" aria-labelledby="plan-title">
  <div class="dialog-top"><h2 id="plan-title"></h2>${closeButton}</div>
  <p id="plan-dimensions"></p>
  <canvas id="plan-image" role="img" hidden></canvas>
  <p id="plan-error" hidden></p>
  <a class="text-button" id="plan-download" download>${icon('map')}<span></span></a>
</dialog>`;

const $ = (selector) => document.querySelector(selector);
const canvas = $('#scene');
const simulator = $('#simulator');
const radar = $('#radar');
const courseCards = [...document.querySelectorAll('.course-card')];
const action = $('#flight-action');
const payloadAction = $('#payload-action');
const touchPayload = $('#touch-payload');
const notice = $('#flight-notice');
const flightAlert = $('#flight-alert');
const flightDebrief = $('#flight-debrief');
const fpvHud = $('#fpv-hud');
const collisionCount = $('#collision-count');
const firstGuide = $('#first-guide');
const gamepadDialog = $('#gamepad-dialog');
const windSetting = $('#wind-setting');
const inertiaSetting = $('#inertia-setting');
const soundSetting = $('#sound-setting');
const keys = new Set();
const movementKeys = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
const leftStick = createStick($('#left-stick'));
const rightStick = createStick($('#right-stick'));
let gamepadSettings = normalizeGamepadSettings(readStorage(gamepadKey));
const gamepad = createGamepad(gamepadSettings);
let activeCourse = COURSES[0];
let flight = createFlight(activeCourse);
let cameraIndex = 0;
let envIndex = Math.max(0, envIds.indexOf(readStorage(envKey) || 'day'));
const audio = createAudioEngine(readStorage(soundKey) !== false);
const displayOptions = Object.fromEntries(DISPLAY_SPECS.map(({ key, storageKey }) => [key, readStorage(storageKey) !== false]));
let records = readStorage(recordsKey) || {};
let debriefDismissed = false;
let lastFlightSaved = false;
let isNewRecord = false;
let guideSeen = readStorage(guideKey) === true;
let sessionOpen = false;
let enteringSession = false;
let nativeFullscreen = false;
let scene;
let sceneFailed = false;
let lastUI = '';
let uiAt = 0;
let lastGamepadStatus = '';

function saveRecordIfBest(course, summary) {
  if (!summary) return false;
  const prev = records[course.id];
  const better = !prev || summary.score > prev.score || (summary.score === prev.score && summary.elapsed < prev.elapsed);
  if (better) {
    records = {
      ...records,
      [course.id]: { score: summary.score, grade: summary.grade, elapsed: summary.elapsed },
    };
    writeStorage(recordsKey, records);
    refreshCourseRecord();
  }
  return better;
}

function refreshCourseRecord() {
  const rec = records[activeCourse.id];
  const el = $('#course-record');
  if (!rec) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.querySelector('span').textContent = t().debrief.bestRecord(rec.score, rec.grade, elapsedLabel(rec.elapsed));
}

try {
  scene = createScene(canvas);
} catch (error) {
  console.warn('Không thể khởi tạo khung cảnh 3D.', error);
  sceneFailed = true;
}

function selectCourse(course) {
  activeCourse = course;
  flight = createFlight(course);
  debriefDismissed = false;
  lastFlightSaved = false;
  isNewRecord = false;
  clearInput();
  audio.update(flight, {});
  scene?.setCourse(course);
  for (const card of courseCards) card.setAttribute('aria-pressed', String(card.dataset.course === course.id));
  $('#course-description').textContent = getCourseCopy(course, 0, lang).description;
  refreshCourseRecord();
  lastUI = '';
  refreshUI();
}

function setCamera(index) {
  cameraIndex = index;
  const id = cameraIds[index];
  const label = t().cameraModes[id];
  scene?.setCamera(id);
  $('#camera-name').textContent = label;
  $('#camera-setting').value = id;
  $('#change-camera').setAttribute('aria-label', t().cameraAria(label));
  lastUI = '';
  refreshUI();
}

function setEnvironment(index) {
  envIndex = (index + envIds.length) % envIds.length;
  const id = envIds[envIndex];
  const label = t().envModes[id];
  writeStorage(envKey, id);
  scene?.setEnvironment(id);
  const btn = $('#env-toggle');
  const iconName = id === 'day' ? 'sun' : id === 'sunset' ? 'sunset' : 'moon';
  btn.innerHTML = `${icon(iconName)}<span>${label}</span>`;
  btn.title = t().envTitle(label);
  btn.setAttribute('aria-label', t().envTitle(label));
  $('#env-setting').value = id;
}

function setSoundEnabled(next) {
  audio.setEnabled(next);
  writeStorage(soundKey, audio.enabled);
  soundSetting.checked = audio.enabled;
  const btn = $('#sound-toggle');
  btn.setAttribute('aria-pressed', String(audio.enabled));
  btn.innerHTML = icon(audio.enabled ? 'volume' : 'muted');
  const label = audio.enabled ? t().soundOn : t().soundOff;
  btn.title = label;
  btn.setAttribute('aria-label', label);
}

function syncDisplayOption(spec, nextValue = displayOptions[spec.key]) {
  const enabled = Boolean(nextValue);
  displayOptions[spec.key] = enabled;
  writeStorage(spec.storageKey, enabled);
  const copy = t();
  const label = copy[spec.labelKey];
  const tip = copy[spec.titleKey](enabled);
  const btn = $(spec.btn);
  btn.setAttribute('aria-pressed', String(enabled));
  btn.querySelector('span').textContent = label;
  btn.title = tip;
  btn.setAttribute('aria-label', tip);
  $(spec.input).checked = enabled;
}

function setDisplayOption(key, nextValue) {
  const spec = DISPLAY_SPECS.find((item) => item.key === key);
  if (!spec) return;
  syncDisplayOption(spec, nextValue);
  scene?.setDisplayOptions(displayOptions);
  drawRadar(radar, activeCourse, flight, displayOptions);
}

function clearInput() {
  keys.clear();
  leftStick.reset();
  rightStick.reset();
}

function syncFlightOptions() {
  const copy = t();
  const mode = $('#mode-toggle');
  mode.textContent = inertiaSetting.checked ? 'Acro' : 'Angle';
  mode.setAttribute('aria-label', copy.modeAria(mode.textContent));
  mode.setAttribute('aria-pressed', String(inertiaSetting.checked));
  mode.title = copy.modeTitle;
  const wind = $('#wind-toggle');
  wind.setAttribute('aria-pressed', String(windSetting.checked));
  wind.title = windSetting.checked ? copy.windOn : copy.windOff;
}

function syncLanguageCopy() {
  const copy = t();
  document.documentElement.lang = lang;
  document.title = copy.docTitle;
  for (const button of document.querySelectorAll('.lang-button')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  }
  $('#lang-switch').setAttribute('aria-label', copy.langLabel);
  $('#header-nav').setAttribute('aria-label', copy.navLabel);
  $('#open-help span').textContent = copy.helpButton;
  $('#open-settings').setAttribute('aria-label', copy.settingsButton);
  $('#open-settings').title = copy.settingsButton;
  $('#page-heading').textContent = copy.pageHeading;
  $('#flight-heading').textContent = copy.cockpitHeading;
  $('.toolbar-actions').setAttribute('aria-label', copy.toolbarLabel);
  $('#wind-toggle span').textContent = copy.windLabel;
  $('#change-camera').title = copy.cameraTitle;
  $('#open-gamepad .gamepad-short').textContent = copy.gamepadShort;
  $('#reset-flight').setAttribute('aria-label', copy.resetLabel);
  $('#reset-flight').title = copy.resetTitle;
  $('#exit-flight').setAttribute('aria-label', copy.exitLabel);
  $('#exit-flight').title = copy.exitTitle;
  $('#scene').setAttribute('aria-label', copy.sceneAria);
  $('#radar').setAttribute('aria-label', copy.radarAria);
  $('#radar-title').textContent = copy.radarTitle;
  $('#objective-meta-label').textContent = copy.objectiveLabel;
  $('#telemetry').setAttribute('aria-label', copy.cockpitHeading);
  for (const el of document.querySelectorAll('[data-stat-label]')) {
    el.textContent = copy.stats[el.dataset.statLabel];
  }
  $('#touch-controls').setAttribute('aria-label', copy.touchAria);
  $('#left-stick').setAttribute('aria-label', copy.leftStickAria);
  $('#right-stick').setAttribute('aria-label', copy.rightStickAria);
  $('[data-stick-label="left"]').textContent = copy.leftStickLabel;
  $('[data-stick-label="right"]').textContent = copy.rightStickLabel;
  for (const btn of document.querySelectorAll('[data-close]')) btn.setAttribute('aria-label', copy.closeLabel);

  $('#first-guide-title').textContent = copy.firstGuideTitle;
  $('#first-guide-body').textContent = copy.firstGuideBody;
  $('.first-guide-keys').innerHTML = copy.shortcuts.map(keyRow).join('');
  $('.first-guide-touch').textContent = copy.firstGuideTouch;
  $('.guide-rescue').textContent = copy.firstGuideRescue;
  $('#dismiss-first-guide span').textContent = copy.playLabels.ready;

  $('#gamepad-title').textContent = copy.gamepadTitle;
  $('#gamepad-help').textContent = copy.gamepadHelp;
  $('#gamepad-mapping-summary').textContent = copy.gamepadMappingSummary;
  $('#gamepad-defaults').textContent = copy.gamepadDefaults;

  $('#side-panels').setAttribute('aria-label', copy.sideAria);
  $('#course-heading').textContent = copy.coursesHeading;
  courseCards.forEach((card, index) => {
    card.querySelector('.course-number').textContent = copy.lessonPrefix(index + 1);
    card.querySelector('.course-title').textContent = getCourseCopy(COURSES[index], 0, lang).title;
  });
  $('#course-description').textContent = getCourseCopy(activeCourse, 0, lang).description;
  $('#open-plan span').textContent = copy.openPlanLabel;
  $('#key-heading').textContent = copy.controlsHeading;
  $('#side-key-list').innerHTML = copy.shortcuts.map(keyRow).join('');
  $('#side-touch-instructions').textContent = copy.touchSummary;
  $('#open-shortcuts span').textContent = copy.openHelpLabel;

  $('#help-title').textContent = copy.helpTitle;
  $('#help-intro').textContent = copy.helpIntro;
  $('#help-key-list').innerHTML = [...copy.shortcuts, ...copy.extraShortcuts].map(keyRow).join('');
  $('#help-mobile').innerHTML = copy.helpMobile;
  $('#help-gamepad').innerHTML = copy.helpGamepad;

  $('#settings-title').textContent = copy.settingsTitle;
  $('#wind-setting-title').textContent = copy.windSettingTitle;
  $('#wind-setting-desc').textContent = copy.windSettingDesc;
  $('#acro-setting-title').textContent = copy.acroSettingTitle;
  $('#acro-setting-desc').textContent = copy.acroSettingDesc;
  $('#sound-setting-title').textContent = copy.soundSettingTitle;
  $('#sound-setting-desc').textContent = copy.soundSettingDesc;
  $('#trail-setting-title').textContent = copy.trailSettingTitle;
  $('#trail-setting-desc').textContent = copy.trailSettingDesc;
  $('#guides-setting-title').textContent = copy.guidesSettingTitle;
  $('#guides-setting-desc').textContent = copy.guidesSettingDesc;
  $('#camera-setting-title').textContent = copy.cameraSettingTitle;
  $('#env-setting-title').textContent = copy.envSettingTitle;
  for (const option of $('#camera-setting').options) {
    option.textContent = copy.cameraModes[option.value];
  }
  for (const option of $('#env-setting').options) {
    option.textContent = copy.envModes[option.value];
  }
  $('#fpv-alt-label').textContent = copy.fpv.alt;
  $('#fpv-spd-label').textContent = copy.fpv.spd;
  $('#debrief-title').textContent = copy.debrief.title;
  $('#debrief-record-tag').textContent = copy.debrief.newRecord;
  $('#debrief-time-label').textContent = copy.debrief.time;
  $('#debrief-acc-label').textContent = copy.debrief.accuracy;
  $('#debrief-err-label').textContent = copy.debrief.avgError;
  $('#debrief-hits-label').textContent = copy.debrief.hits;
  $('#debrief-restart span').textContent = copy.debrief.restart;
  $('#debrief-inspect').textContent = copy.debrief.inspectTrail;
  refreshCourseRecord();

  $('#plan-title').textContent = $('#plan-dialog').open
    ? copy.planPrefix(getCourseCopy(activeCourse, 0, lang).title)
    : copy.planDialogTitle;
  $('#plan-image').setAttribute('aria-label', copy.planImageAria);
  $('#plan-error').textContent = copy.planError;
  $('#plan-download span').textContent = copy.planDownload;

  setCamera(cameraIndex);
  setEnvironment(envIndex);
  setSoundEnabled(audio.enabled);
  for (const spec of DISPLAY_SPECS) syncDisplayOption(spec);
  scene?.setDisplayOptions(displayOptions);
  syncFlightOptions();
  lastUI = '';
  lastGamepadStatus = '';
  refreshUI();
  refreshGamepad();
  if (gamepadDialog.open) renderGamepadBindings();
}

function setLanguage(nextLang) {
  if (nextLang !== 'vi' && nextLang !== 'en') return;
  if (nextLang === lang) return;
  lang = nextLang;
  writeStorage(LANG_STORAGE_KEY, lang);
  syncLanguageCopy();
}

async function enterFlight() {
  if (!scene || sessionOpen) return;
  sessionOpen = true;
  enteringSession = true;
  simulator.classList.add('is-session');
  document.body.classList.add('session-active');
  $('.toolbar-actions').hidden = false;
  setHubInert(true);
  const fullscreenRequest = simulator.requestFullscreen?.();
  if (fullscreenRequest) {
    fullscreenRequest.then(() => {
      if (!sessionOpen && document.fullscreenElement === simulator) document.exitFullscreen().catch(() => {});
    }).catch(() => {});
    await Promise.race([fullscreenRequest, new Promise((resolve) => setTimeout(resolve, 250))]).catch(() => {});
  }
  enteringSession = false;
  if (!sessionOpen) {
    if (document.fullscreenElement === simulator) document.exitFullscreen().catch(() => {});
    return;
  }
  if (!guideSeen) {
    $('.guide-rescue').hidden = activeCourse.kind !== 'rescue';
    firstGuide.showModal();
    guideSeen = true;
    writeStorage(guideKey, true);
    return;
  }
  beginFlight();
}

function setHubInert(inert) {
  for (const element of document.querySelectorAll('.site-header, .page-intro, .side-panels')) element.inert = inert;
}

function beginFlight() {
  audio.unlock();
  startFlight(flight);
  refreshUI();
  $('#pause-flight').focus({ preventScroll: true });
}

function exitFlight() {
  if (!sessionOpen) return;
  sessionOpen = false;
  nativeFullscreen = false;
  simulator.querySelector('dialog[open]')?.close();
  simulator.classList.remove('is-session');
  document.body.classList.remove('session-active');
  $('.toolbar-actions').hidden = true;
  setHubInert(false);
  if (document.fullscreenElement === simulator) document.exitFullscreen().catch(() => {});
  selectCourse(activeCourse);
  action.focus({ preventScroll: true });
}

function resetFlight() {
  if (enteringSession || firstGuide.open) return;
  selectCourse(activeCourse);
  if (sessionOpen) beginFlight();
}

function toggleFlight() {
  if (!scene) return;
  if (!sessionOpen) {
    enterFlight();
    return;
  }
  if (enteringSession || firstGuide.open) return;
  if (flight.phase === 'done') resetFlight();
  else if (flight.phase === 'ready') beginFlight();
  else if (flight.phase === 'paused') {
    audio.unlock();
    flight.phase = 'flying';
  } else if (flight.phase === 'flying') {
    flight.phase = 'paused';
    clearInput();
    audio.update(flight, {});
  }
  refreshUI();
}

function elapsedLabel(seconds) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function refreshUI() {
  const copy = t();
  const target = activeCourse.route[flight.index];
  const courseCopy = getCourseCopy(activeCourse, flight.index, lang);
  const total = activeCourse.route.length;
  const scale = activeCourse.worldScale ?? 1;
  const phase = flight.phase;
  const detail = courseCopy.targetInstruction;
  const warningCode = flight.warningCode;
  const warning = warningCode ? (copy.warnings[warningCode] ?? flight.warning) : flight.warning;
  const warningKind = flight.warningKind;
  const flightMsg = flight.messageCode && copy.flightMessages[flight.messageCode]
    ? copy.flightMessages[flight.messageCode](flight.messageIndex)
    : flight.message;
  const message = sceneFailed
    ? copy.webglError
    : (phase === 'done' ? copy.doneSummary(elapsedLabel(flight.elapsed), flight.penalties) : flightMsg);
  const payload = target?.kind === 'pickup'
    ? copy.payloads.pickupBuoy
    : target?.kind === 'drop'
      ? (target.payload === 'buoy' ? copy.payloads.dropBuoy : copy.payloads.dropSupplies)
      : '';
  const canUsePayload = payload && phase === 'flying';
  const payloadReady = canUsePayload && canInteract(flight, activeCourse);
  const status = sceneFailed
    ? copy.statuses.error
    : warningKind
      ? copy.statuses[warningKind]
      : copy.statuses[phase];
  const uiState = JSON.stringify([lang, activeCourse.id, sessionOpen, cameraIndex, flight.index, phase, message, warning, warningKind, flight.penalties, debriefDismissed, Boolean(payloadReady)]);

  $('#altitude').textContent = (flight.y / scale).toFixed(1);
  $('#speed').textContent = (flight.speed / scale).toFixed(1);
  const degrees = ((Math.round(-flight.yaw * 180 / Math.PI) % 360) + 360) % 360;
  $('#heading').textContent = String(degrees).padStart(3, '0');
  $('#elapsed').textContent = elapsedLabel(flight.elapsed);
  drawRadar(radar, activeCourse, flight, displayOptions);

  const fpvActive = sessionOpen && cameraIds[cameraIndex] === 'fpv' && !sceneFailed;
  if (fpvActive) {
    const rollDeg = ((flight.roll ?? 0) * 180 / Math.PI).toFixed(1);
    const pitchPx = (-(flight.pitch ?? 0) * 115).toFixed(1);
    $('#fpv-horizon').setAttribute('transform', `translate(180 110) rotate(${rollDeg}) translate(0 ${pitchPx})`);
    $('#fpv-hdg').textContent = `${String(degrees).padStart(3, '0')}°`;
    $('#fpv-alt').textContent = `${(flight.y / scale).toFixed(1)} m`;
    $('#fpv-spd').textContent = `${(flight.speed / scale).toFixed(1)}`;
    const windSpeed = Math.hypot(flight.windX ?? 0, flight.windZ ?? 0);
    const windBox = $('#fpv-wind-box');
    windBox.toggleAttribute('hidden', !windSetting.checked);
    if (windSetting.checked) {
      const windDeg = ((Math.round(Math.atan2(flight.windX, -flight.windZ) * 180 / Math.PI) % 360) + 360) % 360;
      $('#fpv-wind-text').textContent = `${copy.fpv.wind} ${(windSpeed / scale).toFixed(1)} · ${String(windDeg).padStart(3, '0')}°`;
    }
  }

  if (uiState === lastUI) return;
  lastUI = uiState;
  fpvHud.hidden = !fpvActive;
  simulator.dataset.phase = sceneFailed ? 'error' : phase;
  simulator.dataset.warning = warningKind || '';
  $('#state-label').textContent = status;
  collisionCount.hidden = flight.penalties === 0;
  collisionCount.querySelector('span').textContent = copy.collisionCount(flight.penalties);
  $('#objective-count').textContent = `${Math.min(flight.index + 1, total)}/${total}`;
  $('#objective-title').textContent = courseCopy.targetLabel ?? copy.objectiveDone;
  $('#objective-details').textContent = detail;
  $('#objective-details').hidden = phase === 'ready' || !detail;
  flightAlert.hidden = !warning;
  if (warning) $('#alert-text').textContent = warning;
  const showDebrief = phase === 'done' && !debriefDismissed && Boolean(flight.summary);
  flightDebrief.hidden = !showDebrief;
  if (showDebrief) {
    const s = flight.summary;
    $('#debrief-grade').textContent = s.grade;
    $('#debrief-grade').dataset.grade = s.grade;
    $('#debrief-score').textContent = `${s.score}/100`;
    $('#debrief-grade-label').textContent = copy.debrief.grades[s.grade];
    $('#debrief-record-tag').hidden = !isNewRecord;
    $('#debrief-time').textContent = elapsedLabel(s.elapsed);
    $('#debrief-acc').textContent = `${s.accuracy}%`;
    $('#debrief-err').textContent = `${s.avgTrackError.toFixed(2)} m`;
    $('#debrief-hits').textContent = String(s.penalties);
  }
  notice.textContent = message;
  notice.hidden = !message || Boolean(warning) || showDebrief;
  action.disabled = !scene;
  action.hidden = sessionOpen && (phase === 'ready' || phase === 'flying');
  const playLabel = copy.playLabels[phase] ?? '';
  action.innerHTML = `${icon(phase === 'done' ? 'reset' : 'play')}<span>${playLabel}</span>${phase === 'ready' ? '<kbd>Space</kbd>' : ''}`;
  const pauseButton = $('#pause-flight');
  const pauseLabel = phase === 'paused' ? copy.resumeLabel : copy.pauseLabel;
  pauseButton.disabled = phase === 'ready' || phase === 'done';
  pauseButton.innerHTML = icon(phase === 'paused' ? 'play' : 'pause');
  pauseButton.setAttribute('aria-label', pauseLabel);
  pauseButton.title = copy.pauseTitle(pauseLabel);
  payloadAction.hidden = !canUsePayload;
  touchPayload.hidden = !canUsePayload;
  payloadAction.classList.toggle('is-ready', Boolean(payloadReady));
  touchPayload.classList.toggle('is-ready', Boolean(payloadReady));
  if (canUsePayload) {
    payloadAction.innerHTML = `${icon('box')}<span>${payload}</span><kbd>E</kbd>`;
    touchPayload.querySelector('span').textContent = payload;
  }
}

function createStick(element) {
  const state = { x: 0, y: 0 };
  let pointer = null;

  function update(event) {
    const rect = element.getBoundingClientRect();
    const radius = rect.width * 0.33;
    const x = (event.clientX - rect.left - rect.width / 2) / radius;
    const y = (event.clientY - rect.top - rect.height / 2) / radius;
    const magnitude = Math.hypot(x, y);
    const strength = Math.max(0, Math.min((magnitude - 0.11) / 0.89, 1));
    state.x = magnitude ? (x / magnitude) * strength : 0;
    state.y = magnitude ? (y / magnitude) * strength : 0;
    element.style.setProperty('--stick-x', `${state.x * radius}px`);
    element.style.setProperty('--stick-y', `${state.y * radius}px`);
  }

  function reset() {
    const activePointer = pointer;
    pointer = null;
    if (activePointer !== null && element.hasPointerCapture(activePointer)) element.releasePointerCapture(activePointer);
    state.x = 0;
    state.y = 0;
    element.classList.remove('is-held');
    element.style.removeProperty('--stick-x');
    element.style.removeProperty('--stick-y');
  }

  element.addEventListener('pointerdown', (event) => {
    if (pointer !== null || event.button !== 0 || flight.phase !== 'flying') return;
    event.preventDefault();
    pointer = event.pointerId;
    element.setPointerCapture(pointer);
    element.classList.add('is-held');
    update(event);
  });
  element.addEventListener('pointermove', (event) => { if (event.pointerId === pointer) update(event); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    element.addEventListener(type, (event) => { if (event.pointerId === pointer) reset(); });
  }
  return Object.assign(state, { reset });
}

function showDialog(dialog) {
  if (flight.phase === 'flying') toggleFlight();
  dialog.showModal();
}

function optionList(count, selected, title, allowOff = false) {
  const options = allowOff ? `<option value="-1" ${selected === -1 ? 'selected' : ''}>${t().optionOff}</option>` : '';
  return options + Array.from({ length: count }, (_, index) => `<option value="${index}" ${index === selected ? 'selected' : ''}>${title} ${index + 1}</option>`).join('');
}

function renderGamepadBindings() {
  const copy = t();
  const { axisCount, buttonCount } = gamepad.status;
  const { axes, buttons, deadzone } = gamepadSettings;
  const totalAxes = Math.max(axisCount, 4, ...Object.values(axes).map(({ index }) => index + 1));
  const totalButtons = Math.max(buttonCount, 8, ...Object.values(buttons).map((index) => index + 1));
  $('#gamepad-bindings').innerHTML = `
    ${Object.entries(copy.axesLabels).map(([name, label]) => `<div class="gamepad-binding"><label for="axis-${name}">${label}</label><select id="axis-${name}" data-axis="${name}">${optionList(totalAxes, axes[name].index, copy.axisOption)}</select><label class="invert-label"><input type="checkbox" data-invert="${name}" aria-label="${copy.invertAria(label)}" ${axes[name].inverted ? 'checked' : ''}>${copy.invertLabel}</label></div>`).join('')}
    ${Object.entries(copy.buttonLabels).map(([name, label]) => `<div class="gamepad-binding"><label for="pad-button-${name}">${label}</label><select id="pad-button-${name}" data-pad-button="${name}">${optionList(totalButtons, buttons[name], copy.buttonOption, true)}</select></div>`).join('')}
    <label class="gamepad-binding deadzone-label"><span>${copy.deadzoneLabel}</span><input type="range" min="0" max="50" value="${Math.round(deadzone * 100)}" id="gamepad-deadzone"><output for="gamepad-deadzone">${Math.round(deadzone * 100)}%</output></label>`;
}

function refreshGamepad() {
  const copy = t();
  const { state, id, index, axisCount, buttonCount } = gamepad.status;
  const signature = JSON.stringify([lang, state, id, index, axisCount, buttonCount]);
  if (lastGamepadStatus === signature) return;
  lastGamepadStatus = signature;
  const connected = state === 'connected';
  const control = $('#open-gamepad');
  control.dataset.connected = String(connected);
  control.setAttribute('aria-label', connected ? copy.gamepadAriaConnected : copy.gamepadConnect);
  control.querySelector('span').textContent = connected ? copy.gamepadConnected : copy.gamepadConnect;
  const status = $('#gamepad-status');
  status.dataset.connected = String(connected);
  status.textContent = state === 'connected' ? copy.gamepadMessages.connected(id) : copy.gamepadMessages[state];
  $('#gamepad-mapping').hidden = state === 'blocked' || state === 'unsupported';
  if (gamepadDialog.open) renderGamepadBindings();
}

function openPlan() {
  const course = activeCourse;
  const plan = $('#plan-image');
  plan.hidden = true;
  $('#plan-error').hidden = true;
  $('#plan-title').textContent = t().planPrefix(getCourseCopy(course, 0, lang).title);
  $('#plan-dimensions').textContent = course.planDimensions;
  $('#plan-download').href = course.map;
  const source = new Image();
  source.onload = () => {
    if (activeCourse !== course) return;
    const rotation = course.mapRotation ?? 0;
    const quarterTurn = Math.abs(rotation) % 180 === 90;
    plan.width = quarterTurn ? source.naturalHeight : source.naturalWidth;
    plan.height = quarterTurn ? source.naturalWidth : source.naturalHeight;
    const context = plan.getContext('2d');
    context.translate(plan.width / 2, plan.height / 2);
    context.rotate(rotation * Math.PI / 180);
    context.drawImage(source, -source.naturalWidth / 2, -source.naturalHeight / 2);
    plan.hidden = false;
  };
  source.onerror = () => { if (activeCourse === course) $('#plan-error').hidden = false; };
  source.src = course.map;
  showDialog($('#plan-dialog'));
}

for (const [index, card] of courseCards.entries()) {
  drawRadar(card.querySelector('canvas'), COURSES[index]);
  card.addEventListener('click', () => { if (activeCourse !== COURSES[index]) selectCourse(COURSES[index]); });
}
for (const button of document.querySelectorAll('.lang-button')) {
  button.addEventListener('click', () => setLanguage(button.dataset.lang));
}
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
}
$('#open-help').addEventListener('click', () => showDialog($('#help-dialog')));
$('#open-shortcuts').addEventListener('click', () => showDialog($('#help-dialog')));
$('#open-settings').addEventListener('click', () => showDialog($('#settings-dialog')));
$('#open-plan').addEventListener('click', openPlan);
$('#change-camera').addEventListener('click', () => setCamera((cameraIndex + 1) % cameraIds.length));
$('#camera-setting').addEventListener('change', (event) => setCamera(cameraIds.indexOf(event.target.value)));
$('#env-toggle').addEventListener('click', () => setEnvironment((envIndex + 1) % envIds.length));
$('#env-setting').addEventListener('change', (event) => setEnvironment(envIds.indexOf(event.target.value)));
$('#sound-toggle').addEventListener('click', () => setSoundEnabled(!audio.enabled));
soundSetting.addEventListener('change', () => setSoundEnabled(soundSetting.checked));
for (const spec of DISPLAY_SPECS) {
  $(spec.btn).addEventListener('click', () => setDisplayOption(spec.key, !displayOptions[spec.key]));
  $(spec.input).addEventListener('change', () => setDisplayOption(spec.key, $(spec.input).checked));
}
$('#debrief-restart').addEventListener('click', resetFlight);
$('#debrief-inspect').addEventListener('click', () => {
  if (!displayOptions.showTrail) setDisplayOption('showTrail', true);
  debriefDismissed = true;
  lastUI = '';
  refreshUI();
});
$('#wind-toggle').addEventListener('click', () => { windSetting.checked = !windSetting.checked; syncFlightOptions(); });
$('#mode-toggle').addEventListener('click', toggleFlightMode);
windSetting.addEventListener('change', syncFlightOptions);
inertiaSetting.addEventListener('change', syncFlightOptions);
$('#pause-flight').addEventListener('click', toggleFlight);
$('#reset-flight').addEventListener('click', resetFlight);
$('#exit-flight').addEventListener('click', exitFlight);
$('#dismiss-first-guide').addEventListener('click', () => firstGuide.close());
firstGuide.addEventListener('close', () => {
  if (sessionOpen && !enteringSession && flight.phase === 'ready') beginFlight();
});
$('#open-gamepad').addEventListener('click', () => {
  showDialog(gamepadDialog);
  renderGamepadBindings();
});
$('#gamepad-defaults').addEventListener('click', () => {
  gamepadSettings = gamepad.setSettings();
  writeStorage(gamepadKey, gamepadSettings);
  renderGamepadBindings();
});
$('#gamepad-bindings').addEventListener('change', (event) => {
  const control = event.target;
  const { axis, invert, padButton } = control.dataset;
  if (axis) gamepadSettings.axes[axis].index = Number(control.value);
  else if (invert) gamepadSettings.axes[invert].inverted = control.checked;
  else if (padButton) gamepadSettings.buttons[padButton] = Number(control.value);
  else gamepadSettings.deadzone = Number(control.value) / 100;
  gamepadSettings = gamepad.setSettings(gamepadSettings);
  writeStorage(gamepadKey, gamepadSettings);
});
$('#gamepad-bindings').addEventListener('input', (event) => {
  if (event.target.id === 'gamepad-deadzone') event.target.nextElementSibling.value = `${event.target.value}%`;
});
action.addEventListener('click', toggleFlight);
payloadAction.addEventListener('click', executePayloadAudio);
touchPayload.addEventListener('click', executePayloadAudio);
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement === simulator) nativeFullscreen = true;
  else if (nativeFullscreen) exitFlight();
});

function toggleFlightMode() {
  inertiaSetting.checked = !inertiaSetting.checked;
  syncFlightOptions();
}

const commands = {
  Space: toggleFlight,
  KeyP: toggleFlight,
  KeyE: () => {
    if (executePayloadAudio()) return;
  },
  KeyM: toggleFlightMode,
  KeyR: resetFlight,
  KeyT: () => setEnvironment((envIndex + 1) % envIds.length),
  KeyU: () => setSoundEnabled(!audio.enabled),
  KeyB: () => setDisplayOption('showTrail', !displayOptions.showTrail),
  KeyG: () => setDisplayOption('showGuides', !displayOptions.showGuides),
  KeyV: () => setCamera((cameraIndex + 1) % cameraIds.length),
  Escape: exitFlight,
};

function executePayloadAudio() {
  if (flight.phase !== 'flying') return false;
  const ok = interactFlight(flight, activeCourse);
  if (ok) {
    if (flight.phase === 'done') {
      isNewRecord = saveRecordIfBest(activeCourse, flight.summary);
      lastFlightSaved = true;
      audio.chime('done');
    } else {
      audio.chime('payload');
    }
  }
  refreshUI();
  return true;
}

let suppressSpaceKeyup = false;

// Pointer clicks on nav, toolbar, and HUD buttons should not trap keyboard focus away from Space flight controls.
window.addEventListener('click', (event) => {
  if (event.detail === 0 || !(event.target instanceof Element)) return;
  const control = event.target.closest('button, a');
  if (control instanceof HTMLElement && !control.closest('dialog')) control.blur();
}, true);

window.addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]')) return;
  if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea, [contenteditable]')) return;
  if (movementKeys.has(event.code)) {
    if (flight.phase === 'flying') {
      if (event.code !== 'ShiftLeft' && event.code !== 'ShiftRight') event.preventDefault();
      keys.add(event.code);
    }
    return;
  }
  if (Object.hasOwn(commands, event.code)) {
    event.preventDefault();
    if (event.code === 'Space') suppressSpaceKeyup = true;
    if (!event.repeat) commands[event.code]();
  }
});
window.addEventListener('keyup', (event) => {
  keys.delete(event.code);
  if (event.code === 'Space' && suppressSpaceKeyup) {
    event.preventDefault();
    suppressSpaceKeyup = false;
  }
});
window.addEventListener('blur', () => {
  clearInput();
  suppressSpaceKeyup = false;
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && flight.phase === 'flying') toggleFlight();
});

const axis = (positive, negative, analog) => Math.max(-1, Math.min(1, Number(keys.has(positive)) - Number(keys.has(negative)) + analog));
let previousTime = performance.now();

function frame(now) {
  const dt = Math.min(Math.max((now - previousTime) / 1000, 0), 0.05);
  previousTime = now;
  const pad = gamepad.read();
  const previousImpact = flight.impactAt;
  const previousIndex = flight.index;
  const previousPhase = flight.phase;
  const input = {
    throttle: axis('KeyW', 'KeyS', pad.throttle - leftStick.y),
    yaw: axis('KeyA', 'KeyD', -pad.yaw - leftStick.x),
    forward: axis('ArrowUp', 'ArrowDown', pad.forward - rightStick.y),
    strafe: axis('ArrowRight', 'ArrowLeft', pad.strafe + rightStick.x),
    boost: pad.boost || keys.has('ShiftLeft') || keys.has('ShiftRight'),
    wind: windSetting.checked,
    inertia: inertiaSetting.checked,
  };
  if (flight.phase === 'flying') {
    updateFlight(flight, activeCourse, input, dt);
    if (pad.payload) executePayloadAudio();
  }
  audio.update(flight, input);
  const impacted = flight.impactAt !== previousImpact;
  const progressed = flight.index !== previousIndex;
  const completedNow = flight.phase === 'done' && previousPhase !== 'done';
  if (completedNow && !lastFlightSaved) {
    isNewRecord = saveRecordIfBest(activeCourse, flight.summary);
    lastFlightSaved = true;
    audio.chime('done');
  } else if (progressed && flight.phase === 'flying') {
    audio.chime('stage');
  }
  if (impacted) audio.chime('collision');
  scene?.render(flight, dt);
  if (impacted || progressed || completedNow || cameraIds[cameraIndex] === 'fpv' || now - uiAt > 90) {
    refreshUI();
    refreshGamepad();
    uiAt = now;
  }
  requestAnimationFrame(frame);
}

syncLanguageCopy();
selectCourse(activeCourse);
requestAnimationFrame(frame);
