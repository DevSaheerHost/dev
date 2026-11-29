/**
 * Hash navigation with an in-app depth counter stored in history.state, so
 * "back" only uses browser history when there is an in-app page behind us.
 */
let depth = 0;
let replacing = false;
let initialised = false;

/** Call on every route change, before rendering. */
export function syncHistory() {
  const state = history.state;
  if (state && Number.isInteger(state.depth)) {
    depth = state.depth;
  } else {
    if (initialised && !replacing) depth += 1;
    history.replaceState({ depth }, '');
  }
  initialised = true;
  replacing = false;
}

export function replaceRoute(hash) {
  replacing = true;
  location.replace(hash);
}

export function goBack(fallback = '#/') {
  if (depth > 0) history.back();
  else replaceRoute(fallback);
}
