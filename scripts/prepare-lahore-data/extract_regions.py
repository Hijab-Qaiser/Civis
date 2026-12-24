"""
Clip the Geofabrik Pakistan extract to the Civis region boxes and export features.

Development-time only. Run through `npm run data:prepare` (scripts/prepare-lahore-data/index.ts),
which computes the boxes and then consumes this script's output.

Usage:
    python -I extract_regions.py <source.osm.pbf> <regions.json> <out_dir>

regions.json: [{"regionId": "...", "bbox": [west, south, east, north]}, ...]  (WGS84, with margin)

Pass 1 (whole extract): select every node inside any box, every way with at least one node
inside any box, and every multipolygon / public-transport route relation with a selected member.
A reference-complete file (all nodes of selected ways, all members of selected relations) is
written with libosmium's BackReferenceWriter, which is equivalent to `osmium extract -s smart`.

Pass 2 (small file): libosmium assembles areas (closed ways and multipolygon relations, holes
included), then each feature is written to every region whose box it intersects:
  <out_dir>/<regionId>/features.geojsonseq  (Point / LineString / MultiPolygon, RFC 8142)
  <out_dir>/<regionId>/relations.json       (route relations with members)
  <out_dir>/source-info.json                (PBF header: replication timestamp, generator)
Line features carry "@way_nodes" (OSM node ids, one per vertex) for road topology.
"""
import json
import os
import sys

import osmium
import osmium.geom

LINE_KEYS = ("highway", "railway", "waterway")
AREA_KEYS = ("building", "landuse", "leisure", "natural", "amenity", "water", "waterway", "shop", "public_transport")
ROUTE_TYPES = {"bus", "minibus", "trolleybus", "share_taxi", "light_rail", "subway", "train", "tram", "monorail"}


def in_box(lon, lat, b):
    return b[0] <= lon <= b[2] and b[1] <= lat <= b[3]


def envelope(coords):
    lons = [c[0] for c in coords]
    lats = [c[1] for c in coords]
    return (min(lons), min(lats), max(lons), max(lats))


def env_intersects(e, b):
    return e[0] <= b[2] and e[2] >= b[0] and e[1] <= b[3] and e[3] >= b[1]


def walk_coords(geom):
    t = geom["type"]
    c = geom["coordinates"]
    if t == "Point":
        return [c]
    if t == "LineString":
        return c
    if t == "Polygon":
        return [p for ring in c for p in ring]
    if t == "MultiPolygon":
        return [p for poly in c for ring in poly for p in ring]
    return []


def select_and_write(source, boxes, small_path):
    union = (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))
    sel_nodes, sel_ways = set(), set()
    counts = {"nodes": 0, "ways": 0, "relations": 0}
    with osmium.BackReferenceWriter(small_path, ref_src=source, overwrite=True, remove_tags=False) as writer:
        for o in osmium.FileProcessor(source).with_locations():
            if o.is_node():
                loc = o.location
                if loc.valid() and in_box(loc.lon, loc.lat, union) and any(in_box(loc.lon, loc.lat, b) for b in boxes):
                    sel_nodes.add(o.id)
                    if len(o.tags) > 0:
                        writer.add(o)
                        counts["nodes"] += 1
            elif o.is_way():
                if any(n.ref in sel_nodes for n in o.nodes):
                    sel_ways.add(o.id)
                    writer.add(o)
                    counts["ways"] += 1
            elif o.is_relation():
                rtype = o.tags.get("type")
                wanted = rtype == "multipolygon" or (rtype == "route" and o.tags.get("route") in ROUTE_TYPES)
                if not wanted:
                    continue
                if any((m.type == "w" and m.ref in sel_ways) or (m.type == "n" and m.ref in sel_nodes) for m in o.members):
                    writer.add(o)
                    counts["relations"] += 1
    return counts


