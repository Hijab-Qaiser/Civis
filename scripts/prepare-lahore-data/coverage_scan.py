"""
Independent OSM coverage scan across Lahore (development-time diagnostic).

Counts building ways (by the location of their first node) and highway ways on a grid over
Lahore, directly from the full Geofabrik extract. It shares no code with the region pipeline,
so it doubles as an independent check of the pipeline's building counts.

Usage:
    python -I coverage_scan.py <source.osm.pbf> <manifest.json> <out.json> [cell_m]
"""
import json
import math
import sys

import osmium

# Lahore envelope (generous), WGS84.
WEST, SOUTH, EAST, NORTH = 74.15, 31.35, 74.55, 31.70


def main():
    source, manifest_path, out_path = sys.argv[1], sys.argv[2], sys.argv[3]
    cell_m = float(sys.argv[4]) if len(sys.argv) > 4 else 250.0
    with open(manifest_path, encoding="utf-8") as f:
        manifest = json.load(f)
    lat0 = (SOUTH + NORTH) / 2
    dlat = cell_m / 110_900.0
    dlon = cell_m / (111_320.0 * math.cos(math.radians(lat0)))
    cols = int((EAST - WEST) / dlon) + 1
    rows = int((NORTH - SOUTH) / dlat) + 1
    buildings = {}
    levels = {}
    highways = {}
    region_boxes = {r["regionId"]: r["lonLatBounds"] for r in manifest["regions"]}
    region_counts = {k: {"buildingsFirstNodeInside": 0, "withLevelsOrHeight": 0} for k in region_boxes}
    region_ids = {k: [] for k in region_boxes}

    def cell(lon, lat):
        return (int((lat - SOUTH) / dlat), int((lon - WEST) / dlon))

    fp = osmium.FileProcessor(source, osmium.osm.NODE | osmium.osm.WAY).with_locations()
    for o in fp:
        if not o.is_way() or len(o.nodes) == 0:
            continue
        is_building = "building" in o.tags and o.tags.get("building") != "no"
        is_highway = "highway" in o.tags
        if not (is_building or is_highway):
            continue
        loc = o.nodes[0].location
        if not loc.valid():
            continue
        lon, lat = loc.lon, loc.lat
        if not (WEST <= lon <= EAST and SOUTH <= lat <= NORTH):
            continue
        c = cell(lon, lat)
        if is_building:
            buildings[c] = buildings.get(c, 0) + 1
            has_h = "height" in o.tags or "building:levels" in o.tags
            if has_h:
                levels[c] = levels.get(c, 0) + 1
            for rid, b in region_boxes.items():
                if b["west"] <= lon <= b["east"] and b["south"] <= lat <= b["north"]:
                    region_counts[rid]["buildingsFirstNodeInside"] += 1
                    region_ids[rid].append(o.id)
                    if has_h:
                        region_counts[rid]["withLevelsOrHeight"] += 1
        if is_highway:
            highways[c] = highways.get(c, 0) + 1

    cells = []
    for (r, c), n in buildings.items():
        cells.append({
            "lon": round(WEST + (c + 0.5) * dlon, 5),
            "lat": round(SOUTH + (r + 0.5) * dlat, 5),
            "buildings": n,
            "withLevelsOrHeight": levels.get((r, c), 0),
            "highways": highways.get((r, c), 0),
        })
    cells.sort(key=lambda x: -x["buildings"])
    out = {
        "cellM": cell_m,
        "grid": {"west": WEST, "south": SOUTH, "east": EAST, "north": NORTH, "rows": rows, "cols": cols},
        "totalBuildings": sum(buildings.values()),
        "regionCounts": region_counts,
        "regionBuildingWayIds": region_ids,
        "cells": cells,
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f)
    print(json.dumps({"totalBuildings": out["totalBuildings"], "regionCounts": region_counts, "top": cells[:15]}, indent=1))


if __name__ == "__main__":
    main()
