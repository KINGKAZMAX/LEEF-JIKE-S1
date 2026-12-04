// Unit: mm. The outline was recovered from the Z=0 boundary of ABS_Internal_Clip.stl.
const headWidthIncrease = param('Head width increase', 0, {
  min: 0,
  max: 0.2,
  step: 0.1,
  unit: 'mm',
});
const headHalfWidth = (3.47 + headWidthIncrease) / 2;

const outline = [
  [-headHalfWidth, 3.835],
  [-headHalfWidth, 5.485],
  [headHalfWidth, 5.485],
  [headHalfWidth, 3.835],
  [0.915, 3.835],
  [0.715, 3.635],
  [0.715, -5.215],
  [0.445, -5.485],
  [-0.555, -5.485],
  [-1.615, -3.985],
  [-1.615, -3.265],
  [-0.635, -2.965],
  [-0.635, 3.635],
  [-0.835, 3.835],
];

return polygon(outline).extrude(5.6);
