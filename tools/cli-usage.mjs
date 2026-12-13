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
  const byModel = Object.entries(models ?? {}).filter(([model, usage]) =>
    /^[a-zA-Z0-9_.:/-]{1,150}$/.test(model) && usage && typeof usage === 'object')
    .map(([model, usage]) => ({ model, ...claudeTokens(usage,
      ['inputTokens', 'cacheReadInputTokens', 'cacheCreationInputTokens', 'outputTokens', 'thinkingTokens']) }));
  if (!turn && !byModel.length) return null;
  return {
    scope: 'claude-final-result',
    mainLoopTurn: turn ? claudeTokens(turn,
      ['input_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens', 'output_tokens', 'thinking_tokens']) : null,
    cumulativeByModel: byModel.length ? byModel : null,
    modelResponses: null,
  };
}
