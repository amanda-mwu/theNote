import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import { AppState } from 'react-native';

/**
 * A letter keeps its place in the list while it is read. Coming to the list anew calls `regroup`, which puts the opened ones among the others.
 * Call what this returns just before a letter's page opens.
 */
export function useRegroup(regroup: () => void): () => void {
  const reading = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!reading.current) regroup();
      reading.current = false;
      let away = false;
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active' && away) regroup();
        away = state === 'background' || (away && state !== 'active');
      });
      return () => listener.remove();
    }, [regroup]),
  );
  return useCallback(() => {
    reading.current = true;
  }, []);
}
