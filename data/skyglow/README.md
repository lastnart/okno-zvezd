# World Atlas of Artificial Night Sky Brightness

Falchi, Fabio et al. (2016): [Supplement to: The New World Atlas of Artificial Night Sky Brightness](https://doi.org/10.5880/GFZ.1.4.2016.001). GFZ Data Services. [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/), as documented in the [dataset metadata](https://md.umwelt.info/dataset/metadaten-gfz/oai-doidb-wdc-terra-org-6197).

Falchi et al. (2016): [The New World Atlas of Artificial Night Sky Brightness](https://doi.org/10.1126/sciadv.1600377). Science Advances, 2(6), e1600377.

Adaptation for this noncommercial project: the original GeoTIFF is quantized using Table 1 of the paper and split into gzip-compressed, row-major byte grids. The byte value 255 represents missing data. Uniform blocks are encoded directly in the manifest. The input archive is available from the [GFZ download directory](https://datapub.gfz-potsdam.de/download/10.5880.GFZ.1.4.2016.001/). See `tools/build_skyglow.py` in the source repository.
