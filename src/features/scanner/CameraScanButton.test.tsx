import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Provider } from 'react-redux';
import { store } from '@/app/store';

const stop = vi.fn();
vi.mock('@/services/scanner/camera', () => ({
  CameraError: class extends Error {},
  // Reads an EAN-13 (ZXing format 7) as soon as the camera starts.
  startCameraScanner: vi.fn(async (_video: HTMLVideoElement, onCode: (code: string, format: string) => void) => {
    setTimeout(() => onCode(' 8901262150200 ', '7'), 0);
    return { stop };
  }),
}));

import { CameraScanButton, barcodeTypeFromFormat } from './CameraScanButton';
import { SearchInput } from '@/components/forms/SearchInput';

describe('CameraScanButton', () => {
  it('maps ZXing formats to barcode types', () => {
    expect(barcodeTypeFromFormat('7')).toBe('EAN13');
    expect(barcodeTypeFromFormat('14')).toBe('UPC');
    expect(barcodeTypeFromFormat('99')).toBe('OTHER');
  });

  it('opens the camera, returns the first barcode and closes', async () => {
    const onScan = vi.fn();
    render(
      <Provider store={store}>
        <CameraScanButton onScan={onScan} />
      </Provider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Scan barcode with camera' }));
    await waitFor(() => expect(onScan).toHaveBeenCalledWith('8901262150200', 'EAN13'));
    expect(onScan).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(stop).toHaveBeenCalled();
  });

  it('scans into a search box', async () => {
    const onChange = vi.fn();
    render(
      <Provider store={store}>
        <SearchInput value="" onChange={onChange} scan label="Search products" />
      </Provider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Scan a barcode to search' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('8901262150200'));
  });
});
