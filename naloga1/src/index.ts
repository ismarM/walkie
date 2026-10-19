import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { XMLParser } from "fast-xml-parser";
import { SyntaxValidator } from "fast-xml-validator";
import XMLBuilder from "fast-xml-builder"
import { fileURLToPath } from "node:url";

// Data structures matching the XML files

type XmlTrail = {
    "@_id": string;
    name: string;
    region: string;
    startPoint: string;
    endPoint: string;
    distanceKm: string;
    durationMin: string,
    difficulty: string;
    elevationGainM: string;
    dateAdded: string;
    note?: string;
};

type XmlForecast = {
    "@_id": string;
    "@_trailId": string;
    date: string;
    temperatureC: string;
    precipitationProbability: string;
    windSpeedKmh: string;
    description: string;
};

type XmlPointOfInterest = {
    "@_id": string;
    "@_trailId": string;
    name: string;
    type: string;
    distanceFromStartKm: string;
    description: string;
};

type WithId = {
    "@_id": string;
};

// Locate the assignment directory

const projectDir = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ".."
);

// Configure the XML parser

const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    parseTagValue: false,
    parseAttributeValue: false,
})

// Read and deserialize an XML file

function readXml<T>(
    filename: string,
    rootName: string,
    itemName: string
): T[] {
    const path = join(projectDir, "data", filename);
    const content = readFileSync(path, "utf8");

    const validation = SyntaxValidator.validate(content);

    if (validation !== true) {
        throw new Error(
            `Invalid XML in ${filename}: ${JSON.stringify(validation)}`
        );
    }

    const document = parser.parse(content);
    const data = document[rootName]?.[itemName];

    if (data === undefined) {
        throw new Error(`Missing ${itemName} in ${filename}`);
    }

    return Array.isArray(data) ? data : [data];
}

// Convert a required numeric value

function toNumber(value: unknown, field: string): number {
    if (typeof value !== "string" || value.trim() === "") {
        throw new Error(`Missing numeric value: ${field}`);
    }

    const number = Number(value);

    if(!Number.isFinite(number)) {
        throw new Error(`Invalid numeric value: ${field}`);
    }

    return number;
}

// Check that IDs are unique

function checkUniqueIds(
    records: WithId[],
    filename: string
): void {
    const ids = records.map(record => record["@_id"]);

    if (ids.some(id => !id)) {
        throw new Error(`Missing ID in ${filename}`);
    }

    if (new Set(ids).size !== ids.length) {
        throw new Error(`Duplicate IDs in ${filename}`);
    }
}

// 1. LOAD XML FILES

const trails = readXml<XmlTrail>(
    "trails.xml",
    "trails",
    "trail"
);

const forecasts = readXml<XmlForecast>(
    "weather.xml",
    "weatherForecasts",
    "forecast"
);

const pointsOfInterest = readXml<XmlPointOfInterest>(
    "points_of_interest.xml",
    "pointsOfInterest",
    "pointOfInterest"
);

console.log("XML files loaded successfully.");
console.log(`Trails: ${trails.length}`);
console.log(`Weather forecasts: ${forecasts.length}`);
console.log(`Points of interest: ${pointsOfInterest.length}`);

checkUniqueIds(trails, "trails.xml");
checkUniqueIds(forecasts, "weather.xml");
checkUniqueIds(
    pointsOfInterest,
    "points_of_interest.xml"
);

// 2. VALIDATE AND LINK DATA

const trailIds = new Set(
    trails.map(trail => trail["@_id"])
);

for (const forecast of forecasts) {
    if (!trailIds.has(forecast["@_trailId"])) {
        throw new Error(
            `Unknown trail ID in weather.xml: ${forecast["@_trailId"]}`
        );
    }
}

for (const point of pointsOfInterest) {
    if (!trailIds.has(point["@_trailId"])) {
        throw new Error(
            `Unknown trail ID in points_of_interest.xml: ${point["@_trailId"]}`
        );
    }
}


// Index forecasts by trail ID

const weatherByTrail = new Map<string, XmlForecast>();

for (const forecast of forecasts) {
    const trailId = forecast["@_trailId"];

    if (weatherByTrail.has(trailId)) {
        throw new Error(
            `Multiple forecasts found for trail ${trailId}`
        );
    }

    weatherByTrail.set(trailId, forecast);
}

