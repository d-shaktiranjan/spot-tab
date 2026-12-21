export function createPaletteFixture() {
  const steps = [];
  const messages = [];
  const destinations = [];
  let dismissals = 0;
  let inputSelections = 0;

  return {
    steps,
    messages,
    destinations,
    dismissals: () => dismissals,
    inputSelections: () => inputSelections,
    enterStep(title, placeholder, getRows, options) {
      steps.push({ title, placeholder, getRows, options });
    },
    status(message) {
      messages.push(message);
    },
    async dismiss() {
      dismissals++;
    },
    async dismissAfter(operation) {
      await operation;
      dismissals++;
    },
    openDestination(action, groupId) {
      destinations.push({ action, groupId });
    },
    selectInput() {
      inputSelections++;
    },
    rows(query = '') {
      return steps.at(-1).getRows(query);
    },
  };
}
