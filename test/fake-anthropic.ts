import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { onTestFinished } from 'vitest';

type Block =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'tool_use'; readonly name: string; readonly input: unknown };

/** What the model answers, `null` for an answer that never comes, and `cut` for one that ends too early. */
export type Answer = readonly Block[] | 'refusal' | 'cut' | null;

export interface FakeRequest {
  readonly model: string;
  readonly messages: readonly { readonly role: string; readonly content: unknown }[];
}

/** Stands in for the API of Anthropic, so that a test costs nothing. It gives the answers in order. */
export async function startFakeAnthropic(answers: readonly Answer[]) {
  const requests: FakeRequest[] = [];
  const server = createServer((request, response) => {
    let body = '';
    request.setEncoding('utf8').on('data', (text: string) => (body += text));
    request.on('end', () => {
      const answer = answers[requests.length];
      requests.push(JSON.parse(body) as FakeRequest);
      if (answer === undefined) {
        response.writeHead(400, { 'content-type': 'application/json' });
        response.end(
          JSON.stringify({
            type: 'error',
            error: { type: 'invalid_request_error', message: 'The test has no more answers.' },
          }),
        );
        return;
      }
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = (type: string, data: object) =>
        response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      const number = requests.length;
      send('message_start', {
        message: {
          id: `msg_${number}`,
          type: 'message',
          role: 'assistant',
          model: 'claude-test',
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 1, output_tokens: 1 },
        },
      });
      if (answer === null) return;
      if (answer === 'cut') {
        response.end();
        return;
      }
      const blocks = answer === 'refusal' ? [] : answer;
      blocks.forEach((block, index) => {
        const isText = block.type === 'text';
        send('content_block_start', {
          index,
          content_block: isText
            ? { type: 'text', text: '' }
            : { type: 'tool_use', id: `toolu_${number}_${index}`, name: block.name, input: {} },
        });
        send('content_block_delta', {
          index,
          delta: isText
            ? { type: 'text_delta', text: block.text }
            : { type: 'input_json_delta', partial_json: JSON.stringify(block.input) },
        });
        send('content_block_stop', { index });
      });
      const reason =
        answer === 'refusal'
          ? 'refusal'
          : blocks.some(({ type }) => type === 'tool_use')
            ? 'tool_use'
            : 'end_turn';
      send('message_delta', {
        delta: { stop_reason: reason, stop_sequence: null },
        usage: { output_tokens: 1 },
      });
      send('message_stop', {});
      response.end();
    });
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, requests };
}
