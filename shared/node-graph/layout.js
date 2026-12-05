const WIDTH = 800, HEIGHT = 520;

// Deterministic layouts: nodes start on a circle; "force" then relaxes with repulsion between all nodes
// and springs along the edges (no randomness, so every participant sees the same picture).
export function layoutGraph(graph, mode) {
    const count = graph.nodes.length;
    const positions = new Map(graph.nodes.map((node, i) => {
        const angle = (2 * Math.PI * i) / Math.max(count, 1);
        return [node.id, { x: WIDTH / 2 + Math.cos(angle) * 190, y: HEIGHT / 2 + Math.sin(angle) * 190 }];
    }));
    if (mode !== 'force' || count < 3) return positions;

    const ideal = Math.sqrt((WIDTH * HEIGHT) / count) * 0.8;
    for (let step = 0; step < 150; step++) {
        const force = new Map(graph.nodes.map(node => [node.id, { x: 0, y: 0 }]));
        for (const a of graph.nodes) for (const b of graph.nodes) {
            if (a.id >= b.id) continue;
            const pa = positions.get(a.id), pb = positions.get(b.id);
            const dx = pa.x - pb.x || 0.01, dy = pa.y - pb.y || 0.01;
            const distance = Math.hypot(dx, dy);
            const push = (ideal * ideal) / distance;
            force.get(a.id).x += (dx / distance) * push; force.get(a.id).y += (dy / distance) * push;
            force.get(b.id).x -= (dx / distance) * push; force.get(b.id).y -= (dy / distance) * push;
        }
        for (const edge of graph.edges) {
            const pa = positions.get(edge.from), pb = positions.get(edge.to);
            if (!pa || !pb) continue;
            const dx = pa.x - pb.x, dy = pa.y - pb.y;
            const distance = Math.hypot(dx, dy) || 0.01;
            const pull = (distance * distance) / ideal;
            force.get(edge.from).x -= (dx / distance) * pull; force.get(edge.from).y -= (dy / distance) * pull;
            force.get(edge.to).x += (dx / distance) * pull; force.get(edge.to).y += (dy / distance) * pull;
        }
        const cooling = 12 * (1 - step / 150) + 0.5;
        for (const node of graph.nodes) {
            const f = force.get(node.id), p = positions.get(node.id);
            const magnitude = Math.hypot(f.x, f.y) || 1;
            p.x = Math.min(WIDTH - 60, Math.max(60, p.x + (f.x / magnitude) * Math.min(magnitude, cooling)));
            p.y = Math.min(HEIGHT - 40, Math.max(40, p.y + (f.y / magnitude) * Math.min(magnitude, cooling)));
        }
    }
    return positions;
}
