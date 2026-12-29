import { DatabaseSync } from 'node:sqlite';
import { Analyst } from '../src/analyst.js';
import { createAndSeed } from '../src/db/seedData.js';
import { RuleBasedInterpreter } from '../src/interpreter/ruleBased.js';
import type { QuestionInterpreter } from '../src/interpreter/types.js';

export function createTestAnalyst(interpreter: QuestionInterpreter = new RuleBasedInterpreter()) {
  const db = new DatabaseSync(':memory:');
  createAndSeed(db);
  db.exec('PRAGMA query_only = ON');
  return { db, analyst: new Analyst(db, interpreter) };
}

/** Stands in for a language model that returns whatever we tell it to. */
export const interpreterReturning = (plan: unknown): QuestionInterpreter => ({
  name: 'stub',
  interpret: async () => ({ plan, warnings: [], provider: 'stub' }),
});
