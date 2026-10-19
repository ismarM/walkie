# Walkie – Assignment 1: XML and JSON

## Project Description

Walkie is a Smart Hiking Assistant application that aims to help users plan hiking trips by combining trail information, weather forecasts, and points of interest.

For this assignment, I created a TypeScript program that reads data from three XML files, connects related records using IDs, and allows users to filter hiking trails based on different conditions.

The filtered results are displayed in the console and exported to JSON and XML files.

## Technologies Used

- Node.js
- TypeScript
- fast-xml-parser
- fast-xml-validator
- fast-xml-builder

## XML Data Files

The application uses three XML files stored in the `data` directory.

### 1. trails.xml

Contains 15 hiking trails in Slovenia.

Each trail includes information such as its name, region, starting point, destination, distance, duration, difficulty, elevation gain, and date added.

Each trail has a unique ID (e.g. `T001`).

### 2. weather.xml

Contains 15 weather forecasts.

Each forecast includes a date, temperature, precipitation probability, wind speed, and weather description.

Weather forecasts are connected to hiking trails using the `trailId` attribute.

### 3. points_of_interest.xml

Contains 15 points of interest, including viewpoints, mountain huts, drinking water points, and rest areas.

Each point of interest has its own unique ID and references a hiking trail using `trailId`.

A trail can have multiple points of interest or none.

## Application Functionality

The program performs the following operations:

1. Reads and validates all three XML files.
2. Converts XML data into TypeScript objects.
3. Connects trails with weather forecasts and points of interest using IDs.
4. Allows filtering trails by difficulty, distance, and precipitation probability.
5. Displays the filtered trails in a console table.
6. Exports the filtered data to JSON and XML.

The application also checks for duplicate IDs and invalid references between XML files.

## Installation

Node.js and npm are required.

Open the `naloga1` directory and install dependencies:

`npm install`

## Running the Application

To display all hiking trails:

`npm start`

To filter easy trails:

`npm start -- --difficulty=easy`

To find trails shorter than or equal to 5 km:

`npm start -- --maxDistance=5`

To find trails with a maximum precipitation probability of 20%:

`npm start -- --maxPrecipitation=20`

Multiple filters can also be combined:

`npm start -- --difficulty=easy --maxDistance=10 --maxPrecipitation=40`

## Example Output

Using the combined filter above, the program returns four trails:

| Trail | Distance | Difficulty | Precipitation |
|---|---|---|---|
| Šmarna gora | 3.4 km | easy | 10% |
| Logarska dolina | 8.1 km | easy | 15% |
| Tamar | 7.2 km | easy | 30% |
| Polhograjska Grmada | 4.1 km | easy | 15% |

## Exported Files

After running the program, two files are generated:

- `filtrirano.json` – contains the filtered trails as JSON objects.
- `filtrirano.xml` – contains the same filtered trails in XML format.

Both files also include related weather data and points of interest.

The files are overwritten each time the program runs.

## Testing

To check the TypeScript code:

`npm run check`

The XML files are validated when the application starts. The exported JSON and XML files can also be checked using JSON and XML parsers.

## Project Structure

```text
naloga1/
├── data/
│   ├── trails.xml
│   ├── weather.xml
│   └── points_of_interest.xml
├── src/
│   └── index.ts
├── package.json
├── package-lock.json
├── tsconfig.json
├── README.md
├── filtrirano.json
└── filtrirano.xml
```

## Notes

All hiking trail information, weather forecasts, and points of interest are sample data prepared for this assignment, not verified navigation data.

In future development, Walkie will use external APIs such as openrouteservice, Open-Meteo, and OpenStreetMap to retrieve real data.