// Combine all three entities
const linkedTrails = trails.map(trail => {
    const trailId = trail["@_id"];
    const forecast = weatherByTrail.get(trailId);

    if (!forecast) {
        throw new Error(
            `Missing weather forecast for trail ${trailId}`
        );
    }

    const trailPoints = pointsOfInterest
        .filter(point => point["@_trailId"] === trailId)
        .map(point => ({
            id: point["@_id"],
            trailId: point["@_trailId"],
            name: point.name,
            type: point.type,
            distanceFromStartKm: toNumber(
                point.distanceFromStartKm,
                "distanceFromStartKm"
            ),
            description: point.description,
        }));

    return {
        id: trailId,
        name: trail.name,
        region: trail.region,
        startPoint: trail.startPoint,
        endPoint: trail.endPoint,
        distanceKm: toNumber(trail.distanceKm, "distanceKm"),
        durationMin: toNumber(trail.durationMin, "durationMin"),
        difficulty: trail.difficulty,
        elevationGainM: toNumber(
            trail.elevationGainM,
            "elevationGainM"
        ),
        dateAdded: trail.dateAdded,
        note: trail.note ?? "",

        weather: {
            id: forecast["@_id"],
            trailId: forecast["@_trailId"],
            date: forecast.date,
            temperatureC: toNumber(
                forecast.temperatureC,
                "temperatureC"
            ),
            precipitationProbability: toNumber(
                forecast.precipitationProbability,
                "precipitationProbability"
            ),
            windSpeedKmh: toNumber(
                forecast.windSpeedKmh,
                "windSpeedKmh"
            ),
            description: forecast.description,
        },

        pointsOfInterest: trailPoints,
    };
});

//3. FILTER DATA

// Read a command'line argument in the form --name=value

function getArgument(name: string): string | undefined {
    const prefix = `--${name}=`;

    const argument = process.argv
        .slice(2)
        .find(value => value.startsWith(prefix));
    
    return argument?.slice(prefix.length);
}

// Read an optional numeric filter

function getMaximum(name: string): number {
    const value = getArgument(name);

    if (value === undefined) {
        return Infinity;
    }

    const number = Number(value);

    if (
        value.trim() === "" ||
        !Number.isFinite(number) ||
        number < 0
    ) {
        throw new Error(`Invalid filter value: ${name}`);
    }

    return number;
}

const difficulty = getArgument("difficulty");
const maxDistance = getMaximum("maxDistance");
const maxPrecipitation = getMaximum("maxPrecipitation");

if (
    difficulty !== undefined &&
    !["easy", "moderate", "hard"].includes(difficulty)
) {
    throw new Error("Difficulty must be easy, moderate or hard.");
}

if (maxPrecipitation > 100 && maxPrecipitation !== Infinity) {
    throw new Error("maxPrecipitation must be between 0 and 100.");
}

const filteredTrails = linkedTrails.filter(trail => {
    const matchesDifficulty =
        difficulty === undefined ||
        trail.difficulty === difficulty;

    const matchesDistance =
        trail.distanceKm <= maxDistance;

    const matchesWeather =
        trail.weather.precipitationProbability <=
        maxPrecipitation;

    return (
        matchesDifficulty &&
        matchesDistance &&
        matchesWeather
    );
});

// 4. DISPLAY RESULTS IN CONSOLE

console.log("\nFiltered hiking trails:");

console.table(
    filteredTrails.map(trail => ({
        ID: trail.id,
        Name: trail.name,
        Region: trail.region,
        "Distance (km)": trail.distanceKm,
        Difficulty: trail.difficulty,
        "Precipitation (%)":
        trail.weather.precipitationProbability,
        "POI count": trail.pointsOfInterest.length,
    }))
);

console.log(`Matching trails: ${filteredTrails.length}`);

// 5. EXPORT FILTERED DATA TO JSON

const jsonPath = join(projectDir, "filtrirano.json");

writeFileSync(
    jsonPath,
    JSON.stringify(filteredTrails, null, 2) + "\n",
    "utf8"
);

// 6. EXPORT THE SAME DATA TO XML

const builder = new XMLBuilder({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    format: true,
    suppressEmptyNode: false,
});

const xmlData = {
    filteredTrails: {
        trail: filteredTrails.map(trail => ({
        "@_id": trail.id,
        name: trail.name,
        region: trail.region,
        startPoint: trail.startPoint,
        endPoint: trail.endPoint,
        distanceKm: trail.distanceKm,
        durationMin: trail.durationMin,
        difficulty: trail.difficulty,
        elevationGainM: trail.elevationGainM,
        dateAdded: trail.dateAdded,
        note: trail.note,

        weather: {
            "@_id": trail.weather.id,
            "@_trailId": trail.weather.trailId,
            date: trail.weather.date,
            temperatureC: trail.weather.temperatureC,
            precipitationProbability:
            trail.weather.precipitationProbability,
            windSpeedKmh: trail.weather.windSpeedKmh,
            description: trail.weather.description,
        },

        pointsOfInterest: {
            pointOfInterest: trail.pointsOfInterest.map(point => ({
            "@_id": point.id,
            "@_trailId": point.trailId,
            name: point.name,
            type: point.type,
            distanceFromStartKm: point.distanceFromStartKm,
            description: point.description,
            })),
        },
        })),
    },
};

const xmlContent =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    builder.build(xmlData);

const xmlPath = join(projectDir, "filtrirano.xml");

writeFileSync(xmlPath, xmlContent, "utf8");

console.log("\nExport completed:");
console.log("- filtrirano.json");
console.log("- filtrirano.xml");

