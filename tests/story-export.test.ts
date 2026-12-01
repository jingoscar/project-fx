import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoryScene } from '../src/story';

const mocks = vi.hoisted(() => ({
  native: { storyVersion: 2, exportStory: vi.fn() },
  available: vi.fn(), share: vi.fn(), remove: vi.fn(), exists: true,
}));
vi.mock('../modules/travel-native', () => ({ requireTravelNative: () => mocks.native }));
vi.mock('expo-sharing', () => ({ isAvailableAsync: mocks.available, shareAsync: mocks.share }));
vi.mock('expo-file-system', () => ({
  File: class { get exists() { return mocks.exists; } delete() { mocks.remove(); } },
}));
import { shareStory } from '../src/services/storyExport';

const scene: StoryScene = { version: 2, index: 1, kind: 'budget', durationMs: 8000, seed: 1, trip: 'Tokyo',
  kicker: 'THE BUDGET ENDING', hook: 'THE PLAN. MEET THE RECEIPTS.', reveal: '80% OF YOUR BUDGET.',
  payoff: 'ROOM LEFT AFTER THE CREDITS.', detail: 'UNDER the budget by SGD 10.00. Recorded spending only.',
  footnote: 'From your log, not your bank.', background: '#C6F447', ink: '#152007',
  items: [{ label: 'THE PLAN', value: 'SGD 50.00', weight: 1, highlight: false },
    { label: 'THE LOG', value: 'SGD 40.00', weight: 0.8, highlight: true }] };
beforeEach(() => {
  vi.clearAllMocks(); mocks.native.storyVersion = 2; mocks.exists = true;
  mocks.available.mockResolvedValue(true); mocks.share.mockResolvedValue(undefined);
  mocks.native.exportStory.mockResolvedValue('file:///tmp/pouchy-story-test.mp4');
});
describe('individual story exports', () => {
  it('exports exactly the selected scene, shares an MP4 and deletes it afterwards', async () => {
    await shareStory(scene, 'mp4', false, () => true);
    expect(mocks.native.exportStory).toHaveBeenCalledWith(JSON.stringify(scene), 'mp4', false);
    expect(mocks.share).toHaveBeenCalledWith('file:///tmp/pouchy-story-test.mp4', expect.objectContaining({ mimeType: 'video/mp4', UTI: 'public.mpeg-4' }));
    expect(mocks.remove).toHaveBeenCalledOnce();
  });
  it('supports a PNG with the same composition and reduced-motion preference', async () => {
    mocks.native.exportStory.mockResolvedValue('file:///tmp/pouchy-story-test.png');
    await shareStory(scene, 'png', true, () => true);
    expect(mocks.native.exportStory).toHaveBeenCalledWith(JSON.stringify(scene), 'png', true);
    expect(mocks.share).toHaveBeenCalledWith('file:///tmp/pouchy-story-test.png', expect.objectContaining({ mimeType: 'image/png' }));
  });
  it('cleans up even if the share sheet fails', async () => {
    mocks.share.mockRejectedValue(new Error('Share unavailable'));
    await expect(shareStory(scene, 'mp4', false, () => true)).rejects.toThrow('Share unavailable');
    expect(mocks.remove).toHaveBeenCalledOnce();
  });
  it('never presents a stale export after dismissal, cancellation or account switch', async () => {
    let active = true;
    mocks.native.exportStory.mockImplementation(async () => { active = false; return 'file:///tmp/pouchy-story-test.mp4'; });
    await expect(shareStory(scene, 'mp4', false, () => active)).rejects.toMatchObject({ code: 'ERR_CANCELED' });
    expect(mocks.share).not.toHaveBeenCalled();
    expect(mocks.remove).toHaveBeenCalledOnce();
  });
  it('surfaces old binaries, missing output and unsupported sharing before posting anything', async () => {
    mocks.native.storyVersion = 1;
    await expect(shareStory(scene, 'mp4', false, () => true)).rejects.toThrow('Rebuild');
    mocks.native.storyVersion = 2;
    mocks.available.mockResolvedValue(false);
    await expect(shareStory(scene, 'mp4', false, () => true)).rejects.toThrow('not available');
    expect(mocks.native.exportStory).not.toHaveBeenCalled();
    mocks.available.mockResolvedValue(true); mocks.exists = false;
    await expect(shareStory(scene, 'mp4', false, () => true)).rejects.toThrow('missing');
    expect(mocks.share).not.toHaveBeenCalled();
  });
});
