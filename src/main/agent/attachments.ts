import type Anthropic from '@anthropic-ai/sdk';
import { Problem } from '@boardgame-studio/studio-project';
import { LARGEST_FILES, MOST_FILES, type AgentFile } from '../../shared/work.js';

/** Turns files of the designer into documents for the model. Throws a `Problem`. */
export function toDocuments(
  files: readonly AgentFile[],
): Anthropic.Beta.BetaRequestDocumentBlock[] {
  if (files.length > MOST_FILES) throw new Problem(`Add ${MOST_FILES} files at most.`);
  if (files.reduce((sum, { data }) => sum + data.byteLength, 0) > LARGEST_FILES) {
    throw new Problem('The files are too large. Together they can have 20 MB.');
  }
  return files.map(({ name, data }) => {
    const bytes = Buffer.from(data);
    if (bytes.subarray(0, 1024).includes('%PDF-')) {
      return {
        type: 'document',
        title: name,
        source: { type: 'base64', media_type: 'application/pdf', data: bytes.toString('base64') },
      };
    }
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      text = '\0';
    }
    if (text.includes('\0')) throw new Problem(`${name} is neither a PDF nor a text file.`);
    if (text.trim() === '') throw new Problem(`${name} is empty.`);
    return {
      type: 'document',
      title: name,
      source: { type: 'text', media_type: 'text/plain', data: text },
    };
  });
}
