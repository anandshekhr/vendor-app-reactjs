import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PrintAgentDownload, PrintAgentSteps } from './PrintersCard';

describe('print agent setup help', () => {
  it('links to the agent download when the build has a URL', () => {
    render(<PrintAgentSteps url="https://downloads.example.com/TNBSPrintAgent.exe" />);
    expect(screen.getByRole('link', { name: /Download print agent/ })).toHaveAttribute('href', 'https://downloads.example.com/TNBSPrintAgent.exe');
    const steps = screen.getByRole('list', { name: 'Set up the print agent' });
    expect(steps).toHaveTextContent('Double-click TNBSPrintAgent.exe');
    expect(steps).toHaveTextContent('Pair and start');
    expect(steps).toHaveTextContent('Print test page');
  });

  it('says who to ask when there is no download link', () => {
    render(<PrintAgentDownload url="" />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText(/Ask the TheNearByShop team/)).toBeInTheDocument();
  });
});
