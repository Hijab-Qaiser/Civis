import { lazy, Suspense, useEffect, useRef, type ComponentType, type LazyExoticComponent } from 'react';
import { ErrorBoundary } from '../components/ErrorBoundary.tsx';
import { FullscreenLoader } from '../components/FullscreenLoader.tsx';
import { Toaster } from '../components/Toaster.tsx';
import { useReducedMotionAttribute } from '../hooks/use-reduced-motion.ts';
import { useRoute, type RoutePath } from '../routes/router.ts';

const PAGES: Record<RoutePath, LazyExoticComponent<ComponentType>> = {
  '/': lazy(() => import('../features/landing/HomePage.tsx')),
  '/scenarios': lazy(() => import('../features/scenarios/ScenarioSelectPage.tsx')),
  '/play': lazy(() => import('../features/simulator/SimulatorPage.tsx')),
  '/workshop': lazy(() => import('../features/workshop/WorkshopPage.tsx')),
  '/impact': lazy(() => import('../features/analytics/ImpactPage.tsx')),
  '/report': lazy(() => import('../features/reports/ReportPage.tsx')),
  '/settings': lazy(() => import('../features/settings/SettingsPage.tsx')),
};

export function App() {
  useReducedMotionAttribute();
  const { path } = useRoute();
  const Page = PAGES[path];
  const first = useRef(true);

  // Move focus to the new page's heading after navigation, so keyboard and screen-reader users
  // land at the top of the new screen (not on the first load).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>('[data-route-focus]') ?? document.querySelector<HTMLElement>('main');
      target?.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(t);
  }, [path]);

  return (
    <>
      <a href="#main" onClick={(e) => { e.preventDefault(); document.querySelector<HTMLElement>('main')?.focus(); }} className="sr-only-focusable fixed left-3 top-3 z-[60] rounded-lg bg-surface-3 px-4 py-2 text-sm">
        Skip to content
      </a>
      <ErrorBoundary key={path}>
        <Suspense fallback={<FullscreenLoader label="Loading" />}>
          <Page />
        </Suspense>
      </ErrorBoundary>
      <Toaster />
    </>
  );
}
