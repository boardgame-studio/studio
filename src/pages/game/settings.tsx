import { SettingsView, type SettingsApi } from '@boardgame-studio/studio-pages';
import { useEffect, useState } from 'react';
import type { InstalledPackage, SettingsAnswer } from '../../shared/bridge.js';
import { studio } from './bridge.js';
import { AccountCard } from './platform/account-card.js';
import { useHasAi } from './platform/account.js';
import { AiCard } from './platform/ai-card.js';
import { Store, useStore } from './store.js';

/** A key for Anthropic is stored. It can be removed, also without AI. */
const hasAiKey = new Store(false);

/** Reads an answer of the main process. Throws its problem. */
async function read(answer: Promise<SettingsAnswer>) {
  const result = await answer;
  if (!result.ok) throw new Error(result.problem);
  const { anthropic } = result.info.keys;
  hasAiKey.set(anthropic === 'app' || anthropic === 'file');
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
  moveKey: async (name) => {
    await read(studio.moveKey(name));
  },
};

/** The settings of the designer, for all games, and the packages of this one. */
export function AppSettings() {
  const canAsk = useHasAi();
  const hasKey = useStore(hasAiKey);
  return (
    <div className={canAsk ? 'contents' : `contents no-ai ${hasKey ? '' : 'no-ai-key'}`}>
      <SettingsView api={api} inApp openWebsite={(url) => void studio.openWebsite(url)}>
        <AccountCard />
        <AiCard />
        <Packages />
      </SettingsView>
    </div>
  );
}

/** The packages that this game asks for. */
function Packages() {
  const [packages, setPackages] = useState<readonly InstalledPackage[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    void studio.readPackages().then((answer) => {
      if (answer.ok) setPackages(answer.value);
      else setProblem(answer.problem);
    });
  }, []);
  const install = async () => {
    const answer = await studio.installPackages();
    setProblem(answer.ok ? null : answer.problem);
  };
  return (
    <section className="card packages">
      <h3>Packages of this game</h3>
      <p>
        Install them again after a change in a package.json. The game closes for that, and a match
        that is not saved is lost.
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Package</th>
            <th scope="col">Installed version</th>
          </tr>
        </thead>
        <tbody>
          {packages.map(({ name, version }) => (
            <tr key={name}>
              <td>{name}</td>
              <td>{version ?? 'Not installed'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {problem !== null && (
        <p role="alert" className="problem">
          {problem}
        </p>
      )}
      <div className="actions">
        <button type="button" onClick={() => void install()}>
          Install packages
        </button>
      </div>
    </section>
  );
}
