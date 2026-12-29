import { AppError } from '../errors.js';
import type { Interpretation, InterpretationContext, QuestionInterpreter } from './types.js';

/** Keeps the app usable when the AI provider is down, and tells the user it happened. */
export class FallbackInterpreter implements QuestionInterpreter {
  readonly name: string;

  constructor(
    private readonly primary: QuestionInterpreter,
    private readonly backup: QuestionInterpreter,
  ) {
    this.name = primary.name;
  }

  async interpret(question: string, context: InterpretationContext): Promise<Interpretation> {
    try {
      return await this.primary.interpret(question, context);
    } catch (error) {
      // "I can't answer that" is a real answer; only provider failures fall back.
      if (error instanceof AppError) throw error;
      console.error('AI provider failed, using the backup interpreter:', error instanceof Error ? error.message : error);
      const result = await this.backup.interpret(question, context);
      return { ...result, warnings: ['The AI provider is unavailable, so the built-in interpreter answered.', ...result.warnings] };
    }
  }
}
