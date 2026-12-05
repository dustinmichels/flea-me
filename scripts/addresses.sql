-- Builds public/addresses/<town>.json and public/addresses/index.json from MassGIS Level 3
-- assessor tables in data/ (see README). Run from the repo root: bun run addresses
LOAD spatial;

CREATE TEMP MACRO title(s) AS list_aggregate(
  list_transform(regexp_split_to_array(lower(trim(s)), '\s+'), lambda w: upper(w[1]) || w[2:]),
  'string_agg', ' ');

-- `place` ends each label. Use the town name: the CITY column is full of typos.
-- Boston (data/L3_SHP_M035_BOSTON.zip) is left out for now. Its CITY column is the neighborhood,
-- which is worth keeping in its labels since street names repeat across neighborhoods.
CREATE TEMP TABLE raw AS
SELECT LOC_ID, ADDR_NUM, FULL_STR, 'cambridge' AS town, 'Cambridge' AS place
FROM st_read('/vsizip/data/L3_SHP_M049_CAMBRIDGE.zip/L3_SHP_M049_Cambridge/M049Assess_CY26_FY27.dbf')
UNION ALL
SELECT LOC_ID, ADDR_NUM, FULL_STR, 'medford', 'Medford'
FROM st_read('/vsizip/data/L3_SHP_M176_MEDFORD.zip/L3_SHP_M176_Medford/M176Assess_CY26_FY26.dbf')
UNION ALL
SELECT LOC_ID, ADDR_NUM, FULL_STR, 'somerville', 'Somerville'
FROM st_read('/vsizip/data/L3_SHP_M274_SOMERVILLE.zip/L3_SHP_M274_Somerville/M274Assess_CY25_FY25.dbf');

-- LOC_ID is "F_<x>_<y>": a point inside the parcel in Mass. State Plane feet (EPSG:2249).
CREATE TEMP TABLE addresses AS
SELECT
  town,
  -- Some towns (Boston) write ranges as "210 216"; the app expects "210-216".
  regexp_replace(trim(ADDR_NUM), '\s+', '-', 'g') || ' ' || title(FULL_STR) || ', ' || place AS label,
  round(ST_Y(any_value(pt)), 5) AS lat,
  round(ST_X(any_value(pt)), 5) AS lng
FROM (
  SELECT *, ST_Transform(
    ST_Point(split_part(LOC_ID, '_', 2)::DOUBLE, split_part(LOC_ID, '_', 3)::DOUBLE),
    'EPSG:2249', 'EPSG:4326', always_xy := true) AS pt
  FROM raw
  WHERE LOC_ID LIKE 'F\_%' ESCAPE '\' AND regexp_matches(trim(ADDR_NUM), '^[1-9]') AND trim(FULL_STR) <> ''
)
GROUP BY town, label;

-- The app reads index.json to know which files exist and which place names select each one.
COPY (SELECT town, list(DISTINCT place ORDER BY place) AS places FROM raw GROUP BY town ORDER BY town)
TO 'public/addresses/index.json' (FORMAT json, ARRAY true);
COPY (SELECT label, lat, lng FROM addresses WHERE town = 'cambridge' ORDER BY label)
TO 'public/addresses/cambridge.json' (FORMAT json, ARRAY true);
COPY (SELECT label, lat, lng FROM addresses WHERE town = 'medford' ORDER BY label)
TO 'public/addresses/medford.json' (FORMAT json, ARRAY true);
COPY (SELECT label, lat, lng FROM addresses WHERE town = 'somerville' ORDER BY label)
TO 'public/addresses/somerville.json' (FORMAT json, ARRAY true);
