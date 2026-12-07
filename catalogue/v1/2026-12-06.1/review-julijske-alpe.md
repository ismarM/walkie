# Review sheet — batch `julijske-alpe`

Review state: **pending**.
Sample: 7 of 70 routes, seeded draw `f6c-c1` (10 %, at least 5).

For each route open the OSM relation and the line on a map with the OSM path network and the waymark symbol. Confirm:
1. the line follows marked paths and does not cross water, private land or a motorway;
2. the start and end make sense as a hike (a reachable start, a real destination or a loop);
3. the name matches the route;
4. nothing is plainly wrong in the figures.

Batch rule (spec §5.4): if a sampled route fails for a reason an automated check could have caught, fix the check and rebuild. More than one failure rejects the batch.

To sign off, create `data/catalogue/reviews/julijske-alpe.json`:
```json
{
  "batch": "julijske-alpe",
  "result": "passed",
  "reviewer": "Full Name",
  "reviewedAt": "YYYY-MM-DD",
  "sampleIds": [
    "osm-r16124723",
    "osm-r16667332",
    "osm-r17497340",
    "osm-r18045560",
    "osm-r18965635",
    "osm-r19118862",
    "osm-r19169575"
  ]
}
```

| Route | Distance | Ascent | Difficulty | Start → end | OSM | OK? |
|---|---|---|---|---|---|---|
| osm-r16124723 Log – Mangartska pl. – Mangartsko sedlo | 7.6 km | — m | demanding | road → peak Rateški Mali Mangart / Piccolo Mangart | https://www.openstreetmap.org/relation/16124723 | |
| osm-r16667332 Vršič – Slemenova špica | 2.8 km | 328 m | demanding | parking → peak Slemenova špica | https://www.openstreetmap.org/relation/16667332 | |
| osm-r17497340 Kupljenik – Babji zob | 2.9 km | 473 m | demanding | parking → viewpoint Babji zob | https://www.openstreetmap.org/relation/17497340 | |
| osm-r18045560 Poljubinske Ravne – Kobilja glava | 3.9 km | 780 m | demanding | road → peak Kobilja glava | https://www.openstreetmap.org/relation/18045560 | |
| osm-r18965635 Bavšica – Kanja – Bavški Grintavec | 5.1 km | 1636 m | very-demanding | parking → peak Bavški Grintavec | https://www.openstreetmap.org/relation/18965635 | |
| osm-r19118862 Soriška peč – Kačji rob | 3.3 km | 330 m | demanding | parking → peak Kačji rob | https://www.openstreetmap.org/relation/19118862 | |
| osm-r19169575 Jasna – Bedančev dom – Ciprnik | 7.0 km | 976 m | demanding | parking → peak Ciprnik | https://www.openstreetmap.org/relation/19169575 | |
