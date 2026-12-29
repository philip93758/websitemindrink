// Optional WebMCP integration. The editor never imports or waits for this module.
let registration;

async function register() {
  if (registration) return;
  const controller = new AbortController();
  const { signal } = controller;
  registration = controller;
  try {
    const context = document.modelContext;
    if (typeof context?.registerTool !== 'function') return;
    const { inputSchema, calculateAlcoholUnits } = await import('/shared/alcohol/agent-contract.js?v=calculator-20261229b');
    if (signal.aborted) return;
    await context.registerTool({
      name: 'calculate_alcohol_units',
      description: 'Calculate alcohol grams, 10 g units, UK units and US drinks for all identical servings together. '
        + 'Supply mL per serving, ABV in percentage points (5 for 5%) and the number of servings. '
        + 'Ask for any missing serving size or strength. Never assume a pint size or ABV.',
      inputSchema,
      annotations: { readOnlyHint: true },
      async execute(input, options) {
        signal.throwIfAborted();
        options?.signal?.throwIfAborted();
        return calculateAlcoholUnits(input);
      },
    }, { signal });
  } catch {
    // Registration and module loading can fail independently of ordinary calculation.
    controller.abort();
  }
}

if (window.top === window) {
  register();
  window.addEventListener('pagehide', () => {
    registration?.abort();
    registration = undefined;
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) register();
  });
}
