const AXES = ['yaw', 'throttle', 'strafe', 'forward'];

export const DEFAULT_GAMEPAD_SETTINGS = Object.freeze({
  deadzone: 0.12,
  axes: Object.freeze({
    yaw: Object.freeze({ index: 0, inverted: false }),
    throttle: Object.freeze({ index: 1, inverted: true }),
    strafe: Object.freeze({ index: 2, inverted: false }),
    forward: Object.freeze({ index: 3, inverted: true }),
  }),
  buttons: Object.freeze({ payload: 0, boost: 5 }),
});

const NEUTRAL = Object.freeze({ yaw: 0, throttle: 0, strafe: 0, forward: 0, payload: false, boost: false });

function normalizeIndex(value, fallback, minimum = 0) {
  const index = typeof value === 'string' && value.trim() ? Number(value) : value;
  return Number.isSafeInteger(index) && index >= minimum && index <= 127 ? index : fallback;
}

export function normalizeGamepadSettings(value) {
  const defaults = DEFAULT_GAMEPAD_SETTINGS;
  const requested = value?.deadzone;
  const deadzone = typeof requested === 'string' && requested.trim() ? Number(requested) : requested;
  const axes = {};
  for (const key of AXES) {
    const binding = value?.axes?.[key];
    const fallback = defaults.axes[key];
    axes[key] = {
      index: normalizeIndex(binding?.index, fallback.index),
      inverted: typeof binding?.inverted === 'boolean' ? binding.inverted : fallback.inverted,
    };
  }
  return {
    deadzone: Number.isFinite(deadzone) ? Math.min(0.5, Math.max(0, deadzone)) : defaults.deadzone,
    axes,
    buttons: {
      payload: normalizeIndex(value?.buttons?.payload, defaults.buttons.payload, -1),
      boost: normalizeIndex(value?.buttons?.boost, defaults.buttons.boost, -1),
    },
  };
}

function readAxis(pad, binding, deadzone) {
  const axis = pad.axes[binding.index];
  if (!Number.isFinite(axis)) return 0;
  const magnitude = Math.min(1, Math.abs(axis));
  if (magnitude <= deadzone) return 0;
  const scaled = (magnitude - deadzone) / (1 - deadzone);
  return Math.sign(axis) * (binding.inverted ? -scaled : scaled);
}

function isPressed(pad, index) {
  const button = pad.buttons[index];
  return Boolean(button?.pressed || button?.value >= 0.5);
}

function emptyStatus(state) {
  return Object.freeze({ state, id: '', index: null, mapping: '', axisCount: 0, buttonCount: 0 });
}

export function createGamepad(initialSettings = DEFAULT_GAMEPAD_SETTINGS, host = globalThis.window) {
  const navigator = host?.navigator;
  const supported = typeof navigator?.getGamepads === 'function';
  let settings = normalizeGamepadSettings(initialSettings);
  let status = emptyStatus(supported ? 'waiting' : 'unsupported');
  let seen = false;
  let payloadHeld = null;

  function unavailable(state) {
    if (status.state !== state) status = emptyStatus(state);
    payloadHeld = null;
    return null;
  }

  function refresh() {
    if (!supported) return null;
    let pads;
    try {
      pads = Array.from(navigator.getGamepads()).filter(pad => pad?.connected);
    } catch (error) {
      return unavailable(error?.name === 'SecurityError' ? 'blocked' : seen ? 'disconnected' : 'waiting');
    }

    const current = pads.find(pad => pad.index === status.index && pad.id === status.id);
    const pad = current ?? pads.find(candidate => candidate.mapping === 'standard') ?? pads[0];
    if (!pad) return unavailable(seen ? 'disconnected' : 'waiting');

    seen = true;
    if (!current) payloadHeld = null;
    if (!current || status.axisCount !== pad.axes.length || status.buttonCount !== pad.buttons.length || status.mapping !== pad.mapping) {
      status = Object.freeze({
        state: 'connected', id: pad.id, index: pad.index, mapping: pad.mapping,
        axisCount: pad.axes.length, buttonCount: pad.buttons.length,
      });
    }
    return pad;
  }

  if (supported) {
    host.addEventListener('gamepadconnected', refresh);
    host.addEventListener('gamepaddisconnected', refresh);
    refresh();
  }

  return {
    get status() { return status; },
    read() {
      const pad = refresh();
      if (!pad) return NEUTRAL;
      const pressed = isPressed(pad, settings.buttons.payload);
      const payload = pressed && payloadHeld === false;
      payloadHeld = pressed;
      const input = { payload, boost: isPressed(pad, settings.buttons.boost) };
      for (const key of AXES) input[key] = readAxis(pad, settings.axes[key], settings.deadzone);
      return input;
    },
    setSettings(value) {
      settings = normalizeGamepadSettings(value);
      payloadHeld = null;
      return settings;
    },
  };
}
