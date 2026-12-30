import { useEffect, useState } from 'react';
import type { InstalledPackage } from '../../shared/bridge.js';
import { openSettings } from '../profile/settings-dialog.js';
import { studio } from './bridge.js';

/** The settings of this game. Those of the designer are in the top bar. */
export function GameSettings() {
  return (
    <div className="settings-page">
      <h2>Settings of this game</h2>
      <p>
        Your account, your keys and the AI are the same for all games.{' '}
        <button type="button" className="text-button" onClick={openSettings}>
          Open the settings of the Studio
        </button>
      </p>
      <Packages />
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
      <h3>Packages</h3>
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
