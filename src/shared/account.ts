/** What the plan of an account allows. The platform decides it, and checks what costs money itself. */
export interface Plan {
  readonly name: string;
  /** May upload and release games. */
  readonly publish: boolean;
  readonly ai: {
    /** Allows the AI of the Studio, with the designer's own key. */
    readonly own: boolean;
    /** Some AI comes with the plan, and the platform has it now. */
    readonly included: boolean;
  };
}

/** Who answers the agent: the AI of the plan, or the designer's own key. */
export type AiSource = 'plan' | 'own';

/** What is left of the AI of the plan. */
export interface Balance {
  readonly monthlyDollars: number;
  readonly leftDollars: number;
  /** Whether the agent may begin with something new. The last of it is for finishing. */
  readonly canStart: boolean;
  /** In milliseconds. */
  readonly renewsAt: number;
}

/** Who is signed in to the platform, and which AI they have. */
export interface AccountInfo {
  /** Its address. */
  readonly platform: string;
  readonly isSignedIn: boolean;
  /** `null` when nobody is signed in, or has no username there yet. */
  readonly username: string | null;
  /** The picture of the account, as a `data:` address. `null` until there is one. */
  readonly picture: string | null;
  /** As the platform said it last, also without internet. `null` when nobody is signed in. */
  readonly plan: Plan | null;
  /** The designer's own choice, which holds for each plan. */
  readonly wantsAi: boolean;
  /**
   * `null` when the plan has AI and the designer has not chosen yet. After a choice, only they change
   * it: the Studio never takes their key because the plan has no AI any more.
   */
  readonly aiSource: AiSource | null;
}

/** Whether the Studio shows its AI, and may use it. */
export const hasAi = ({ plan, wantsAi }: Pick<AccountInfo, 'plan' | 'wantsAi'>): boolean =>
  wantsAi && plan?.ai.own === true;
