import { SettingsIcon, SettingsView, type SettingsApi } from '@boardgame-studio/studio-pages';
import type { SettingsAnswer, SettingsBridge } from '../shared/bridge.js';

const { studio } = window as unknown as { readonly studio: SettingsBridge };

/** Reads an answer of the main process. Throws its problem. */
async function read(answer: Promise<SettingsAnswer>) {
  const result = await answer;
  if (!result.ok) throw new Error(result.problem);
  return result.info;
}

const api: SettingsApi = {
  read: () => read(studio.readSettings()),
  change: (change) => read(studio.changeSettings(change)),
  setKey: async (name, key) => {
    await read(studio.setKey(name, key));
  },
  removeKey: async (name) => {
    await read(studio.removeKey(name));
  },
};

/** The settings of the designer, for all games. */
export function AppSettings() {
  return <SettingsView api={api} inApp openWebsite={(url) => void studio.openWebsite(url)} />;
}

/** The cog at the right end of the bar. */
export function SettingsButton({ isCurrent, onOpen }: { isCurrent: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      aria-label="Settings"
      title="Settings"
      aria-current={isCurrent ? 'page' : undefined}
      onClick={onOpen}
    >
      <SettingsIcon />
    </button>
  );
}
