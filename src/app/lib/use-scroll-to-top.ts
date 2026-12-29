import { useLayoutEffect } from 'react';

export function useScrollToTop(resetKey?: unknown) {
  useLayoutEffect(() => {
    const preview = document.querySelector("[data-preview-scroll]");
    if (preview) {preview.scrollTo(0,0);return;}
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [resetKey]);
}
