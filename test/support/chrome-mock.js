export function createEvent() {
  return {
    addListener(listener) {
      this.emit = listener;
    },
  };
}

export function recordCalls(calls) {
  return (name, result) =>
    async (...args) => {
      calls.push([name, ...args]);
      return result;
    };
}

export function mockMethods(calls, names) {
  const record = recordCalls(calls);
  return Object.fromEntries(names.map((name) => [name, record(name)]));
}
