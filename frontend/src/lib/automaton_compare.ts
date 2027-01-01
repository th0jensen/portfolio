export type LabMode = 'blood' | 'haskell' | 'compare';

export type GridCell = readonly [number, number];

type GridSize = {
  width: number;
  height: number;
};

type HaskellBridge = {
  size: () => GridSize | null;
  paint: (from: GridCell, to: GridCell, erase: boolean) => void;
};

const BOARD_LABELS = [
  'Interactive cellular automaton grid',
  'Interaktivt cellulært automatrutenett',
];

let labMode: LabMode = 'blood';
let haskellBridge: HaskellBridge | null = null;
let syncing = false;
let bloodStroke: { last: GridCell | null; erase: boolean; pointerId: number } | null = null;

export function setLabMode(mode: LabMode): void {
  labMode = mode;
  if (mode !== 'compare') bloodStroke = null;
}

export function isCompareMode(): boolean {
  return labMode === 'compare';
}

export function registerHaskellBridge(bridge: HaskellBridge | null): void {
  haskellBridge = bridge;
}

export function syncHaskellStroke(
  from: GridCell,
  to: GridCell,
  erase: boolean,
): void {
  if (labMode !== 'compare' || syncing) return;
  const source = haskellBridge?.size();
  if (!source) return;
  withSync(() => paintBloodStroke(from, to, erase, source));
}

export function attachBloodCanvasSync(surface: HTMLElement): () => void {
  const onPointerDown = (event: PointerEvent) => {
    if (labMode !== 'compare' || syncing || !event.isPrimary) return;
    if (event.button !== 0 && event.button !== 2) return;
    const cell = bloodCellFromPointer(event);
    if (!cell) return;
    bloodStroke = {
      last: cell,
      erase: event.button === 2,
      pointerId: event.pointerId,
    };
    paintHaskellStroke(cell, cell, bloodStroke.erase);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (
      labMode !== 'compare' || syncing || !bloodStroke ||
      bloodStroke.pointerId !== event.pointerId
    ) {
      return;
    }
    const cell = bloodCellFromPointer(event);
    if (!cell) return;
    paintHaskellStroke(bloodStroke.last ?? cell, cell, bloodStroke.erase);
    bloodStroke.last = cell;
  };
  const endStroke = (event: PointerEvent) => {
    if (!bloodStroke || bloodStroke.pointerId !== event.pointerId) return;
    bloodStroke = null;
  };

  surface.addEventListener('pointerdown', onPointerDown);
  surface.addEventListener('pointermove', onPointerMove);
  surface.addEventListener('pointerup', endStroke);
  surface.addEventListener('pointercancel', endStroke);
  return () => {
    surface.removeEventListener('pointerdown', onPointerDown);
    surface.removeEventListener('pointermove', onPointerMove);
    surface.removeEventListener('pointerup', endStroke);
    surface.removeEventListener('pointercancel', endStroke);
    bloodStroke = null;
  };
}

function withSync(task: () => void): void {
  syncing = true;
  try {
    task();
  } finally {
    syncing = false;
  }
}

function paintHaskellStroke(
  from: GridCell,
  to: GridCell,
  erase: boolean,
): void {
  const source = bloodGridSize();
  const target = haskellBridge?.size();
  if (!source || !target || !haskellBridge) return;
  withSync(() => {
    haskellBridge?.paint(
      mapCell(from, source, target),
      mapCell(to, source, target),
      erase,
    );
  });
}

function paintBloodStroke(
  from: GridCell,
  to: GridCell,
  erase: boolean,
  source: GridSize,
): void {
  const target = bloodGridSize() ?? source;
  const start = cellCenter(mapCell(from, source, target), target);
  const end = cellCenter(mapCell(to, source, target), target);
  if (!start || !end) return;
  dispatchBloodPointer('pointerdown', start, erase);
  if (start.x !== end.x || start.y !== end.y) {
    dispatchBloodPointer('pointermove', end, erase);
  }
  dispatchBloodPointer('pointerup', end, erase);
}

function mapCell(cell: GridCell, source: GridSize, target: GridSize): GridCell {
  if (source.width === target.width && source.height === target.height) {
    return cell;
  }
  return [
    Math.min(
      target.width - 1,
      Math.floor((cell[0] + 0.5) * target.width / source.width),
    ),
    Math.min(
      target.height - 1,
      Math.floor((cell[1] + 0.5) * target.height / source.height),
    ),
  ];
}

function bloodGridSize(): GridSize | null {
  const host = document.querySelector('.blood-automaton');
  const text = host?.textContent ?? '';
  const match = text.match(/(\d+)\s*[×x]\s*(\d+)/);
  if (match) {
    return { width: Number(match[1]), height: Number(match[2]) };
  }
  return haskellBridge?.size() ?? { width: 72, height: 72 };
}

function findBloodBoard(): HTMLElement | null {
  for (const label of BOARD_LABELS) {
    const match = document.querySelector<HTMLElement>(
      `#access [aria-label="${label}"], #access-overlay [aria-label="${label}"]`,
    );
    if (match) return match;
  }
  return document.querySelector<HTMLElement>('#surface');
}

function bloodCellFromPointer(event: PointerEvent): GridCell | null {
  const board = findBloodBoard();
  const size = bloodGridSize();
  if (!board || !size) return null;
  const bounds = board.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) return null;
  const x = Math.floor(((event.clientX - bounds.left) / bounds.width) * size.width);
  const y = Math.floor(((event.clientY - bounds.top) / bounds.height) * size.height);
  if (x < 0 || y < 0 || x >= size.width || y >= size.height) return null;
  return [x, y];
}

function cellCenter(
  cell: GridCell,
  size: GridSize,
): { x: number; y: number } | null {
  const board = findBloodBoard();
  if (!board) return null;
  const bounds = board.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) return null;
  return {
    x: bounds.left + ((cell[0] + 0.5) / size.width) * bounds.width,
    y: bounds.top + ((cell[1] + 0.5) / size.height) * bounds.height,
  };
}

function dispatchBloodPointer(
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  point: { x: number; y: number },
  erase: boolean,
): void {
  const surface = document.getElementById('surface');
  if (!surface) return;
  surface.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: point.x,
      clientY: point.y,
      button: erase ? 2 : 0,
      buttons: type === 'pointerup' ? 0 : erase ? 2 : 1,
      pointerId: 99,
      isPrimary: true,
      pointerType: 'mouse',
    }),
  );
}
