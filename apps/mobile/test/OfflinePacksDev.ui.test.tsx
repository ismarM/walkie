import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { OfflinePacksDevScreen } from '../src/offline/dev/OfflinePacksDevScreen';
import { memoryFiles } from '../src/offline/memory-files';
import { fakeFetcher } from './offline-helpers';

jest.mock('react-native-safe-area-context', () => ({useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0})}));
jest.mock('../src/offline/native-files', () => ({nativeOfflineFiles: () => { throw new Error('native adapter must not be used in tests'); }}));

describe('F8-2 dev harness (injected files and network)', () => {
  it('estimate -> confirm -> download -> verify -> delete all, with progress', async () => {
    // The dev harness plans AWS terrain tiles in development mode; the fake network answers any tile with a valid PNG.
    await render(<OfflinePacksDevScreen onClose={() => {}} files={memoryFiles({prefix: 'dev/'})} fetcher={fakeFetcher().fetch} />);
    expect(screen.queryByLabelText('2 Confirm and download')).toBeNull();                 // nothing can start before an estimate
    await fireEvent.press(screen.getByLabelText('1 Estimate'));
    await waitFor(() => expect(screen.getByText(/estimate: \d+ tiles/)).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('2 Confirm and download'));
    await waitFor(() => expect(screen.getByText(/complete: \d+ tiles/)).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Verify (deep)'));
    await waitFor(() => expect(screen.getByText(/ok=true/)).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Delete all'));
    await waitFor(() => expect(screen.getByText(/all deleted/)).toBeTruthy());
  });
});
