// While a run or a wallet link is on its way to Arweave, the browser asks before the page closes.
// Returns the function that stops asking.
export function guardUnload(page: EventTarget, busy: () => boolean): () => void {
  const warn = (event: Event): void => {
    if (busy()) event.preventDefault();
  };
  page.addEventListener('beforeunload', warn);
  return () => page.removeEventListener('beforeunload', warn);
}
