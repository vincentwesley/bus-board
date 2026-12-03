// Derives src/worker/data/stations.json from sg-data-hub's mrt-graph.json.
// Usage: node scripts/build-stations.mjs "<path to mrt-graph.json>"
// Data: (c) OpenStreetMap contributors, ODbL 1.0 (via Overpass).
import { readFileSync, writeFileSync } from "node:fs";

const PCD = { EW: "EWL", NS: "NSL", NE: "NEL", CC: "CCL", CE: "CEL", CG: "CGL", DT: "DTL", TE: "TEL", BP: "BPL", SW: "SLRT", SE: "SLRT", STC: "SLRT", PW: "PLRT", PE: "PLRT", PTC: "PLRT" };
const line = (code) => PCD[code.replace(/\d+$/, "")];

const src = process.argv[2] ?? "../sg-data-hub/data/mrt-graph.json";
const g = JSON.parse(readFileSync(src, "utf8"));
const stations = g.stations.map((s) => ({
  code: s.code,
  name: s.name,
  lines: [...new Set([s.code, ...s.interchanges].map(line).filter(Boolean))],
}));
writeFileSync(
  new URL("../src/worker/data/stations.json", import.meta.url),
  JSON.stringify({ source: "(c) OpenStreetMap contributors, ODbL 1.0 (via Overpass)", stations }, null, 1) + "\n",
);
console.log(stations.length, "stations");
