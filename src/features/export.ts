import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import type { Reading } from '@/domain/models';
import { toCsv } from '@/lib/csv';
import { AppError } from '@/lib/errors';

const COLUMNS: (keyof Reading & string)[] = [
  'timestamp',
  'meter_id',
  'active_power',
  'reactive_power',
  'apparent_power',
  'power_factor',
  'frequency',
  'voltage_ll_avg',
  'voltage_ln_avg',
  'current_r',
  'current_y',
  'current_b',
  'current_avg',
  'line1_power',
  'line2_power',
  'line3_power',
  'cumulative_energy',
];

/** File names must be safe on every OS the user might AirDrop/email to. */
export function exportFileName(meterId: string, range: string, now = new Date()): string {
  const safe = meterId.replace(/[^A-Za-z0-9_-]/g, '_');
  const stamp = now.toISOString().slice(0, 16).replace(/[:T]/g, '-');
  return `lem_${safe}_${range}_${stamp}.csv`;
}

/**
 * Writes readings to a CSV in the cache directory and opens the share sheet.
 * Cache (not documents) so the OS can reclaim the space; nothing to clean up.
 */
export async function shareReadingsCsv(meterId: string, range: string, rows: Reading[]): Promise<void> {
  if (!rows.length) throw new AppError('validation', 'There is no data in this range to export.');
  const csv = toCsv(rows, COLUMNS);
  const name = exportFileName(meterId, range);

  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  if (!(await Sharing.isAvailableAsync())) {
    throw new AppError('validation', 'Sharing is not available on this device.');
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(csv);
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/csv',
    UTI: 'public.comma-separated-values-text',
    dialogTitle: `Export ${meterId}`,
  });
}
