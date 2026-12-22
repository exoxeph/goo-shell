export function assignment(connectors, primary, choices) {
    return connectors.map((name, i) => ['work', 'widgets'].includes(choices[name])
        ? choices[name] : i === primary ? 'work' : 'widgets');
}
