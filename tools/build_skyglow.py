"""Convert the GFZ atlas GeoTIFF to browser-sized class grids.

Usage: python tools/build_skyglow.py path/to/World_Atlas.tif
Requires numpy, gdalinfo and gdal_translate. Run from the repository root.
"""
import argparse
import gzip
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np


BLOCK_SIZE = 2400
NO_DATA = 255
# Falchi et al. (2016), Table 1, expressed as multipliers of the assumed
# natural background. GFZ reports the model's artificial luminance in mcd/m².
CUTS = np.array([0.01, 0.02, 0.04, 0.08, 0.16, 0.32, 0.64,
                 1.28, 2.56, 5.12, 10.2, 20.5, 41]) * 0.174


def build(source, destination):
    info = json.loads(subprocess.check_output(["gdalinfo", "-json", source]))
    width, height = info["size"]
    west, step, x_skew, north, y_skew, y_step = info["geoTransform"]
    if x_skew or y_skew or not np.isclose(step, -y_step) or not np.isclose(west, -180):
        raise ValueError("Expected the regular longitude/latitude grid from GFZ")
    nodata = info["bands"][0].get("noDataValue")
    destination.mkdir(parents=True, exist_ok=True)
    metadata = dict(west=west, north=north, cellSize=step, width=width,
                    height=height, blockSize=BLOCK_SIZE, blocks={})

    with tempfile.TemporaryDirectory(prefix="gfz-atlas-") as directory:
        raw = Path(directory) / "atlas.bin"
        subprocess.run(["gdal_translate", "-q", "-of", "ENVI", "-ot", "Float32", source, raw],
                       check=True)
        raster = np.memmap(raw, mode="r", dtype="<f4", shape=(height, width))
        for y in range(0, height, BLOCK_SIZE):
            for x in range(0, width, BLOCK_SIZE):
                values = raster[y:y+BLOCK_SIZE, x:x+BLOCK_SIZE]
                band = np.searchsorted(CUTS, values, side="right").astype(np.uint8)
                invalid = ~np.isfinite(values) | (values < 0)
                if nodata is not None:
                    invalid |= values == nodata
                band[invalid] = NO_DATA
                key = f"{x}-{y}"
                if np.all(band == band[0, 0]):
                    metadata["blocks"][key] = int(band[0, 0])
                else:
                    metadata["blocks"][key] = "tile"
                    (destination / f"{key}.bin").write_bytes(gzip.compress(band.tobytes(), mtime=0))
        del raster
    (destination / "index.json").write_text(json.dumps(metadata, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--out", type=Path, default=Path("data/skyglow"))
    args = parser.parse_args()
    build(args.source, args.out)
