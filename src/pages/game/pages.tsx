import {
  Code,
  FlaskConical,
  History,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Settings,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';

interface MenuPage {
  readonly id: string;
  readonly title: string;
  readonly icon: LucideIcon;
  /** What a page that does not exist yet will do. The pages without it exist. */
  readonly plan?: {
    readonly lead: string;
    readonly points: readonly string[];
    /** How to do it until then. */
    readonly today?: ReactNode;
  };
}

/** The pages of a game, in the order and with the names and icons of the platform's site. */
export const PAGES = [
  {
    id: 'code',
    title: 'Code',
    icon: Code,
    plan: {
      lead: 'Look through the files of your game, and make small changes without another program.',
      points: [
        'All files of the game, with a search',
        'A small editor that marks problems in the code',
        'One click to open the folder in VS Code or Cursor',
      ],
      today: 'Change the files in your own editor. The game here follows when you save.',
    },
  },
  { id: 'playtest', title: 'Playtest', icon: Play },
  { id: 'replays', title: 'Replays', icon: History },
  {
    id: 'builds',
    title: 'Builds',
    icon: Package,
    plan: {
      lead: 'Make a finished version of your game, and send it to the platform for others to play.',
      points: [
        'All builds on this computer, with their versions',
        'Build and test with a button, and see what happens while it runs',
        'Upload a build to the platform',
      ],
      today: (
        <>
          Run <code>pnpm exec bgs build</code> in the folder of the game.
        </>
      ),
    },
  },
  {
    id: 'simulation-lab',
    title: 'Simulation Lab',
    icon: FlaskConical,
    plan: {
      lead: 'Let bots play your game a thousand times, and see if it is fair before your friends do.',
      points: [
        'See whether a seat, a color or an opening wins more often than it should',
        'See how long a match takes, and how often it drags on',
        'See what a change of the rules really did, with two results side by side',
      ],
      today: (
        <>
          Run <code>pnpm exec bgs simulate</code> in the folder of the game.
        </>
      ),
    },
  },
  {
    id: 'ai-design-agent',
    title: 'AI Design Agent',
    icon: Sparkles,
    plan: {
      lead: 'Say what bothers you about your game. The agent tries a change on a copy, and you decide what stays.',
      points: [
        'Your game never changes until you accept',
        'Every change comes with its reason, the exact lines and the checks it passed',
        'Later, it tries its ideas in the Simulation Lab',
      ],
    },
  },
  { id: 'settings', title: 'Settings', icon: Settings },
] as const satisfies readonly MenuPage[];

export type PageId = (typeof PAGES)[number]['id'];

/** Remembers that the menu shows only its icons. */
const COLLAPSED = 'studio:menu-collapsed';

/** Leads to the pages of the game. */
export function GameMenu({ shown, onShow }: { shown: PageId; onShow: (page: PageId) => void }) {
  const [isCollapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED) !== null);
  const toggle = isCollapsed ? 'Show the names of the menu' : 'Show only the icons of the menu';
  const ToggleIcon = isCollapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <nav className={isCollapsed ? 'menu collapsed' : 'menu'} aria-label="Pages of the game">
      <button
        type="button"
        className="collapse"
        aria-label={toggle}
        title={toggle}
        onClick={() => {
          if (isCollapsed) localStorage.removeItem(COLLAPSED);
          else localStorage.setItem(COLLAPSED, 'yes');
          setCollapsed(!isCollapsed);
        }}
      >
        <ToggleIcon aria-hidden />
      </button>
      {PAGES.map((page) => {
        const { id, title, icon: Icon } = page;
        const button = (
          <button
            key={id}
            type="button"
            aria-label={title}
            title={isCollapsed ? title : undefined}
            aria-current={id === shown ? 'page' : undefined}
            onClick={() => {
              onShow(id);
            }}
          >
            <Icon aria-hidden />
            <span className="name">{title}</span>
            {'plan' in page && <span className="soon">Soon</span>}
          </button>
        );
        return id === 'ai-design-agent' ? [<hr key="line" />, button] : button;
      })}
    </nav>
  );
}

/** A page that does not exist yet. It has no button that looks as if it worked. */
export function PlannedPage({ page: { title, icon: Icon, plan } }: { page: Required<MenuPage> }) {
  return (
    <div className="planned">
      <p className="coming">Coming soon</p>
      <h2>
        <Icon aria-hidden />
        {title}
      </h2>
      <p className="lead">{plan.lead}</p>
      <section className="card">
        <h3>What is planned</h3>
        <ul>
          {plan.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </section>
      {plan.today !== undefined && (
        <section className="card">
          <h3>Until then</h3>
          <p>{plan.today}</p>
        </section>
      )}
    </div>
  );
}
