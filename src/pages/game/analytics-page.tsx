import { drawChart, pairViews } from '@boardgame-studio/runtime-batch';
import {
  Analytics,
  ChartSettingsNote,
  type Chosen,
} from '@boardgame-studio/design-system/analytics';
import { Button } from '@boardgame-studio/design-system/button';
import { Loading, Skeleton, State } from '@boardgame-studio/design-system/state';
import { ChartColumn, Eye, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PlatformReports } from '../../shared/work.js';
import { account } from '../profile/account.js';
import { SignInButton } from '../profile/sign-in-button.js';
import { useStore } from '../ui/store.js';
import { messageOf, plural } from '../ui/words.js';
import { read, studio, work } from './bridge.js';
import { PairedCharts, type ChartName } from '@boardgame-studio/design-system/paired-charts';
import { ReportCharts } from '@boardgame-studio/design-system/report-charts';
import { PageHead } from './page-head.js';
import { isReleased } from './platform/uploads.js';

/** How the matches of the released game went on the platform, as on its own page there. */
export function AnalyticsPage() {
  const known = useStore(account);
  const released = useStore(isReleased);
  return (
    <div className="grid gap-5">
      <PageHead title="Analytics">
        How the matches of your game went and ran on the platform: who won, how long turns took, and
        how the bots did. Only you see it.
      </PageHead>
      {known?.isSignedIn === false ? (
        <State icon={ChartColumn} title="Sign in to see the numbers" action={<SignInButton />} />
      ) : released === false ? (
        <State icon={ChartColumn} title="Not released yet">
          The numbers come from matches on the platform. Upload a build, and release it there.
        </State>
      ) : (
        <Numbers platform={known?.platform ?? ''} />
      )}
    </div>
  );
}

interface Shown {
  readonly chosen: Chosen;
  readonly first: PlatformReports;
  /** The build beside the first one. */
  readonly second: PlatformReports | null;
}

function Numbers({ platform }: { platform: string }) {
  const [chosen, setChosen] = useState<Chosen>({ build: null, with: null, who: null });
  /** Another number loads them again. */
  const [round, setRound] = useState(0);
  const [shown, setShown] = useState<Shown | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let isActive = true;
    const { build, with: other, who } = chosen;
    Promise.all([
      read(work.readReports({ build, who })),
      other === null ? null : read(work.readReports({ build: other, who })),
    ]).then(
      ([first, second]) => {
        if (!isActive) return;
        if (first === null) {
          setProblem('Sign in again to see them.');
          return;
        }
        setProblem(null);
        setShown({ chosen, first, second });
      },
      (error: unknown) => {
        if (isActive) setProblem(messageOf(error));
      },
    );
    return () => {
      isActive = false;
    };
  }, [chosen, round]);
  if (problem !== null) {
    return (
      <State
        failed
        icon={TriangleAlert}
        title="The numbers did not load"
        action={
          <Button
            onClick={() => {
              setProblem(null);
              setRound(round + 1);
            }}
          >
            Try again
          </Button>
        }
      >
        {problem}
      </State>
    );
  }
  if (shown === null) {
    return (
      <Loading label="Loading the numbers…" className="grid gap-5">
        <Skeleton className="h-17.5" />
        <Skeleton className="h-28" />
        <Skeleton className="h-80" />
      </Loading>
    );
  }
  const { first, second } = shown;
  const { charts, names, selected } = first;
  const nameOf = (build: number | null, matches: number): ChartName => ({
    title: build === null ? 'All builds' : `Build ${names[build] ?? build}`,
    detail: plural(matches, 'match', 'matches'),
  });
  const without = selected.matches - charts.matches;
  return (
    <Analytics
      names={names}
      data={first}
      chosen={shown.chosen}
      isLoading={shown.chosen !== chosen}
      onChoose={({ build, with: other, who }) => {
        // A build beside itself says nothing.
        setChosen({ build, with: other === build ? null : other, who });
      }}
      watch={(matchId) => (
        <Button
          size="small"
          title="It opens on the website"
          onClick={() => void studio.openWebsite(`${platform}/play/${matchId}/replay`)}
        >
          <Eye aria-hidden />
          Watch
        </Button>
      )}
    >
      {(charts.matches > 0 || charts.problem !== null) && <ChartSettingsNote settings={charts} />}
      {second ? (
        <PairedCharts
          draw={drawChart}
          sections={pairViews(charts.sections, second.charts.sections)}
          names={[
            nameOf(shown.chosen.build, charts.matches),
            nameOf(shown.chosen.with, second.charts.matches),
          ]}
        />
      ) : (
        <ReportCharts sections={charts.sections} draw={drawChart} />
      )}
      {charts.matches > 0 && without > 0 && (
        <p className="text-sm text-quiet">
          The charts are of {plural(charts.matches, 'match', 'matches')}. For {without} more, the
          game could not say how it went, or there are too many to read at once.
        </p>
      )}
    </Analytics>
  );
}
