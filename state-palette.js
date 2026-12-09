import { detectType, parse, render } from 'pele';

const statePalette = new Map([
  ['blue', ['fill:#dcecff', 'stroke:#31639b']],
  ['teal', ['fill:#d4f2ea', 'stroke:#247468']],
  ['yellow', ['fill:#fff1bc', 'stroke:#8c681a']],
  ['pink', ['fill:#fce0ee', 'stroke:#a84f78']],
  ['bugPath', ['stroke-dasharray:5 3']],
]);

export function renderDiagram(source, options) {
  if (detectType(source) !== 'state') return render(source, options);

  const diagram = parse(source, options);
  for (const node of diagram.graph.nodes) {
    const fallbackStyles = node.cssClasses.split(/\s+/)
      .filter((name) => !diagram.classes.has(name))
      .flatMap((name) => statePalette.get(name) ?? []);

    // Pele gives later declarations precedence, so authored styles stay last.
    node.cssCompiledStyles.unshift(...fallbackStyles);
  }
  return render(diagram, options);
}
