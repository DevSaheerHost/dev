import { h, icon, btn, field, withBusy } from '../ui.js';
import {
  signInWithGoogle, signInWithEmail, signUpWithEmail, resetPassword, authErrorMessage,
} from '../db.js';

const MIN_PASSWORD = 8;

/** Signed-out screen. Successful sign-in is picked up by the auth listener in app.js. */
export function renderSignIn(root) {
  let mode = 'signin'; // or 'signup'

  const error = h('p', { class: 'auth-error', role: 'alert', hidden: true });
  const notice = h('p', { class: 'auth-notice', role: 'status', hidden: true });
  const show = (el, message) => {
    error.hidden = true;
    notice.hidden = true;
    if (message) { el.textContent = message; el.hidden = false; }
  };

  const email = h('input', {
    type: 'email', name: 'email', autocomplete: 'email', inputmode: 'email', required: true,
    maxlength: 254, placeholder: 'you@example.com', spellcheck: 'false',
  });
  const password = h('input', {
    type: 'password', name: 'password', autocomplete: 'current-password', required: true,
    maxlength: 128, placeholder: '••••••••',
  });

  const submitBtn = btn('Sign in', { variant: 'primary grow', type: 'submit' });
  const switchText = h('span');
  const switchBtn = h('button', { type: 'button', class: 'linklike' });
  const forgotBtn = h('button', { type: 'button', class: 'linklike', text: 'Forgot password?' });

  function applyMode() {
    const signup = mode === 'signup';
    submitBtn.querySelector('span').textContent = signup ? 'Create account' : 'Sign in';
    password.autocomplete = signup ? 'new-password' : 'current-password';
    password.placeholder = signup ? `At least ${MIN_PASSWORD} characters` : '••••••••';
    switchText.textContent = signup ? 'Already have an account?' : 'New to FixLog?';
    switchBtn.textContent = signup ? 'Sign in' : 'Create an account';
    forgotBtn.hidden = signup;
    show(error, '');
  }
  switchBtn.addEventListener('click', () => { mode = mode === 'signin' ? 'signup' : 'signin'; applyMode(); });

  const googleBtn = btn('Continue with Google', { icon: 'google', variant: 'secondary grow' });
  googleBtn.addEventListener('click', () => withBusy(googleBtn, async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      const message = authErrorMessage(err);
      if (message) show(error, message);
    }
  }));

  forgotBtn.addEventListener('click', () => withBusy(forgotBtn, async () => {
    if (!email.checkValidity() || !email.value) {
      show(error, 'Enter your email above first, then tap “Forgot password?”.');
      email.focus();
      return;
    }
    try {
      await resetPassword(email.value.trim());
    } catch (err) {
      if (['auth/network-request-failed', 'auth/too-many-requests', 'auth/invalid-email'].includes(err?.code)) {
        show(error, authErrorMessage(err));
        return;
      }
    }
    // Same answer whether or not the account exists, so emails can't be probed.
    show(notice, 'If an account exists for that email, a reset link is on its way.');
  }));

  async function submit(e) {
    e.preventDefault();
    const address = email.value.trim();
    if (!address || !email.checkValidity()) { show(error, 'Enter a valid email address.'); email.focus(); return; }
    if (mode === 'signup' && password.value.length < MIN_PASSWORD) {
      show(error, `Use at least ${MIN_PASSWORD} characters for the password.`);
      password.focus();
      return;
    }
    if (!password.value) { show(error, 'Enter your password.'); password.focus(); return; }
    await withBusy(submitBtn, async () => {
      try {
        if (mode === 'signup') await signUpWithEmail(address, password.value);
        else await signInWithEmail(address, password.value);
      } catch (err) {
        show(error, authErrorMessage(err) || 'Sign-in failed. Please try again.');
      }
    });
  }

  root.replaceChildren(h('main', { class: 'auth' },
    h('div', { class: 'auth-card' },
      h('div', { class: 'auth-brand' },
        h('span', { class: 'logo' }, icon('chip')),
        h('h1', { text: 'FixLog' }),
        h('p', { text: 'Repair workflow notebook for phone technicians' })),
      h('ul', { class: 'auth-points' },
        h('li', {}, icon('check'), 'Every check, reading and fix, with photos'),
        h('li', {}, icon('check'), 'Synced live across your phone and PC'),
        h('li', {}, icon('shield'), 'Private to your account')),
      googleBtn,
      h('div', { class: 'auth-or' }, h('span', { text: 'or' })),
      h('form', { class: 'form', novalidate: true, onsubmit: submit },
        field('Email', email),
        field('Password', password),
        error,
        notice,
        submitBtn),
      h('div', { class: 'auth-links' },
        h('p', {}, switchText, ' ', switchBtn),
        forgotBtn))));
  applyMode();
}
