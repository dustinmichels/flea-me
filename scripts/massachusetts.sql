-- Builds src/massachusetts.json, the state outline used to refuse locations outside Massachusetts.
-- Source: US Census cartographic boundary file (1:500k). Run from the repo root: bun run massachusetts
LOAD spatial;

COPY (
  SELECT ST_AsGeoJSON(ST_ReducePrecision(geom, 0.00001))::JSON AS geometry
  FROM st_read('/vsizip//vsicurl/https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_us_state_500k.zip')
  WHERE STUSPS = 'MA'
) TO 'src/massachusetts.json' (FORMAT json);