def export_regions(small_path, regions, out_dir):
    factory = osmium.geom.GeoJSONFactory()
    outputs = {}
    relations = {r["regionId"]: [] for r in regions}
    for r in regions:
        d = os.path.join(out_dir, r["regionId"])
        os.makedirs(d, exist_ok=True)
        outputs[r["regionId"]] = open(os.path.join(d, "features.geojsonseq"), "w", encoding="utf-8", newline="\n")
    stats = {r["regionId"]: {"points": 0, "lines": 0, "areas": 0, "relations": 0, "areaErrors": 0} for r in regions}

    def emit(feature, kind):
        e = envelope(walk_coords(feature["geometry"]))
        line = "\x1e" + json.dumps(feature, ensure_ascii=False, separators=(",", ":")) + "\n"
        for r in regions:
            if env_intersects(e, r["bbox"]):
                outputs[r["regionId"]].write(line)
                stats[r["regionId"]][kind] += 1

    for o in osmium.FileProcessor(small_path).with_locations().with_areas():
        if o.is_area():
            tags = {t.k: t.v for t in o.tags}
            if not any(k in tags for k in AREA_KEYS):
                continue
            try:
                geom = json.loads(factory.create_multipolygon(o))
            except Exception:  # invalid multipolygon geometry in the source data
                for r in regions:
                    stats[r["regionId"]]["areaErrors"] += 1
                continue
            props = dict(tags)
            props["@type"] = "way" if o.from_way() else "relation"
            props["@id"] = o.orig_id()
            emit({"type": "Feature", "geometry": geom, "properties": props}, "areas")
        elif o.is_node():
            if len(o.tags) == 0 or not o.location.valid():
                continue
            props = {t.k: t.v for t in o.tags}
            props["@type"] = "node"
            props["@id"] = o.id
            emit({"type": "Feature", "geometry": {"type": "Point", "coordinates": [o.location.lon, o.location.lat]}, "properties": props}, "points")
        elif o.is_way():
            tags = {t.k: t.v for t in o.tags}
            if not any(k in tags for k in LINE_KEYS):
                continue
            if any(not n.location.valid() for n in o.nodes) or len(o.nodes) < 2:
                continue
            coords = [[n.lon, n.lat] for n in o.nodes]
            props = dict(tags)
            props["@type"] = "way"
            props["@id"] = o.id
            props["@way_nodes"] = [n.ref for n in o.nodes]
            emit({"type": "Feature", "geometry": {"type": "LineString", "coordinates": coords}, "properties": props}, "lines")
        elif o.is_relation():
            if o.tags.get("type") != "route":
                continue
            rel = {
                "id": o.id,
                "tags": {t.k: t.v for t in o.tags},
                "members": [{"type": {"n": "node", "w": "way", "r": "relation"}[m.type], "id": m.ref, "role": m.role} for m in o.members],
            }
            for r in regions:
                relations[r["regionId"]].append(rel)
                stats[r["regionId"]]["relations"] += 1

    for f in outputs.values():
        f.close()
    for r in regions:
        with open(os.path.join(out_dir, r["regionId"], "relations.json"), "w", encoding="utf-8") as f:
            json.dump(relations[r["regionId"]], f, ensure_ascii=False)
    return stats


def main():
    source, regions_path, out_dir = sys.argv[1], sys.argv[2], sys.argv[3]
    with open(regions_path, encoding="utf-8") as f:
        regions = json.load(f)
    os.makedirs(out_dir, exist_ok=True)
    header = osmium.io.Reader(source, osmium.osm.osm_entity_bits.NOTHING).header()
    info = {
        "osmosis_replication_timestamp": header.get("osmosis_replication_timestamp", ""),
        "generator": header.get("generator", ""),
        "pyosmium": osmium.__version__ if hasattr(osmium, "__version__") else "4.4.0",
    }
    small_path = os.path.join(out_dir, "regions-union.osm.pbf")
    selection = select_and_write(source, [r["bbox"] for r in regions], small_path)
    stats = export_regions(small_path, regions, out_dir)
    info["selection"] = selection
    info["regions"] = stats
    with open(os.path.join(out_dir, "source-info.json"), "w", encoding="utf-8") as f:
        json.dump(info, f, indent=2)
    print(json.dumps(info, indent=2))


if __name__ == "__main__":
    main()
