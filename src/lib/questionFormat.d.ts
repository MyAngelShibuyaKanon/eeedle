import type { Question } from "./questions";

export interface ParseQuestionOptions {
  fallbackId?: string;
  fallbackCourse?: string;
}

export function parseQuestionMdx(rawText: string, options?: ParseQuestionOptions): Question;
export function serializeQuestionMdx(question: Question): string;
