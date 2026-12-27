/**
 * Maps triangles of a merged mesh back to the map feature they came from, so a raycast hit on
 * one big mesh (few draw calls) still resolves to a real OpenStreetMap feature id.
 */
export class FeatureRanges {
  private readonly starts: number[] = [];
  private readonly ids: string[] = [];
  private total = 0;

  /** Records that the next `triangleCount` triangles belong to `featureId`. */
  push(featureId: string, triangleCount: number): void {
    if (triangleCount <= 0) return;
    this.starts.push(this.total);
    this.ids.push(featureId);
    this.total += triangleCount;
  }

  get triangleCount(): number {
    return this.total;
  }

  get featureIds(): readonly string[] {
    return this.ids;
  }

  /** Feature id for a triangle index (Three.js `faceIndex` on non-indexed geometry). */
  featureAt(triangleIndex: number): string | null {
    if (triangleIndex < 0 || triangleIndex >= this.total) return null;
    let lo = 0;
    let hi = this.starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((this.starts[mid] as number) <= triangleIndex) lo = mid;
      else hi = mid - 1;
    }
    return this.ids[lo] ?? null;
  }

  /** First triangle and triangle count of a feature, or null. */
  rangeOf(featureId: string): { start: number; count: number } | null {
    const i = this.ids.indexOf(featureId);
    if (i < 0) return null;
    const start = this.starts[i] as number;
    const end = i + 1 < this.starts.length ? (this.starts[i + 1] as number) : this.total;
    return { start, count: end - start };
  }
}
