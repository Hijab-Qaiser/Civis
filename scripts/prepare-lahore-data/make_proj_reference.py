"""
Generate independent projection reference values with PROJ (via pyproj).

The engine projects with proj4js; these values come from the PROJ C library, an independent
implementation, and are committed as a test fixture. Usage:

    python -I make_proj_reference.py <manifest.json> <out.json>
"""
import json
import sys

import pyproj


def main():
    manifest_path, out_path = sys.argv[1], sys.argv[2]
    with open(manifest_path, encoding="utf-8") as f:
        manifest = json.load(f)
    fwd = pyproj.Transformer.from_crs("EPSG:4326", "EPSG:32643", always_xy=True)
    points = []
    for r in manifest["regions"]:
        b = r["lonLatBounds"]
        for i in range(5):
            for j in range(5):
                lon = b["west"] + (b["east"] - b["west"]) * i / 4
                lat = b["south"] + (b["north"] - b["south"]) * j / 4
                points.append({"label": f"{r['regionId']}:{i},{j}", "lonLat": [round(lon, 7), round(lat, 7)]})
    # Wider coverage of the zone and of greater Lahore.
    for label, lon, lat in [
        ("lahore-north", 74.30, 31.70),
        ("lahore-south", 74.35, 31.35),
        ("zone-west-edge", 72.0, 31.5),
        ("zone-east-edge", 78.0, 31.5),
        ("central-meridian", 75.0, 31.5),
    ]:
        points.append({"label": label, "lonLat": [lon, lat]})
    for p in points:
        e, n = fwd.transform(p["lonLat"][0], p["lonLat"][1])
        p["easting"] = round(e, 4)
        p["northing"] = round(n, 4)
    out = {
        "generator": f"pyproj {pyproj.__version__} / PROJ {pyproj.proj_version_str}",
        "source": "EPSG:4326 (lon, lat; always_xy)",
        "target": "EPSG:32643",
        "points": points,
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=1)
    print(f"wrote {len(points)} reference points with {out['generator']}")


if __name__ == "__main__":
    main()
