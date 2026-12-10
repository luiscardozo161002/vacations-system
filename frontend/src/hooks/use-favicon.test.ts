import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useFavicon } from './use-favicon';

const icon = () => document.querySelector<HTMLLinkElement>('link[rel="icon"]')!;

describe('useFavicon', () => {
  beforeEach(() => {
    document.head.innerHTML = '<link rel="icon" type="image/svg+xml" href="/favicon.svg" />';
  });

  afterEach(() => {
    document.head.innerHTML = '';
  });

  it('pone el logotipo de la empresa y devuelve el icono del sistema al salir', () => {
    const { unmount } = renderHook(() => useFavicon('https://api.test/api/v1/companies/1/logo?v=1'));

    expect(icon().href).toBe('https://api.test/api/v1/companies/1/logo?v=1');
    expect(icon().hasAttribute('type')).toBe(false);

    unmount();

    expect(icon().getAttribute('href')).toBe('/favicon.svg');
    expect(icon().type).toBe('image/svg+xml');
  });

  it('sin logotipo deja el icono del sistema', () => {
    renderHook(() => useFavicon(null));

    expect(icon().getAttribute('href')).toBe('/favicon.svg');
  });

  it('cambia el icono cuando cambia el logotipo', () => {
    const { rerender } = renderHook(({ logo }) => useFavicon(logo), { initialProps: { logo: 'https://api.test/logo?v=1' as string | null } });

    rerender({ logo: 'https://api.test/logo?v=2' });
    expect(icon().href).toBe('https://api.test/logo?v=2');

    rerender({ logo: null });
    expect(icon().getAttribute('href')).toBe('/favicon.svg');
  });
});