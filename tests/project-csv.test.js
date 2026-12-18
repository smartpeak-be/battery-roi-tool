import { describe, it, expect, vi } from 'vitest';
import { saveProjectCsvFile, projectCsvIsNewer } from '../assets/js/index/project-csv.js';

const csv = 'Van (datum);Van (tijdstip);Tot (datum);Tot (tijdstip);Register;Volume\n01-12-2026;00:00;01-12-2026;00:15;Afname;0,25\n01-12-2026;00:00;01-12-2026;00:15;Injectie;0,10';

describe('calculator project CSV upload', () => {
  it('saves daily totals and quarter-hour values before returning success', async () => {
    const write = vi.fn(async () => {});
    const data = await saveProjectCsvFile({ text: async () => csv }, write);
    expect(write).toHaveBeenCalledWith(data);
    expect(data.dailyCompact.afname).toEqual([0.25]);
    expect(data.dataGranularity).toBe('quarter');
    expect(data.quarterCompact.days).toBe(1);
    expect(data.quarterCompact.whBase64).toHaveLength(512);
  });
  it('does not write invalid CSV and propagates storage failures', async () => {
    const write = vi.fn(async () => { throw new Error('offline'); });
    await expect(saveProjectCsvFile({ text: async () => 'bad' }, write)).rejects.toThrow();
    expect(write).not.toHaveBeenCalled();
    await expect(saveProjectCsvFile({ text: async () => csv }, write)).rejects.toThrow('offline');
  });
  it('detects an upload newer than the stored calculation', () => {
    const t = ms => ({ toMillis: () => ms });
    expect(projectCsvIsNewer({ csvUpload: { uploadedAt: t(2) }, lastCalcRun: { calculatedAt: t(1) } })).toBe(true);
    expect(projectCsvIsNewer({ csvUpload: { uploadedAt: t(1) }, lastCalcRun: { calculatedAt: t(2) } })).toBe(false);
    expect(projectCsvIsNewer({ csvUpload: {} })).toBe(false);
  });
});
