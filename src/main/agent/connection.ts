import Anthropic from '@anthropic-ai/sdk';
import { Problem } from '@boardgame-studio/studio-project';

/** The way to the model, with the designer's own key or with the AI of their plan. */
export interface Connection {
  readonly client: Pick<Anthropic, 'beta'>;
  /** Whether little is left of the AI of the plan, so that the agent has to finish. */
  readonly isLow: () => Promise<boolean>;
}

/** Without a stored key, the client finds one or a sign-in by itself. */
export function connectWithKey(apiKey: string | null): Connection {
  try {
    const client = apiKey === null ? new Anthropic() : new Anthropic({ apiKey });
    return { client, isLow: () => Promise.resolve(false) };
  } catch (error) {
    console.error(error);
    throw apiKey === null ? noKey() : error;
  }
}

const noKey = () =>
  new Problem('There is no key for Anthropic. Paste one in the settings, and try again.');

/** An error of the platform has a code, and words for the designer. Anthropic gives no code. */
function readPlatformError(error: unknown): string | null {
  if (!(error instanceof Anthropic.APIError)) return null;
  const body = error.error as { error?: { code?: unknown; message?: unknown } } | undefined;
  const { code, message } = body?.error ?? {};
  if (typeof code !== 'string' || typeof message !== 'string') return null;
  return code === 'AI_USED_UP' ? `${message} What the agent changed until then is here.` : message;
}

/** Turns an error into words for the designer, without the key. */
export function explain(error: unknown): string {
  if (error instanceof Problem) return error.message;
  const said = readPlatformError(error);
  if (said !== null) return said;
  if (error instanceof Anthropic.AuthenticationError) {
    return 'Anthropic refused the key. Check it in the settings.';
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return `The key may not use this model: ${error.message}`;
  }
  if (error instanceof Anthropic.NotFoundError) {
    return `Anthropic does not know this model. Choose another one in the settings: ${error.message}`;
  }
  if (error instanceof Anthropic.RateLimitError) {
    return 'Anthropic asks to wait before the next request. Try again in a minute.';
  }
  if (error instanceof Anthropic.BadRequestError) {
    return `Anthropic refused the request: ${error.message}`;
  }
  if (error instanceof Anthropic.APIConnectionError) {
    // The sign-in for the AI of the plan can end before the request leaves.
    if (error.cause instanceof Problem) return error.cause.message;
    return 'The Studio could not reach the AI. Check your internet, and try again.';
  }
  if (error instanceof Anthropic.APIError) {
    return `Anthropic answered with an error: ${error.message}`;
  }
  // The client looks for a key only when it sends the first request.
  if (error instanceof Anthropic.CredentialsError) return noKey().message;
  if (error instanceof Anthropic.AnthropicError) {
    console.error(error);
    return 'The answer of Anthropic broke off. What the agent changed until then is still here. Say "go on" to try again.';
  }
  console.error(error);
  return error instanceof Error ? error.message : String(error);
}
