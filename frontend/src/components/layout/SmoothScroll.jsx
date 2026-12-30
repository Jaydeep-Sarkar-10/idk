import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

export function SmoothScroll() {
  const { pathname } = useLocation();
  const isChatRoute = pathname.startsWith('/chat');
  const lenisRef = useRef(null);

  useEffect(() => {
    if (isChatRoute) return undefined;
    if (typeof window === 'undefined') return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const lenis = new Lenis({
      autoRaf: true,
      lerp: 0.065,
      wheelMultiplier: 0.72,
      smoothWheel: true,
      syncTouch: false,
      prevent: (node) => {
        if (node.closest?.('dialog, .chat-messages-container, .chat-thread-list, [data-lenis-prevent]')) {
          return true;
        }
        const rail = node.closest?.('.home-hero-left');
        if (rail && rail.scrollHeight > rail.clientHeight + 2) {
          return true;
        }
        return false;
      },
    });

    lenisRef.current = lenis;

    return () => {
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [isChatRoute]);

  // Reset scroll to top on route navigation so every page opens cleanly at the top
  useEffect(() => {
    if (lenisRef.current) {
      lenisRef.current.scrollTo(0, { immediate: true });
    } else if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  }, [pathname]);

  return null;
}
