import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import conditions from '../conditions/forecast-data.js';

const { fetchOpenMeteoForecast, forecastUrl, parseFieldConditions } = conditions;
const output = resolve(process.argv[2] ?? 'docs/conditions/forecasts.json');
const configuration = await readFile(new URL('../conditions/field-conditions.json', import.meta.url), 'utf8');
const urls = [...new Set(parseFieldConditions(configuration).map(forecastUrl))];

let previous = {};
try {
  previous = JSON.parse(await readFile(output, 'utf8'))?.forecasts ?? {};
} catch (error) {
  if (error.code !== 'ENOENT') console.warn(`Could not read the previous forecasts: ${error.message}`);
}

const results = await Promise.allSettled(urls.map(url => fetchOpenMeteoForecast(url, 20_000)));
const forecasts = {};
let updated = 0;
for (const [index, result] of results.entries()) {
  const url = urls[index];
  if (result.status === 'fulfilled') {
    forecasts[url] = result.value;
    updated += 1;
  } else if (previous[url]?.forecast && Number.isFinite(previous[url].fetchedAt)) {
    forecasts[url] = previous[url];
  }
}

const failures = results.filter(result => result.status === 'rejected');
if (failures.length) {
  console.warn(`::warning::Updated ${updated}/${urls.length} forecasts. First error: ${failures[0].reason.message}`);
}
if (updated === 0) throw new Error('Open-Meteo did not return any forecasts. Keeping the previous snapshot.');

await mkdir(dirname(output), { recursive: true });
const temporary = `${output}.${process.pid}.tmp`;
await writeFile(temporary, JSON.stringify({ generatedAt: Date.now(), forecasts }));
await rename(temporary, output);
console.log(`Published ${Object.keys(forecasts).length} forecasts (${updated} refreshed).`);
