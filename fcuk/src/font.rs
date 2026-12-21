/// Clean geometric stick-font for capital letters A-Z and digits 0-9.
/// Coordinates are in glyph-local space: x in [0, width], y in [-0.5, +0.5] (+y is UP).
///
/// Key design principle for astronomy constellations:
/// Real naked-eye constellations (like Cassiopeia's 5-star W) are defined by a SPARSE set of
/// structural keypoints (corners, junctions, endpoints), NOT dense dotted lines.
/// Requiring ~4-6 bright keypoints per letter lets us find crisp, dark-sky constellations
/// instead of forcing the search into dense noisy star clusters.

#[derive(Clone, Debug)]
pub struct Segment {
    pub x0: f32,
    pub y0: f32,
    pub x1: f32,
    pub y1: f32,
}

impl Segment {
    #[inline]
    pub fn dist_sq(&self, px: f32, py: f32) -> f32 {
        let vx = self.x1 - self.x0;
        let vy = self.y1 - self.y0;
        let wx = px - self.x0;
        let wy = py - self.y0;
        let c1 = vx * wx + vy * wy;
        if c1 <= 0.0 {
            return wx * wx + wy * wy;
        }
        let c2 = vx * vx + vy * vy;
        if c2 <= c1 {
            let dx = px - self.x1;
            let dy = py - self.y1;
            return dx * dx + dy * dy;
        }
        let t = c1 / c2;
        let dx = px - (self.x0 + t * vx);
        let dy = py - (self.y0 + t * vy);
        dx * dx + dy * dy
    }

    #[inline]
    pub fn len(&self) -> f32 {
        ((self.x1 - self.x0).powi(2) + (self.y1 - self.y0).powi(2)).sqrt()
    }
}

#[derive(Clone, Copy, Debug)]
pub struct SamplePoint {
    pub x: f32,
    pub y: f32,
    pub is_vertex: bool,
}

#[derive(Clone, Debug)]
pub struct LetterLayout {
    pub ch: char,
    pub x_min: f32,
    pub x_max: f32,
    pub y_min: f32,
    pub y_max: f32,
    /// Polylines defining the strokes of the letter.
    pub strokes: Vec<Vec<(f32, f32)>>,
    /// Flattened segments for exact point-to-stroke distance queries.
    pub segments: Vec<Segment>,
    /// Minimal structural keypoints required to unambiguously recognize this letter (4-7 per letter).
    pub keypoints: Vec<SamplePoint>,
}

#[derive(Clone, Debug)]
pub struct WordLayout {
    pub word: String,
    pub width: f32,
    pub height: f32,
    pub letters: Vec<LetterLayout>,
    pub all_segments: Vec<Segment>,
}

