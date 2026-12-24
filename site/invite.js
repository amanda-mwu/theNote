// Shows the code that stands after the # of the address. Browsers never send that part, and neither does this page.
// The code could be anything somebody typed: it is used only if it fits the pattern, and only ever as text.
(function () {
  'use strict';

  // The same letters and length as CODE_ALPHABET and INVITE_CODE_LENGTH in src/domain/catalog.ts; a test compares them.
  const PATTERN = /^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{10}$/;
  const at = (id) => document.getElementById(id);
  let shown = '';

  function show() {
    const code = location.hash.slice(1).toUpperCase().replace('-', '');
    const good = PATTERN.test(code);
    const computer = matchMedia('(hover: hover) and (pointer: fine)').matches;
    shown = good ? code.slice(0, 5) + '-' + code.slice(5) : '';
    at('incomplete').hidden = good;
    at('card').hidden = !good;
    at('code').textContent = shown;
    at('copy').textContent = 'Copy code';
    at('said').textContent = '';
    at('open').hidden = !good || computer;
    at('nothing').hidden = !good || computer;
    at('computer').hidden = !good || !computer;
    if (good) at('open').setAttribute('href', 'thenote://invite/' + code);
    else at('open').removeAttribute('href');
  }

  async function copy() {
    at('said').textContent = '';
    try {
      await navigator.clipboard.writeText(shown);
      at('copy').textContent = 'Copied.';
      at('said').className = 'unseen';
      at('said').textContent = 'Copied.';
    } catch {
      at('said').className = '';
      at('said').textContent = 'Press and hold the code to copy it.';
    }
  }

  at('copy').addEventListener('click', copy);
  addEventListener('hashchange', show);
  show();
})();
