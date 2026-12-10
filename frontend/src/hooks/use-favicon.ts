import { useEffect } from 'react';

const DEFAULT_ICON = '/favicon.svg';

export function useFavicon(href: string | null) {
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link || !href) return;

    link.removeAttribute('type');
    link.href = href;
    return () => {
      link.type = 'image/svg+xml';
      link.href = DEFAULT_ICON;
    };
  }, [href]);
}