/// Returns `(width, polylines)` using minimal constellation-grade vertices (like Cassiopeia's W).
fn glyph_strokes(ch: char) -> (f32, Vec<Vec<(f32, f32)>>) {
    let w = 0.62_f32;
    let hw = w * 0.5;
    let strokes: Vec<Vec<(f32, f32)>> = match ch {
        'A' => vec![
            vec![(0.0, -0.5), (0.14, -0.05), (hw, 0.5), (w - 0.14, -0.05), (w, -0.5)],
            vec![(0.14, -0.05), (w - 0.14, -0.05)],
        ],
        'B' => vec![
            vec![(0.0, -0.5), (0.0, 0.02), (0.0, 0.5)],
            vec![(0.0, 0.5), (0.50, 0.5), (0.56, 0.24), (0.0, 0.02)],
            vec![(0.0, 0.02), (0.60, -0.24), (0.48, -0.5), (0.0, -0.5)],
        ],
        'C' => vec![vec![
            (w, 0.38),
            (0.20, 0.50),
            (0.0, 0.0),
            (0.20, -0.50),
            (w, -0.38),
        ]],
        'D' => vec![vec![
            (0.0, -0.5),
            (0.0, 0.5),
            (0.46, 0.44),
            (w, 0.0),
            (0.46, -0.44),
            (0.0, -0.5),
        ]],
        'E' => vec![
            vec![(w, 0.5), (0.0, 0.5), (0.0, 0.02), (0.0, -0.5), (w, -0.5)],
            vec![(0.0, 0.02), (0.48, 0.02)],
        ],
        'F' => vec![
            vec![(0.0, -0.5), (0.0, 0.04), (0.0, 0.5), (w, 0.5)],
            vec![(0.0, 0.04), (0.48, 0.04)],
        ],
        'G' => vec![vec![
            (w, 0.38),
            (0.22, 0.50),
            (0.0, 0.0),
            (0.22, -0.50),
            (w, -0.38),
            (w, 0.0),
            (0.36, 0.0),
        ]],
        'H' => vec![
            vec![(0.0, -0.5), (0.0, 0.0), (0.0, 0.5)],
            vec![(w, -0.5), (w, 0.0), (w, 0.5)],
            vec![(0.0, 0.0), (w, 0.0)],
        ],
        'I' => return (0.20, vec![
            vec![(0.10, -0.5), (0.10, 0.0), (0.10, 0.5)],
        ]),
        'J' => vec![vec![
            (0.14, 0.5),
            (w, 0.5),
            (w, -0.25),
            (0.36, -0.5),
            (0.0, -0.26),
        ]],
        'K' => vec![
            vec![(0.0, -0.5), (0.0, 0.0), (0.0, 0.5)],
            vec![(w, 0.5), (0.0, 0.0), (w, -0.5)],
        ],
        'L' => vec![vec![(0.0, 0.5), (0.0, 0.0), (0.0, -0.5), (w, -0.5)]],
        'M' => return (0.76, vec![vec![
            (0.0, -0.5),
            (0.0, 0.5),
            (0.38, -0.08),
            (0.76, 0.5),
            (0.76, -0.5),
        ]]),
        'N' => vec![vec![(0.0, -0.5), (0.0, 0.5), (w, -0.5), (w, 0.5)]],
        'O' => vec![vec![
            (hw, 0.5),
            (0.0, 0.25),
            (0.0, -0.25),
            (hw, -0.5),
            (w, -0.25),
            (w, 0.25),
            (hw, 0.5),
        ]],
        'P' => vec![
            vec![(0.0, -0.5), (0.0, 0.0), (0.0, 0.5)],
            vec![(0.0, 0.5), (0.50, 0.5), (w, 0.25), (0.48, 0.0), (0.0, 0.0)],
        ],
        'Q' => vec![
            vec![
                (hw, 0.5), (0.0, 0.25), (0.0, -0.25), (hw, -0.5),
                (w, -0.25), (w, 0.25), (hw, 0.5),
            ],
            vec![(0.38, -0.22), (w + 0.04, -0.52)],
        ],
        'R' => vec![
            vec![(0.0, -0.5), (0.0, 0.0), (0.0, 0.5)],
            vec![(0.0, 0.5), (0.50, 0.5), (w, 0.25), (0.34, 0.0), (0.0, 0.0)],
            vec![(0.34, 0.0), (w, -0.5)],
        ],
        'S' => vec![vec![
            (w, 0.40),
            (0.20, 0.50),
            (0.0, 0.20),
            (hw, 0.0),
            (w, -0.22),
            (0.42, -0.50),
            (0.0, -0.38),
        ]],
        'T' => vec![
            vec![(0.0, 0.5), (hw, 0.5), (w, 0.5)],
            vec![(hw, 0.5), (hw, 0.0), (hw, -0.5)],
        ],
        'U' => vec![vec![
            (0.0, 0.50),
            (0.02, -0.22),
            (hw, -0.50),
            (w - 0.02, -0.22),
            (w, 0.50),
        ]],
        'V' => vec![vec![(0.0, 0.5), (0.15, 0.0), (hw, -0.5), (w - 0.15, 0.0), (w, 0.5)]],
        'W' => return (0.82, vec![vec![
            (0.0, 0.5),
            (0.205, -0.5),
            (0.41, 0.12),
            (0.615, -0.5),
            (0.82, 0.5),
        ]]),
        'X' => vec![
            vec![(0.0, 0.5), (hw, 0.0), (w, -0.5)],
            vec![(0.0, -0.5), (hw, 0.0), (w, 0.5)],
        ],
        'Y' => vec![
            vec![(0.0, 0.5), (hw, 0.0), (w, 0.5)],
            vec![(hw, 0.0), (hw, -0.5)],
        ],
        'Z' => vec![vec![(0.0, 0.5), (w, 0.5), (hw, 0.0), (0.0, -0.5), (w, -0.5)]],
        '0' => vec![vec![
            (hw, 0.5), (0.0, 0.25), (0.0, -0.25), (hw, -0.5),
            (w, -0.25), (w, 0.25), (hw, 0.5),
        ]],
        '1' => return (0.36, vec![vec![(0.04, 0.34), (0.20, 0.5), (0.20, -0.5)], vec![(0.0, -0.5), (0.36, -0.5)]]),
        '2' => vec![vec![(0.0, 0.34), (hw, 0.5), (w, 0.28), (0.0, -0.5), (w, -0.5)]],
        '3' => vec![vec![(0.0, 0.42), (w, 0.42), (0.28, 0.02), (w, -0.36), (0.0, -0.44)]],
        '4' => vec![vec![(0.48, -0.5), (0.48, 0.5), (0.0, -0.14), (w, -0.14)]],
        '5' => vec![vec![(w, 0.5), (0.0, 0.5), (0.0, 0.06), (w, -0.16), (0.38, -0.5), (0.0, -0.42)]],
        '6' => vec![vec![(w, 0.44), (0.14, 0.44), (0.0, 0.0), (0.0, -0.42), (w, -0.42), (w, 0.0), (0.0, 0.0)]],
        '7' => vec![vec![(0.0, 0.5), (w, 0.5), (0.38, 0.0), (0.18, -0.5)]],
        '8' => vec![vec![
            (hw, 0.02), (0.04, 0.34), (hw, 0.5), (w - 0.04, 0.34), (hw, 0.02),
            (0.04, -0.34), (hw, -0.5), (w - 0.04, -0.34), (hw, 0.02),
        ]],
        '9' => vec![vec![(0.0, -0.44), (w, -0.44), (w, 0.02), (w, 0.48), (0.0, 0.48), (0.0, 0.02), (w, 0.02)]],
        '♥' | '♡' | '❤' => return (0.72, vec![vec![
            (0.36, -0.50),
            (0.00, 0.14),
            (0.16, 0.48),
            (0.36, 0.24),
            (0.56, 0.48),
            (0.72, 0.14),
            (0.36, -0.50),
        ]]),
        _ => return (0.40, vec![]),
    };
    (w, strokes)
}

