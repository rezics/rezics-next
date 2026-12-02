"""Extract pinned MLIT N03 ward geometry from the official release archive."""

import argparse
import hashlib
import json
import math
from pathlib import Path
from zipfile import ZipFile


RECORDS = {
    "13105": (
        "13",
        "Q212713",
        "94f10b26256566db970dd74b09d614f059c1e8a432f9244ac9c4add76c32ff16",
    ),
    "14103": (
        "14",
        "Q1203393",
        "27ab5aa2982fc6fe81e9c0b08ca75d18177e8228527b2e602ce803e681e7e561",
    ),
}
ARCHIVE_DIRECTORY = "https://nlftp.mlit.go.jp/ksj/gml/data/N03/N03-2026"
MAX_POSITIONS = 4096


def orient_ring(ring, *, exterior):
    if len(ring) < 4 or ring[0] != ring[-1]:
        raise ValueError("Expected a closed ring with at least four positions")
    origin_x, origin_y = ring[0]
    signed_double_area = math.fsum(
        (ax - origin_x) * (by - origin_y) - (bx - origin_x) * (ay - origin_y)
        for (ax, ay), (bx, by) in zip(ring, ring[1:])
    )
    if signed_double_area == 0:
        raise ValueError("Expected a nondegenerate ring")
    return ring if (signed_double_area > 0) == exterior else ring[::-1]


def extract(archive, record_id):
    prefecture, wikidata_id, expected_digest = RECORDS[record_id]
    archive_stem = f"N03-20260101_{prefecture}"
    with archive.open("rb") as input_file:
        digest = hashlib.file_digest(input_file, "sha256").hexdigest()
    if digest != expected_digest:
        raise ValueError(f"Unexpected archive digest for {record_id}: {digest}")
    with ZipFile(archive) as source, source.open(f"{archive_stem}.geojson") as data:
        collection = json.load(data)
    if collection["crs"]["properties"]["name"] != "urn:ogc:def:crs:EPSG::6668":
        raise ValueError("Expected EPSG:6668 coordinates")

    matches = [
        feature["geometry"]
        for feature in collection["features"]
        if feature["properties"]["N03_007"] == record_id
    ]
    if len(matches) != 1:
        raise ValueError(f"Expected exactly one geometry for {record_id}")
    geometry = matches[0]
    if geometry["type"] != "MultiPolygon":
        raise ValueError(f"Expected MultiPolygon geometry for {record_id}")
    polygons = geometry["coordinates"]
    if not polygons or any(not polygon for polygon in polygons):
        raise ValueError("Expected a nonempty MultiPolygon")
    if sum(len(ring) for polygon in polygons for ring in polygon) > MAX_POSITIONS:
        raise ValueError(f"Geometry for {record_id} exceeds the Geo position limit")

    # The source GeoJSON already orders coordinates longitude, latitude. The EPSG:9936
    # null transformation keeps those values for WGS 84. Apply RFC 7946 ring winding.
    return {
        "source": {
            "source": "mlit_n03",
            "external_id": record_id,
            "record_revision": "2026-01-01",
            "digest": digest,
            "converter_revision": "mlit-n03@1",
            "field_group": "facts",
        },
        "citation": f"{ARCHIVE_DIRECTORY}/{archive_stem}_GML.zip",
        "wikidataId": wikidata_id,
        "geometry": {
            "type": "MultiPolygon",
            "coordinates": [
                [orient_ring(ring, exterior=index == 0) for index, ring in enumerate(polygon)]
                for polygon in polygons
            ],
        },
        "accuracyMeters": None,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("record_id", choices=RECORDS)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    print(json.dumps(extract(args.archive, args.record_id), indent=2, allow_nan=False))
