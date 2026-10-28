
import express from "express";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

type PxEntry = Record<string, unknown>;

type PxDocument = {
  variables(): string[];
  entries(): PxEntry[];
};

const Px = require("px") as new (
  content: string
) => PxDocument;

const app = express();

const projectDir = resolve(
  dirname(fileURLToPath(import.meta.url)),
  ".."
);

const PX_URL =
  "https://pxweb.stat.si/SiStatData/Resources/PX/Databases/Data/H073S.PX";

type TourismRecord = {
  year: number;
  category: string;
  overnightStays: number;
};

// Download the original PC-Axis file

async function downloadPx(): Promise<string> {
  const response = await fetch(PX_URL, {
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: {
      "User-Agent":
        "WalkieStudentProject/1.0 (https://github.com/ismarM/walkie)"
    }
  });

  if (!response.ok) {
    throw new Error(
      `SURS returned HTTP ${response.status}`
    );
  }

  const bytes = await response.arrayBuffer();

  // Support UTF-8 and legacy Central European encoding.
  try {
    return new TextDecoder("utf-8", {
      fatal: true
    }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1250").decode(bytes);
  }
}

// Parse the PC-Axis file into data records

function parsePx(content: string): TourismRecord[] {
  const px = new Px(content.replace(/^\uFEFF/, ""));

  const variables = px.variables();

  const yearVariable = variables.find(variable =>
    /LETO|YEAR/i.test(variable)
  );

  const categoryVariable = variables.find(
    variable => variable !== yearVariable
  );

  if (
    variables.length !== 2 ||
    !yearVariable ||
    !categoryVariable
  ) {
    throw new Error(
      `Unexpected PC-Axis dimensions: ${variables.join(", ")}`
    );
  }

  const records: TourismRecord[] = [];

  for (const entry of px.entries()) {
    const year = Number(entry[yearVariable]);

    const category = String(
      entry[categoryVariable] ?? ""
    ).trim();

    const rawValue = String(entry.num ?? "")
      .replace(/["'\s]/g, "")
      .replace(",", ".");

    // Missing or suppressed statistical values
    // are not interpreted as zero.
    if (
      rawValue === "" ||
      rawValue === "-" ||
      /^\.+$/.test(rawValue)
    ) {
      continue;
    }

    const overnightStays = Number(rawValue);

    if (
      !Number.isInteger(year) ||
      !category ||
      !Number.isFinite(overnightStays)
    ) {
      continue;
    }

    records.push({
      year,
      category,
      overnightStays
    });
  }

  if (records.length === 0) {
    throw new Error("No valid PC-Axis records found.");
  }

  return records;
}

// API endpoint used by the frontend

app.get("/api/tourism", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");

  try {
    const content = await downloadPx();
    const records = parsePx(content);

    res.json({
      source: PX_URL,
      fetchedAt: new Date().toISOString(),
      count: records.length,
      records
    });
  } catch (error) {
    console.error("PC-Axis loading failed:", error);

    res.status(502).json({
      error: "Unable to retrieve or parse SURS data."
    });
  }
});

// Serve Chart.js locally

app.use(
  "/vendor/chart",
  express.static(
    join(projectDir, "node_modules/chart.js/dist")
  )
);

// Serve the application

app.use(
  express.static(join(projectDir, "public"))
);

const port = 3000;

app.listen(port, () => {
  console.log(
    `Walkie Open Data running at http://localhost:${port}`
  );
});
