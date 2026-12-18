import { extractCsvForStorage } from '../csv.js';

// The edit-project screen uses the same parser and setProjectCsv writer.
// Return only after a successful write so the caller never reports a failed
// rendering of stale results as a failed CSV upload.
export async function saveProjectCsvFile(file, write) {
  const data = extractCsvForStorage(await file.text());
  await write(data);
  return data;
}

function milliseconds(value) {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (value instanceof Date) return value.getTime();
  return typeof value === 'string' ? Date.parse(value) : NaN;
}

export function projectCsvIsNewer(project) {
  const uploaded = milliseconds(project?.csvUpload?.uploadedAt);
  const calculated = milliseconds(project?.lastCalcRun?.calculatedAt);
  return Number.isFinite(uploaded) && Number.isFinite(calculated) && uploaded > calculated;
}
