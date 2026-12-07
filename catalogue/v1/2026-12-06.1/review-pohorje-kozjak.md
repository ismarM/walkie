# Review sheet — batch `pohorje-kozjak`

Review state: **pending**.
Sample: 6 of 52 routes, seeded draw `f6c-c1` (10 %, at least 5).

For each route open the OSM relation and the line on a map with the OSM path network and the waymark symbol. Confirm:
1. the line follows marked paths and does not cross water, private land or a motorway;
2. the start and end make sense as a hike (a reachable start, a real destination or a loop);
3. the name matches the route;
4. nothing is plainly wrong in the figures.

Batch rule (spec §5.4): if a sampled route fails for a reason an automated check could have caught, fix the check and rebuild. More than one failure rejects the batch.

To sign off, create `data/catalogue/reviews/pohorje-kozjak.json`:
```json
{
  "batch": "pohorje-kozjak",
  "result": "passed",
  "reviewer": "Full Name",
  "reviewedAt": "YYYY-MM-DD",
  "sampleIds": [
    "osm-r14098002",
    "osm-r1671436",
    "osm-r17324956",
    "osm-r19337785",
    "osm-r215548",
    "osm-r2864621"
  ]
}
```

| Route | Distance | Ascent | Difficulty | Start → end | OSM | OK? |
|---|---|---|---|---|---|---|
| osm-r215548 Skomarje – Rogla | 6.7 km | 545 m | unknown | place → place Rogla | https://www.openstreetmap.org/relation/215548 | |
| osm-r1671436 Mislinja – Rogla | 12.6 km | 928 m | unknown | parking → place Rogla | https://www.openstreetmap.org/relation/1671436 | |
| osm-r2864621 Dravograd – Goriški vrh – Košenjak | 8.9 km | — m | unknown | parking → peak Košenjak | https://www.openstreetmap.org/relation/2864621 | |
| osm-r14098002 Čebelarska pot | 2.6 km | 89 m | unknown | road → loop | https://www.openstreetmap.org/relation/14098002 | |
| osm-r17324956 Vitanje – Stenica | 3.5 km | 624 m | unknown | parking → peak Stenica | https://www.openstreetmap.org/relation/17324956 | |
| osm-r19337785 Paka – Paški Kozjak – Špik | 4.7 km | 658 m | unknown | parking → peak Špik | https://www.openstreetmap.org/relation/19337785 | |
