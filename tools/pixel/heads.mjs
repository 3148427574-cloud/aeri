// Side-lit cheek, near and far eyes, and a short muzzle. Local coordinates are
// relative to the centre of the head. Leave the lower edge open to the bib.
export function face(p, pet, pose) {
  const { ball, oval, stroke, dot } = p;
  const { x, y, ear, blink, smile, open, low, look, tilt } = pose;
  const cat = pet === "cat",
    bunny = pet === "bunny",
    bear = pet === "panda",
    bird = pet === "chick";
  const ink = "2a2220";
  const ellipse = (a, b, w, h, c) => oval(x + a, y + b, w, h, c);
  const line = (points, c, r = 0) =>
    stroke(
      points.map(([a, b]) => [x + a, y + b]),
      r,
      c,
    );
  const pixel = (a, b, c) => dot(x + a, y + b, c);
  if (cat) {
    // Two pointed ears with terracotta inner fur. Far ear peeks over the crown.
    for (const side of [-1, 1]) {
      const s = side,
        dx = side < 0 ? ear : 0;
      line(
        [
          [s * 8, -4],
          [s * (8 + dx), -9 + low],
          [s * 3, -5],
        ],
        "t",
        1,
      );
      line(
        [
          [s * 8, -4],
          [s * (8 + dx), -9 + low],
          [s * 3, -5],
        ],
        "m",
      );
      line(
        [
          [s * 7, -5],
          [s * 7, -7 + low],
          [s * 5, -5],
        ],
        "r",
      );
    }
    ball(x, y, 10, 7, "m", "s");
    ellipse(-1, -2, 8, 5, "m");
    line(
      [
        [-7, -4],
        [-4, -6],
        [-1, -6],
      ],
      "h",
    );
    for (const k of [-1, 2, 5])
      line(
        [
          [k, -6],
          [k - 1, k === 2 ? -3 : -4],
        ],
        "t",
      );
    line(
      [
        [-9, -1],
        [-6, 0],
        [-8, 0],
      ],
      "t",
    );
    line(
      [
        [-9, 2],
        [-7, 2],
      ],
      "t",
    );
    ellipse(4, 3, 6, 3, "w");
    ellipse(4, 1, 2, 2, "w");
    ellipse(0, 4, 4, 2, "w");
    ellipse(-4, 2, 1, 0, "p");
  } else if (bunny) {
    for (const side of [-1, 1]) {
      const s = side,
        back = side === -1;
      const tipX = s * (back ? 7 : 5) + s * ear - (low > 1 ? (back ? 7 : 5) : low);
      const tipY = -12 + (back ? 1 : 0) + low;
      const end = [tipX, tipY];
      const base = [s * 4, -4];
      line([base, end], "s", 2);
      line([base, [tipX, tipY - 1]], "m", 2);
      line([[s * 4, -5], end], "r", 1);
      line(
        [
          [s * 4, -5],
          [tipX, tipY + 1],
        ],
        "p",
      );
    }
    ball(x, y, 10, 7, "m", "s");
    ellipse(-2, 2, 8, 4, "m");
    ellipse(5, 3, 5, 3, "m");
    ellipse(-3, 2, 1, 0, "p");
    ellipse(9, 2, 1, 0, "p");
  } else if (bear) {
    for (const s of [-1, 1]) {
      const tx = s * (s === 1 ? 7 : 8);
      ball(x + tx, y - 7, 3, 3, "d", "t");
      ellipse(tx - 1, -8, 1, 1, "a");
    }
    ball(x, y, 11, 8, "w", "s");
    ellipse(-2, 1, 8, 5, "w");
    for (const side of [-1, 1]) {
      const ex = side === 1 ? 8 : -2;
      line(
        [
          [ex - side, -2],
          [ex, 0],
          [ex + side, 1],
        ],
        blink ? "a" : "d",
        2,
      );
      line(
        [
          [ex - side, -3],
          [ex, -3],
        ],
        "a",
      );
    }
    ellipse(-4, 4, 1, 0, "p");
    ellipse(9, 4, 1, 0, "p");
  } else if (bird) {
    // The chick uses a single unbroken contour from crown to belly.
    line(
      [
        [-2, -6],
        [-4, -9 + ear],
        [-1, -8],
        [0, -9],
      ],
      "m",
      1,
    );
    line(
      [
        [-3, -9 + ear],
        [-2, -8],
        [0, -9],
      ],
      "h",
    );
    ball(x, y + 2, 10, 9, "m", "s");
    ellipse(-1, 1, 9, 7, "m");
    line(
      [
        [-7, -2],
        [-5, -4],
        [-3, -5],
      ],
      "h",
      1,
    );
    ellipse(3, 7, 5, 3, "h");
    ellipse(-2, 3, 2, 1, "p");
  }
  const near = bird ? 0 : -1,
    far = bird ? 8 : 7;
  for (const ex of [near, far]) {
    const ey = (bird ? 1 : 0) + (ex === far ? -tilt : tilt);
    const a = 2;
    if (blink || smile) {
      const step = smile ? 1 : -1;
      line(
        [
          [ex - 1, ey + step],
          [ex, ey],
          [ex + 1, ey],
          [ex + a, ey + step],
        ],
        bear ? "100f17" : ink,
      );
      if (bear)
        line(
          [
            [ex, ey + 1],
            [ex + 1, ey + 1],
          ],
          "100f17",
        );
    } else {
      for (let k = 0; k <= 1; k++)
        line(
          [
            [ex + k, ey - 1],
            [ex + k, ey + 1],
          ],
          bear ? "14131c" : ink,
        );
      pixel(ex, ey - 1, "w");
      if (look || bear) pixel(ex + 1, ey + 1, bear ? "746457" : "6c4c41");
    }
  }
  if (bird) {
    ellipse(5, 3, 3, 1, "b");
    line(
      [
        [3, 2],
        [6, 2],
        [7, 3],
      ],
      "r",
    );
    if (open) {
      line(
        [
          [4, 4],
          [7, 4],
        ],
        "ae5433",
      );
      line(
        [
          [4, 5],
          [6, 5],
        ],
        "b",
      );
    }
  } else {
    const nx = 4;
    const col = bunny ? "cf736c" : cat ? "873e33" : ink;
    line(
      [
        [nx - 1, 1],
        [nx + 1, 1],
      ],
      col,
    );
    pixel(nx, 2, col);
    const mouth = bear ? "463744" : "7b4a40";
    if (open) {
      ellipse(nx, 4, bear ? 2 : 1, 1, mouth);
      line(
        [
          [nx - 1, 5],
          [nx + 1, 5],
        ],
        "p",
      );
    } else {
      line(
        [
          [nx - 2, 3],
          [nx - 1, 4],
          [nx, 3],
          [nx + 1, 4],
          [nx + 2, 3],
        ],
        mouth,
      );
    }
  }
}
