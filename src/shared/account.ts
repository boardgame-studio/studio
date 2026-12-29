/** What the plan of an account allows. The platform decides it, and checks what costs money itself. */
export interface Plan {
  readonly name: string;
  /** May upload and release games. */
  readonly publish: boolean;
  /** `own` allows the AI of the Studio, with the designer's own key. */
  readonly ai: { readonly own: boolean };
}

/** Who is signed in to the platform, and which AI they have. */
export interface AccountInfo {
  /** Its address. */
  readonly platform: string;
  readonly isSignedIn: boolean;
  /** `null` when nobody is signed in, or has no username there yet. */
  readonly username: string | null;
  /** As the platform said it last, also without internet. `null` when nobody is signed in. */
  readonly plan: Plan | null;
  /** The designer's own choice, which holds for each plan. */
  readonly wantsAi: boolean;
}

/** Whether the Studio shows its AI, and may use it. */
export const hasAi = ({ plan, wantsAi }: Pick<AccountInfo, 'plan' | 'wantsAi'>): boolean =>
  wantsAi && plan?.ai.own === true;
