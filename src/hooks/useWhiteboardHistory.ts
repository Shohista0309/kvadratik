import { useCallback, useState } from 'react';
import type { CanvasElement } from '../types/whiteboard';

export interface HistoryState {
  past: CanvasElement[][];
  present: CanvasElement[];
  future: CanvasElement[][];
}

export function useWhiteboardHistory(initialElements: CanvasElement[] = []) {
  const [history, setHistory] = useState<HistoryState>({
    past: [],
    present: initialElements,
    future: [],
  });

  const commit = useCallback((nextElements: CanvasElement[]) => {
    setHistory((prev) => ({
      past: [...prev.past.slice(-49), prev.present],
      present: nextElements,
      future: [],
    }));
  }, []);

  const replaceWithoutHistory = useCallback((elements: CanvasElement[]) => {
    setHistory({
      past: [],
      present: elements,
      future: [],
    });
  }, []);

  const updatePresentInPlace = useCallback(
    (updater: (current: CanvasElement[]) => CanvasElement[]) => {
      setHistory((prev) => ({
        ...prev,
        present: updater(prev.present),
      }));
    },
    []
  );

  const undo = useCallback(() => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      return {
        past: prev.past.slice(0, -1),
        present: previous,
        future: [prev.present, ...prev.future],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0];
      return {
        past: [...prev.past, prev.present],
        present: next,
        future: prev.future.slice(1),
      };
    });
  }, []);

  const clear = useCallback(() => {
    setHistory((prev) => {
      if (prev.present.length === 0) return prev;
      return {
        past: [...prev.past.slice(-49), prev.present],
        present: [],
        future: [],
      };
    });
  }, []);

  return {
    elements: history.present,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    commit,
    replaceWithoutHistory,
    updatePresentInPlace,
    undo,
    redo,
    clear,
  };
}