impl WordLayout {
    pub fn new(raw_word: &str) -> Self {
        let word = raw_word
            .trim()
            .to_uppercase()
            .replace("<3", "♥")
            .replace(['❤', '♡'], "♥");
        let letter_gap = 0.32_f32;

        let mut raw_letters: Vec<(char, f32, Vec<Vec<(f32, f32)>>)> = Vec::new();
        let mut cursor_x = 0.0_f32;
        for ch in word.chars() {
            if ch == ' ' {
                cursor_x += 0.45;
                continue;
            }
            let (gw, strokes) = glyph_strokes(ch);
            if strokes.is_empty() {
                continue;
            }
            if !raw_letters.is_empty() {
                cursor_x += letter_gap;
            }
            raw_letters.push((ch, cursor_x, strokes));
            cursor_x += gw;
        }

        let total_w = cursor_x.max(0.5);
        let shift_x = -total_w * 0.5;

        let mut letters = Vec::with_capacity(raw_letters.len());
        let mut all_segments = Vec::new();

        for (ch, start_x, strokes_local) in raw_letters {
            let mut strokes = Vec::with_capacity(strokes_local.len());
            let mut segments = Vec::new();
            let mut keypoints: Vec<SamplePoint> = Vec::new();

            let mut x_min = f32::MAX;
            let mut x_max = f32::MIN;
            let mut y_min = f32::MAX;
            let mut y_max = f32::MIN;

            for poly in strokes_local {
                let shifted: Vec<(f32, f32)> = poly
                    .into_iter()
                    .map(|(x, y)| (x + start_x + shift_x, y))
                    .collect();

                for &(x, y) in &shifted {
                    x_min = x_min.min(x);
                    x_max = x_max.max(x);
                    y_min = y_min.min(y);
                    y_max = y_max.max(y);
                    if !keypoints
                        .iter()
                        .any(|kp| (kp.x - x).powi(2) + (kp.y - y).powi(2) < 0.02)
                    {
                        keypoints.push(SamplePoint {
                            x,
                            y,
                            is_vertex: true,
                        });
                    }
                }

                for pair in shifted.windows(2) {
                    let seg = Segment {
                        x0: pair[0].0,
                        y0: pair[0].1,
                        x1: pair[1].0,
                        y1: pair[1].1,
                    };
                    all_segments.push(seg.clone());
                    segments.push(seg);
                }

                strokes.push(shifted);
            }

            letters.push(LetterLayout {
                ch,
                x_min,
                x_max,
                y_min,
                y_max,
                strokes,
                segments,
                keypoints,
            });
        }

        Self {
            word,
            width: total_w,
            height: 1.0,
            letters,
            all_segments,
        }
    }

    #[inline]
    pub fn min_dist_to_any_stroke(&self, x: f32, y: f32) -> f32 {
        let mut best = f32::MAX;
        for seg in &self.all_segments {
            let d2 = seg.dist_sq(x, y);
            if d2 < best {
                best = d2;
            }
        }
        best.sqrt()
    }
}
