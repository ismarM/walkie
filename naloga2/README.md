# Walkie – Assignment 2: Web Parser

## Description

This assignment is part of Walkie – Smart Hiking Assistant.

The application uses a TypeScript web parser to extract information about mountain peaks in Slovenia from a Wikipedia page.

The extracted information includes mountain names, elevations, mountain ranges, municipalities, and source links.

The results are saved to `data/mountain_peaks.json` for potential use in the Walkie application.

## Technologies

- Node.js
- TypeScript
- Cheerio

## Installation

```bash
npm install
```

## Running the Parser

```bash
npm start
```

## Type Checking

```bash
npm run check
```

## Data Source

Wikipedia contributors, "List of mountains in Slovenia":

https://en.wikipedia.org/wiki/List_of_mountains_in_Slovenia

License: CC BY-SA 4.0

The data is extracted and converted from an HTML table into JSON.

## Output

The generated file is `data/mountain_peaks.json`.

It includes the source URL, retrieval date, and extracted mountain peak information.

The dataset provides additional information about Slovenian mountain destinations that could be displayed in future versions of Walkie.