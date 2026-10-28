
const categorySelect =
  document.getElementById("category");

const fromYearSelect =
  document.getElementById("fromYear");

const toYearSelect =
  document.getElementById("toYear");

const statusElement =
  document.getElementById("status");

const summaryElement =
  document.getElementById("summary");

const canvas =
  document.getElementById("tourismChart");

let records = [];
let chart = null;

function addOptions(select, values) {
  select.innerHTML = "";

  for (const value of values) {
    const option = document.createElement("option");
    option.value = String(value);
    option.textContent = String(value);
    select.appendChild(option);
  }
}

function updateChart() {
  const category = categorySelect.value;
  const fromYear = Number(fromYearSelect.value);
  const toYear = Number(toYearSelect.value);

  if (fromYear > toYear) {
    statusElement.textContent =
      "The starting year must not exceed the ending year.";
    return;
  }

  const filtered = records
    .filter(record =>
      record.category === category &&
      record.year >= fromYear &&
      record.year <= toYear
    )
    .sort((a, b) => a.year - b.year);

  if (chart) {
    chart.destroy();
    chart = null;
  }

  if (filtered.length === 0) {
    statusElement.textContent =
      "No data available for the selected filters.";
    summaryElement.textContent = "";
    return;
  }

  chart = new Chart(canvas, {
    type: "line",

    data: {
      labels: filtered.map(record => record.year),

      datasets: [{
        label: "Tourist overnight stays",
        data: filtered.map(
          record => record.overnightStays
        ),
        borderColor: "#2563eb",
        backgroundColor: "#2563eb",
        tension: 0.2,
        fill: false
      }]
    },

    options: {
      responsive: true,
      maintainAspectRatio: false,

      scales: {
        y: {
          beginAtZero: true,
          title: {
            display: true,
            text: "Number of overnight stays"
          }
        }
      }
    }
  });

  const first = filtered[0];
  const last = filtered[filtered.length - 1];

  let changeText = "";

  if (
    filtered.length > 1 &&
    first.overnightStays !== 0
  ) {
    const percentage =
      ((last.overnightStays - first.overnightStays) /
        first.overnightStays) * 100;

    changeText =
      ` | Change: ${percentage.toFixed(1)}%`;
  }

  summaryElement.textContent =
    `${category}: ${last.overnightStays.toLocaleString("en-US")} ` +
    `overnight stays in ${last.year}${changeText}`;

  statusElement.textContent =
    `Showing ${filtered.length} years of data.`;
}

async function loadData() {
  try {
    const response = await fetch("/api/tourism", {
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error(
        `Failed to load data (HTTP ${response.status})`
      );
    }

    const result = await response.json();

    records = result.records;

    const categories = [
      ...new Set(records.map(record => record.category))
    ].filter(category =>
      category.toLowerCase() !== "slovenija"
    );

    const years = [
      ...new Set(records.map(record => record.year))
    ].sort((a, b) => a - b);

    if (!categories.length || !years.length) {
      throw new Error("The dataset is empty.");
    }

    addOptions(categorySelect, categories);
    addOptions(fromYearSelect, years);
    addOptions(toYearSelect, years);

    // Select mountain municipalities by default.
    const mountainCategory = categories.find(
      category => category.toLowerCase().includes("gorsk")
    );

    categorySelect.value =
      mountainCategory ?? categories[0];

    fromYearSelect.value = String(years[0]);
    toYearSelect.value = String(years[years.length - 1]);

    updateChart();
  } catch (error) {
    console.error(error);

    statusElement.textContent =
      error instanceof Error
        ? error.message
        : "Unable to load data.";
  }
}

// Update the graph when filters change.

categorySelect.addEventListener("change", updateChart);
fromYearSelect.addEventListener("change", updateChart);
toYearSelect.addEventListener("change", updateChart);

// Retrieve new data whenever the page loads.
loadData();
