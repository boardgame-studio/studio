import type { AgentState } from '../../../shared/work.js';
import { read, work } from '../bridge.js';
import { Store } from '../../ui/store.js';

/** The conversation with the agent. It goes on while another page shows. */
export const agent = new Store<AgentState | null>(null);
work.onAgent(agent.set);

/** Reads it again, such as after another model was chosen in the settings. */
export const refreshAgent = () => void read(work.readAgent()).then(agent.set);
