export interface InterpretationContext {
  /** Latest date in the data. "Last month" is relative to this, not to the server clock. */
  asOf: string;
}

export interface Interpretation {
  /** Untrusted until it has passed validatePlan. */
  plan: unknown;
  warnings: string[];
  provider: string;
}

/** Turns a question into a query plan. Throws UnsupportedQuestionError when it cannot. */
export interface QuestionInterpreter {
  readonly name: string;
  interpret(question: string, context: InterpretationContext): Promise<Interpretation>;
}
