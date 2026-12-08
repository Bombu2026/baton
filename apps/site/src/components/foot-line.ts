import { el } from '../dom';
import { truncateKey } from '../lib/format';
import { copyButton } from './copy-button';

// The footer of baton.meme: the logo, two quiet lines, the mint and the closing capitals.

export function footLine(mint: string): HTMLElement {
  const display = el('code', { class: 'foot-mint', title: mint }, [truncateKey(mint, 4, 4)]);
  return el('footer', { class: 'site-foot' }, [
    el('img', { class: 'foot-logo', src: 'img/logo.webp', alt: '', width: 44, height: 44, loading: 'lazy', decoding: 'async' }),
    el('div', { class: 'foot-text' }, [
      el('p', {}, ['One game a day for the $BATON community.']),
      el('p', {}, ['Independent community project. Not affiliated with pump.fun.']),
      el('p', { class: 'foot-mint-row' }, [el('span', {}, ['Mint']), display, copyButton({ value: mint, what: 'mint', display })]),
    ]),
    el('span', { class: 'foot-caps' }, ['© 2026 Baton Corporation', el('br'), 'Pass the baton.']),
  ]);
}
