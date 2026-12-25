import type { Tool } from '../shapes/types';

export const TOOLS: { tool: Tool; name: string; key: string; hint: string }[] = [
  { tool: 'select', name: 'Select', key: 'V', hint: 'Click to select, drag to move, drag empty paper to select several' },
  { tool: 'hand', name: 'Pan', key: 'H', hint: 'Drag to move around. Holding Space does this from any tool' },
  { tool: 'free', name: 'Pencil', key: 'P', hint: 'Draw. Closed boxes, circles and diamonds tidy themselves. Hold Alt to keep the raw line' },
  { tool: 'rect', name: 'Rectangle', key: 'R', hint: 'Drag to draw. Hold Shift for a square' },
  { tool: 'ellipse', name: 'Circle', key: 'O', hint: 'Drag to draw. Hold Shift for a true circle' },
  { tool: 'diamond', name: 'Diamond', key: 'D', hint: 'Drag to draw. Hold Shift for even sides' },
  { tool: 'line', name: 'Line', key: 'L', hint: 'Drag to draw. Hold Shift to snap the angle' },
  { tool: 'arrow', name: 'Arrow', key: 'A', hint: 'Drag from one shape to another and the arrow stays attached' },
  { tool: 'text', name: 'Text', key: 'T', hint: 'Click to type. Double-click a shape to write inside it' },
  { tool: 'eraser', name: 'Eraser', key: 'E', hint: 'Drag across anything to remove it' },
];

export const HELP: [string, string][] = [
  ['Undo, redo', 'Ctrl Z, Ctrl Shift Z'],
  ['Copy, cut, paste', 'Ctrl C, X, V'],
  ['Duplicate', 'Ctrl D'],
  ['Delete', 'Delete or Backspace'],
  ['Select all', 'Ctrl A'],
  ['Nudge 1 px, 10 px', 'Arrows, Shift Arrows'],
  ['Write in the selected shape', 'Enter'],
  ['Zoom', 'Ctrl scroll, Ctrl + and −'],
  ['Reset zoom, fit to content', 'Ctrl 0, Shift 1'],
  ['Save now', 'Ctrl S'],
  ['Open boards', 'Ctrl O'],
  ['Export PNG, SVG', 'Ctrl Shift E, Ctrl Alt E'],
  ['Speak a diagram', 'Hold `'],
  ['Explain the board out loud', 'X'],
  ['Play or pause the explanation', 'Space or K'],
  ['Previous, next sentence', 'Left, Right arrows'],
  ['Mute, speaking speed', 'M, S'],
  ['Paper sounds on or off', 'M'],
  ['Camera on or off', 'C'],
  ['Hide or show the camera preview', 'Shift C'],
  ['This list', '?'],
];
