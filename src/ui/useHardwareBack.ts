import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';

/** Android's back button while this screen is in front. Return true when it was handled here. */
export function useHardwareBack(handle: () => boolean) {
  const latest = useRef(handle);
  useEffect(() => {
    latest.current = handle;
  });
  useFocusEffect(
    useCallback(() => {
      const listener = BackHandler.addEventListener('hardwareBackPress', () => latest.current());
      return () => listener.remove();
    }, []),
  );
}
