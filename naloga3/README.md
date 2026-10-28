# Walkie – Assignment 3: Open Data

## Project Description

This assignment is part of **Walkie – Smart Hiking Assistant**, an application designed to help users plan hiking trips by combining trail information, weather forecasts, and points of interest.

The goal of this assignment is to retrieve and visualize open statistical data from Slovenia using the **PC-Axis (.px)** format.

The application displays tourist overnight stays in different types of Slovenian municipalities, with a focus on mountain municipalities.

Users can explore tourism trends over time by selecting a municipality category and a year range.

## Technologies Used

- **Node.js** – Backend runtime
- **TypeScript** – Backend implementation
- **Express.js** – Web server and REST API
- **px** – PC-Axis file parsing
- **Chart.js** – Interactive data visualization
- **HTML, CSS, JavaScript** – Frontend

## Data Source

The application uses official open data provided by the **Statistical Office of the Republic of Slovenia (SURS)** through the Slovenian Open Data Portal (OPSI).

Dataset: *Tourist overnight stays by type of tourist municipality, Slovenia, annually*

- OPSI: https://podatki.gov.si/dataset/sursh073s
- PC-Axis file: https://pxweb.stat.si/SiStatData/Resources/PX/Databases/Data/H073S.PX
- Format: PC-Axis (.px)
- License: CC BY 4.0

The dataset contains annual statistics on tourist overnight stays for different municipality categories, including mountain municipalities.

These statistics provide insight into tourism activity in areas relevant to the Walkie project. They do not directly measure the number of hikers.

## Application Functionality

The application performs the following operations:

1. Downloads a PC-Axis file from the SURS data source.
2. Parses the file and converts the statistical data into TypeScript objects.
3. Exposes the processed data through a REST API.
4. Retrieves the data dynamically when the webpage loads.
5. Displays annual tourist overnight stays using a Chart.js line chart.
6. Allows users to filter data by municipality type and year range.
7. Calculates the percentage change between the first and last selected years.
8. Automatically updates the chart when filters change.

## Dynamic Data Loading

The frontend requests data from the backend using:

`GET /api/tourism`

When the webpage loads, the backend retrieves the PC-Axis file from SURS, parses its contents, and returns the processed records in JSON format.

Each record contains:

- `year` – Statistical year
- `category` – Municipality category
- `overnightStays` – Number of tourist overnight stays

The data is not hardcoded into the chart. It is dynamically retrieved from the source when the page loads.

A copy of the original PC-Axis file is also stored in the `data` directory as a reference.

## Data Visualization and Filtering

The application uses a **Chart.js line chart** to visualize tourism trends over time.

Users can interact with three filters:

- **Municipality type** – Select a category of tourist municipalities.
- **From year** – Choose the beginning of the period.
- **To year** – Choose the end of the period.

Mountain municipalities are selected by default when the category is available in the dataset.

The chart updates automatically when a filter changes, without reloading the webpage.

The application also displays the latest value in the selected period and calculates the percentage change between the first and last available years.

## Project Structure

```text
naloga3/
├── data/
│   └── overnight_stays.px
├── public/
│   ├── index.html
│   └── app.js
├── src/
│   └── server.ts
├── package.json
├── package-lock.json
├── tsconfig.json
└── README.md
```

## Installation

Requirements:

- Node.js
- npm
- Internet connection

Navigate to the `naloga3` directory and install the dependencies:

```bash
npm install
```

## Running the Application

Start the server:

```bash
npm start
```

The application will be available at:

http://localhost:3000

Open this address in a web browser to view the interactive chart.

## Type Checking

To verify the TypeScript code, run:

```bash
npm run check
```

## API Testing

The backend provides the following endpoint:

```text
GET http://localhost:3000/api/tourism
```

The endpoint returns the processed PC-Axis data in JSON format.

Example command:

```bash
curl -s http://localhost:3000/api/tourism
```

The JSON response contains the source URL, retrieval timestamp, number of records, and statistical records.

## Connection to Walkie

Tourism statistics can provide additional context about mountain destinations in Slovenia.

In future versions of Walkie, these data could help users explore tourism trends and discover mountain regions.

This assignment demonstrates how official open data can be integrated into an application, processed, and presented through interactive visualizations.

## Notes

- The application uses official SURS open data.
- The original dataset is provided in PC-Axis format.
- Data is retrieved dynamically when the application loads.
- An internet connection and access to the SURS data source are required.
- The visualization represents tourism statistics, not real-time hiking conditions.

**Data source:** Statistical Office of the Republic of Slovenia (SURS), available through OPSI.

**License:** CC BY 4.0.