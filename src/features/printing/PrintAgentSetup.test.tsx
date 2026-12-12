import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const release = vi.hoisted(() => ({ current: undefined as undefined | { version: string; size: number; download_url: string } }));
vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  usePrintAgentReleaseQuery: (_arg: unknown, opts?: { skip?: boolean }) => ({ data: opts?.skip ? undefined : release.current }),
}));

import { PrintAgentDownload, PrintAgentSteps } from './PrintersCard';

describe('print agent setup help', () => {
  beforeEach(() => {
    release.current = undefined;
  });

  it('links to the newest release the API publishes', () => {
    release.current = { version: '1.1.0', size: 18_350_080, download_url: 'https://api.example.com/api/v1/print-shop/agent/download/' };
    render(<PrintAgentSteps />);
    const link = screen.getByRole('link', { name: /Download print agent \(Windows, version 1\.1\.0, 18 MB\)/ });
    expect(link).toHaveAttribute('href', 'https://api.example.com/api/v1/print-shop/agent/download/');
    const steps = screen.getByRole('list', { name: 'Set up the print agent' });
    expect(steps).toHaveTextContent('Double-click TNBSPrintAgent.exe');
    expect(steps).toHaveTextContent('Pair and start');
    expect(steps).toHaveTextContent('Print test page');
  });

  it('prefers the URL configured for the build', () => {
    release.current = { version: '1.1.0', size: 1, download_url: 'https://api.example.com/x' };
    render(<PrintAgentDownload url="https://downloads.example.com/TNBSPrintAgent.exe" />);
    expect(screen.getByRole('link', { name: 'Download print agent (Windows)' })).toHaveAttribute('href', 'https://downloads.example.com/TNBSPrintAgent.exe');
  });

  it('says who to ask when nothing is published', () => {
    render(<PrintAgentDownload />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText(/Ask the TheNearByShop team/)).toBeInTheDocument();
  });
});
