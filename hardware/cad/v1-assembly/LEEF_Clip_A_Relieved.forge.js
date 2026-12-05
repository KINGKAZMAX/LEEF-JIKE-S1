// LEEF A tooth with a relieved T-head. Dimensions are in mm.
const headWidth = param('T head width', 3.65, { min: 3.47, max: 3.77, step: 0.01, unit: 'mm' });
const headHeight = param('T head height', 1.83, { min: 1.65, max: 1.95, step: 0.01, unit: 'mm' });
const cornerRelief = param('T head corner relief', 0.07, { min: 0.03, max: 0.12, step: 0.01, unit: 'mm' });

const halfWidth = headWidth / 2;
const headCenterY = 4.66;
const headBottom = headCenterY - headHeight / 2;
const headTop = headCenterY + headHeight / 2;
const extrusionDepth = 5.60;

// Retain the A waist, tooth and lead-in. Narrow only the blend into the T head.
const rootY = 3.34;
const rootLeft = -0.635;
const rootRight = 0.715;
const blendLeft = -0.790;
const blendRight = 0.870;
const lockingFaceY = -2.995;
const toothX = -1.715;

function quadraticPoints(start, control, end, segments = 7) {
  return Array.from({ length: segments }, (_, index) => {
    const t = (index + 1) / segments;
    const s = 1 - t;
    return start.map((coordinate, axis) => (
      s * s * coordinate + 2 * s * t * control[axis] + t * t * end[axis]
    ));
  });
}

const outline = [
  [-halfWidth + cornerRelief, headTop],
  [-halfWidth, headTop - cornerRelief],
  [-halfWidth, headBottom + cornerRelief],
  [-halfWidth + cornerRelief, headBottom],
  [blendLeft, headBottom],
  ...quadraticPoints([blendLeft, headBottom], [rootLeft, headBottom], [rootLeft, rootY]),
  [-0.285, -2.65],
  ...quadraticPoints([-0.285, -2.65], [-0.285, lockingFaceY], [-0.535, lockingFaceY]),
  [toothX, lockingFaceY],
  [toothX, -3.985],
  [-0.555, -5.485],
  [0.445, -5.485],
  [rootRight, -5.215],
  [rootRight, rootY],
  ...quadraticPoints([rootRight, rootY], [rootRight, headBottom], [blendRight, headBottom]),
  [halfWidth - cornerRelief, headBottom],
  [halfWidth, headBottom + cornerRelief],
  [halfWidth, headTop - cornerRelief],
  [halfWidth - cornerRelief, headTop],
];

return polygon(outline).extrude(extrusionDepth);
