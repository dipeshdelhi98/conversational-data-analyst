import { Analyst } from './analyst.js';
import { type Config, loadConfig } from './config.js';
import { openReadOnly } from './db/connection.js';
import { createApp } from './http/app.js';
import { AnthropicInterpreter } from './interpreter/anthropic.js';
import { RuleBasedInterpreter } from './interpreter/ruleBased.js';
import type { QuestionInterpreter } from './interpreter/types.js';
import { FallbackInterpreter } from './interpreter/withFallback.js';

function createInterpreter(config: Config): QuestionInterpreter {
  const builtIn = new RuleBasedInterpreter();
  return config.llmProvider === 'anthropic'
    ? new FallbackInterpreter(new AnthropicInterpreter(config.llmModel), builtIn)
    : builtIn;
}

function main(): void {
  const config = loadConfig();
  const db = openReadOnly(config.databasePath);
  const interpreter = createInterpreter(config);
  const app = createApp(new Analyst(db, interpreter), config);

  const server = app.listen(config.port, (error) => {
    if (error) throw error;
    console.log(`API ready on http://localhost:${config.port} using ${interpreter.name}`);
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => server.close(() => db.close()));
  }
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
