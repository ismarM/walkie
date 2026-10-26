
import * as cheerio from "cheerio";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Source website
const SOURCE_URL =
  "https://en.wikipedia.org/wiki/List_of_mountains_in_Slovenia";

// Data structure
type MountainPeak = {
  name: string;
  elevationM: number;
  mountainRange: string | null;
  municipality: string | null;
  wikipediaUrl: string | null;
};

// Project directory
const projectDir = resolve(
  dirname(fileURLToPath(import.meta.url)),
  ".."
);

// 1. Download the HTML page
async function main(): Promise<void> {
  console.log("Fetching mountain data...");

  const response = await fetch(SOURCE_URL, {
    headers: {
      "User-Agent":
        "WalkieStudentParser/1.0 (https://github.com/ismarM/walkie)",
      "Accept": "text/html",
    },
  });

  if (!response.ok) {
    throw new Error(
      `Failed to fetch webpage: HTTP ${response.status}`
    );
  }

  const html = await response.text();

  // 2. Parse HTML using Cheerio
  const $ = cheerio.load(html);

  // Find the table containing mountain peaks
  const table = $("table.wikitable")
    .filter((_, element) => {
      const headers = $(element)
        .find("tr")
        .first()
        .find("th")
        .text();

      return (
        headers.includes("Peak") &&
        headers.includes("Height")
      );
    })
    .first();

  if (table.length === 0) {
    throw new Error("Mountain peaks table not found.");
  }

  // 3. Extract mountain data
  const peaks: MountainPeak[] = [];

  table.find("tr").each((_, row) => {
    const cells = $(row).children("th, td");

    if (cells.length < 5) {
      return;
    }

    const name = $(cells[1]).text().trim();
    const heightText = $(cells[2]).text().trim();

    const heightMatch = heightText.match(/\d[\d,.\s]*/);

    if (!name || !heightMatch) {
      return;
    }

    const elevationM = Number(
      heightMatch[0].replace(/[,\s.]/g, "")
    );

    if (!Number.isFinite(elevationM) || elevationM <= 0) {
      return;
    }

    const mountainRange =
      $(cells[3]).text().trim() || null;

    const municipality =
      $(cells[4]).text().trim() || null;

    const link = $(cells[1])
      .find("a")
      .first()
      .attr("href");

    peaks.push({
      name,
      elevationM,
      mountainRange,
      municipality,
      wikipediaUrl: link
        ? new URL(link, SOURCE_URL).href
        : null,
    });
  });

  if (peaks.length === 0) {
    throw new Error("No mountain data extracted.");
  }

  // 4. Display results
  console.log(`Extracted ${peaks.length} mountain peaks.`);

  console.table(peaks.slice(0, 10));

  // 5. Export to JSON
  const output = {
    source: SOURCE_URL,
    license: "CC BY-SA 4.0",
    retrievedAt: new Date().toISOString(),
    count: peaks.length,
    peaks,
  };

  const outputDir = join(projectDir, "data");

  mkdirSync(outputDir, { recursive: true });

  writeFileSync(
    join(outputDir, "mountain_peaks.json"),
    JSON.stringify(output, null, 2) + "\n",
    "utf8"
  );

  console.log("Data exported to data/mountain_peaks.json");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
