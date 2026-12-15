# Sample a pixel by longitude and latitude (WGS 84)
gdallocationinfo --config GDAL_DISABLE_READDIR_ON_OPEN EMPTY_DIR -valonly -wgs84 "/vsicurl/__URL__" 36.8 -1.3
