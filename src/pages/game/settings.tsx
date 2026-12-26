import { SettingsView, type SettingsApi } from '@boardgame-studio/studio-pages';
import type { SettingsAnswer, GameBridge } from '../../shared/bridge.js';

const { studio } = window as unknown as { readonly studio: GameBridge };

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
  return (
    <SettingsView api={api} inApp openWebsite={(url) => void studio.openWebsite(url)}>
      <section className="card">
        <h3>Planned here</h3>
        <ul>
          <li>The packages that this game has installed, with their versions</li>
          <li>Keys for the AI agents</li>
          <li>More preferences</li>
        </ul>
      </section>
    </SettingsView>
  );
}
