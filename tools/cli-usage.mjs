const count = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;

export function codexUsage(usage) {
  if (!usage || typeof usage !== 'object') return null;
  return {
    scope: 'codex-turn',
    inputTokensIncludingCache: count(usage.input_tokens),
    cachedInputTokens: count(usage.cached_input_tokens),
    cacheCreationInputTokens: null,
    uncachedInputTokens: null,
    outputTokens: count(usage.output_tokens),
    reasoningOutputTokens: count(usage.reasoning_output_tokens),
    modelResponses: null,
  };
}

function claudeTokens(usage, fields) {
  const [input, read, creation, output, thinking] = fields;
  return {
    uncachedInputTokens: count(usage[input]),
    cachedInputTokens: count(usage[read]),
    cacheCreationInputTokens: count(usage[creation]),
    outputTokens: count(usage[output]),
    reasoningOutputTokens: count(usage[thinking]),
  };
}

export function claudeUsage(result) {
  const turn = result?.usage;
  const models = result?.modelUsage;
  const entries = models && typeof models === 'object' && !Array.isArray(models) ? Object.entries(models) : null;
  const byModel = (entries ?? []).filter(([model, usage]) => model.length > 0 && model.length <= 150
    && !/\p{C}/u.test(model) && usage && typeof usage === 'object' && !Array.isArray(usage))
    .map(([model, usage]) => ({ model, ...claudeTokens(usage,
      ['inputTokens', 'cacheReadInputTokens', 'cacheCreationInputTokens', 'outputTokens', 'thinkingTokens']) }));
  if (!turn && !entries) return null;
  return {
    scope: 'claude-final-result',
    mainLoopTurn: turn ? claudeTokens(turn,
      ['input_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens', 'output_tokens', 'thinking_tokens']) : null,
    cumulativeByModel: byModel.length ? byModel : null,
    excludedModelEntries: entries ? entries.length - byModel.length : null,
    modelResponses: null,
  };
}
