# Map data

The Bengaluru and Mangaluru base maps contain data © OpenStreetMap contributors, available under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See the [OpenStreetMap attribution and copyright page](https://www.openstreetmap.org/copyright).

- Bengaluru bounds are south 12.875, west 77.473, north 13.074, east 77.835.
- Mangaluru bounds are south 12.823, west 74.775, north 12.923, east 74.958.
- These extracts were retrieved on 7 December 2026 using an Overpass endpoint. The source snapshot timestamp is included in each geography file.
- The geography JSON files contain projected road, metro, park, and water geometry, rounded to the pixel grid for rendering. The frontend draws these on a low-resolution canvas. This is a browsable startup map and does not calculate navigation routes.
- Startup location sources and precision are recorded independently in `geo.js`. A city reference or neighborhood pin shows only the published level of precision.
