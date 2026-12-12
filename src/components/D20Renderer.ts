type Vector = readonly [number, number, number];

const PHI = (1 + Math.sqrt(5)) / 2;
const VERTICES: readonly Vector[] = [
  [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
  [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
  [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
];

// Each pair of opposing faces sums to 21.
const FACES = [
  [0, 11, 5, 20], [0, 5, 1, 12], [0, 1, 7, 8], [0, 7, 10, 10], [0, 10, 11, 2],
  [1, 5, 9, 16], [5, 11, 4, 6], [11, 10, 2, 14], [10, 7, 6, 4], [7, 1, 8, 18],
  [3, 9, 4, 11], [3, 4, 2, 13], [3, 2, 6, 9], [3, 6, 8, 1], [3, 8, 9, 19],
  [4, 9, 5, 17], [2, 4, 11, 3], [6, 2, 10, 5], [8, 6, 7, 15], [9, 8, 1, 7],
] as const;

export class D20Renderer {
  private static readonly WIDTH = 360;
  private static readonly HEIGHT = 280;
  private readonly restingVertices: Vector[];

  constructor(private readonly context: CanvasRenderingContext2D, face: number) {
    const [a, b, c] = FACES.find(entry => entry[3] === face)!;
    const forward = this.unit(this.faceCenter(VERTICES[a], VERTICES[b], VERTICES[c]));
    const up = this.unit(this.cross(forward, this.cross(VERTICES[a], forward)));
    const right = this.cross(up, forward);
    this.restingVertices = VERTICES.map(vertex => [
      this.dot(vertex, right), this.dot(vertex, up), this.dot(vertex, forward),
    ]);
  }

  draw(spin: number, lift: number, shadowStrength: number): void {
    const context = this.context;
    const x = Math.PI * (5.4 * spin + 0.14 * Math.sin(spin * 17));
    const y = Math.PI * (4.3 * spin - 0.12 * Math.sin(spin * 11));
    const z = Math.PI * 2.6 * spin;
    const vertices = this.restingVertices.map(vertex => this.rotate(vertex, x, y, z));
    const centerX = D20Renderer.WIDTH / 2;
    const scale = 61;
    const floor = 244;
    const lowestPoint = Math.max(...vertices.map(vertex => -vertex[1] * scale));
    const flightCenter = D20Renderer.HEIGHT / 2;
    const groundedCenter = floor - lowestPoint - lift;
    const centerY = flightCenter + (groundedCenter - flightCenter) * shadowStrength;

    context.clearRect(0, 0, D20Renderer.WIDTH, D20Renderer.HEIGHT);
    context.save();
    context.translate(centerX, floor);
    context.scale(1 + lift / 180, 0.18 + lift / 450);
    const shadow = context.createRadialGradient(0, 0, 6, 0, 0, 110);
    shadow.addColorStop(0, `rgba(0, 0, 0, ${shadowStrength * (0.78 - lift / 110)})`);
    shadow.addColorStop(1, 'transparent');
    context.fillStyle = shadow;
    context.fillRect(-110, -110, 220, 220);
    context.restore();

    for (const [a, b, c, number] of FACES) {
      const triangle = [vertices[a], vertices[b], vertices[c]] as const;
      const center = this.faceCenter(...triangle);
      const normal = this.unit(center);
      if (normal[2] <= 0) continue;

      const light = Math.max(0, this.dot(normal, [-0.38, 0.55, 0.74]));
      context.beginPath();
      context.moveTo(centerX + triangle[0][0] * scale, centerY - triangle[0][1] * scale);
      for (const vertex of triangle.slice(1)) {
        context.lineTo(centerX + vertex[0] * scale, centerY - vertex[1] * scale);
      }
      context.closePath();
      const faceFill = context.createLinearGradient(
        centerX + center[0] * scale - 24, centerY - center[1] * scale - 34,
        centerX + center[0] * scale + 24, centerY - center[1] * scale + 34,
      );
      faceFill.addColorStop(0, `hsl(207 55% ${19 + light * 33}%)`);
      faceFill.addColorStop(1, `hsl(220 53% ${10 + light * 23}%)`);
      context.fillStyle = faceFill;
      context.fill();
      context.strokeStyle = `hsl(39 60% ${31 + light * 46}%)`;
      context.lineWidth = 1.25;
      context.stroke();

      if (normal[2] < 0.15) continue;
      const up = this.unit(this.cross(normal, this.cross(triangle[0], normal)));
      const right = this.cross(up, normal);
      context.save();
      context.transform(right[0], -right[1], -up[0], up[1], centerX + center[0] * scale, centerY - center[1] * scale);
      context.font = 'bold 35px Georgia, serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillStyle = '#ffe7ad';
      context.fillText(String(number), 0, -3);
      context.restore();
    }
  }

  private faceCenter(a: Vector, b: Vector, c: Vector): Vector {
    return [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
  }

  private dot(a: Vector, b: Vector): number {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  private cross(a: Vector, b: Vector): Vector {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }

  private unit([x, y, z]: Vector): Vector {
    const length = Math.hypot(x, y, z);
    return [x / length, y / length, z / length];
  }

  private rotate([x, y, z]: Vector, pitch: number, yaw: number, roll: number): Vector {
    const pitchedY = y * Math.cos(pitch) - z * Math.sin(pitch);
    const pitchedZ = y * Math.sin(pitch) + z * Math.cos(pitch);
    const yawedX = x * Math.cos(yaw) + pitchedZ * Math.sin(yaw);
    return [
      yawedX * Math.cos(roll) - pitchedY * Math.sin(roll),
      yawedX * Math.sin(roll) + pitchedY * Math.cos(roll),
      pitchedZ * Math.cos(yaw) - x * Math.sin(yaw),
    ];
  }
}
