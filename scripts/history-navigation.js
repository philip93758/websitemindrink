(() => {
  const label = document.currentScript.dataset.return;
  const contents = document.querySelector('.history-contents');
  const references = document.querySelector('.history-references');
  if (!contents || !references) return;

  let passage;
  function clear() {
    if (!passage) return;
    passage.button.remove();
    passage.item.removeAttribute('data-passage');
    passage = null;
  }

  function restore({ link, y, offset }) {
    if (!link.isConnected) return;
    const rect = link.getBoundingClientRect();
    const header = document.querySelector('.header').getBoundingClientRect().bottom;
    const top = rect.top + scrollY;
    // Keep the original reading line even if an illustration or text has reflowed.
    const desired = Math.max(header + 8, Math.min(offset, innerHeight - rect.height - 8));
    scrollTo({ top: Math.abs(top - y - desired) < 1 ? y : top - desired, behavior: 'instant' });
    link.focus({ preventScroll: true });
  }

  function returnToText() {
    const origin = passage;
    clear();
    if (origin.hash === location.hash) {
      restore(origin);
      return;
    }
    // Let the browser consume its own fragment entry before restoring focus.
    window.addEventListener('popstate', () => requestAnimationFrame(() => restore(origin)), {
      once: true,
    });
    history.back();
  }

  document.addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (
      !link ||
      event.defaultPrevented ||
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey ||
      link.target ||
      link.hasAttribute('download')
    )
      return;
    clear();
    if (contents.contains(link)) {
      contents.open = false;
      return;
    }
    const href = link.getAttribute('href');
    if (!link.matches('main a.citation') || references.contains(link) || !/^#ref-\d+$/.test(href))
      return;
    const matches = document.querySelectorAll(href);
    if (matches.length !== 1 || !references.contains(matches[0]) || !matches[0].matches('li')) return;

    const item = matches[0];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'history-return';
    button.textContent = label;
    button.addEventListener('click', returnToText);
    passage = {
      link,
      item,
      button,
      y: scrollY,
      offset: link.getBoundingClientRect().top,
      hash: location.hash,
    };
    item.setAttribute('data-passage', '');
    item.append(button);
    // Keep the native link and history behavior, including repeated uses of one source.
    requestAnimationFrame(() => {
      if (button.isConnected) button.focus({ preventScroll: true });
    });
  });
  window.addEventListener('hashchange', () => {
    if (passage && location.hash !== '#' + passage.item.id) clear();
  });
  window.addEventListener('pagehide', clear);
})();
