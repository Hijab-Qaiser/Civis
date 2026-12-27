import type { ThreeEvent } from '@react-three/fiber';
import type { FeatureRanges } from '../geometry/feature-ranges.ts';
import { useMapUi, type FeatureKind } from '../../stores/map-ui.ts';
import { toolAcceptsKind, useBuild } from '../../stores/build.ts';

/**
 * Handles a pointer event on a mapped feature. With no build tool it selects or hovers the
 * feature. With a tool that targets this kind (a bus lane on a road, solar on a roof) the feature
 * becomes the build target. With any other tool the event passes through to the ground, so a
 * building in front never blocks placing a park behind it.
 */
export function featurePointer(kind: FeatureKind, id: string | null, e: ThreeEvent<PointerEvent | MouseEvent>, type: 'click' | 'move'): void {
  if (!id) return;
  const build = useBuild.getState();
  if (build.tool) {
    if (!toolAcceptsKind(build.tool, kind)) return;
    e.stopPropagation();
    if (type === 'move' && build.pinned) return;
    if (type === 'click') useBuild.setState({ pinned: false });
    build.setTarget(id);
    if (type === 'click') build.activate((e.nativeEvent as PointerEvent).pointerType ?? 'mouse');
    return;
  }
  e.stopPropagation();
  if (type === 'click') useMapUi.getState().select({ id, kind });
  else useMapUi.getState().hover({ id, kind });
}

/** Pointer handlers that resolve a hit on a merged mesh to the feature it belongs to. */
export function pickHandlers(ranges: FeatureRanges, kind: FeatureKind) {
  const resolve = (e: ThreeEvent<PointerEvent | MouseEvent>) => (e.faceIndex === undefined || e.faceIndex === null ? null : ranges.featureAt(e.faceIndex));
  return {
    onClick: (e: ThreeEvent<MouseEvent>) => {
      // A drag (camera move) is not a click.
      if (e.delta > 6) return;
      featurePointer(kind, resolve(e), e, 'click');
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => featurePointer(kind, resolve(e), e, 'move'),
    onPointerOut: () => {
      const h = useMapUi.getState().hovered;
      if (h?.kind === kind) useMapUi.getState().hover(null);
      const b = useBuild.getState();
      if (b.tool && toolAcceptsKind(b.tool, kind) && !b.pinned) b.setTarget(null);
    },
  };
}
