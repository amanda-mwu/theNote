import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { Icon, type IconName } from '../../art';
import { MAX_CONTENT_WIDTH, useTheme } from '../theme';
import { announce } from './announce';
import { Button, IconButton } from './Button';
import { PrivacyCover } from './PrivacyCover';
import { Tap } from './Tap';
import { Text } from './Text';

/** Longer than a tap, and short enough if the phone never tells that the finger is gone. */
const FINGER_LIMIT = 700;

/**
 * Keeps a modal mounted until its closing animation has ended and no finger is on it. `p` goes 0 to 1.
 * A finger on something that disappears is never seen to lift, and the app then ignores the next tap. So `fingers` goes on a view around
 * everything, `touch` on what can be tapped, and a page that changes on confirm keeps its dialog in place.
 */
function usePresence(visible: boolean) {
  const { motion, reducedMotion } = useTheme();
  const [mounted, setMounted] = useState(visible);
  const p = useSharedValue(0);
  const down = useRef(false);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  if (visible && !mounted) setMounted(true);
  useEffect(() => {
    if (!mounted) {
      down.current = false;
      return;
    }
    const leave = () => {
      if (down.current) waiting.current = setTimeout(setMounted, FINGER_LIMIT, false);
      else setMounted(false);
    };
    const duration = reducedMotion ? motion.quick : visible ? motion.gentle : motion.quick;
    p.value = withTiming(visible ? 1 : 0, { duration, easing: Easing.out(Easing.cubic) }, (done) => {
      if (done && !visible) scheduleOnRN(leave);
    });
    return () => {
      clearTimeout(waiting.current);
      waiting.current = undefined;
    };
  }, [visible, mounted, p, motion, reducedMotion]);
  const touch = { pointerEvents: visible ? 'box-none' : 'none' } as const;
  const lifted = (event: GestureResponderEvent) => {
    down.current = event.nativeEvent.touches.length > 0;
    if (waiting.current !== undefined && !down.current) setMounted(false);
  };
  const fingers = { collapsable: false, onTouchStart: () => { down.current = true; }, onTouchEnd: lifted, onTouchCancel: lifted };
  return { mounted, p, reducedMotion, touch, fingers };
}

export interface SheetProps {
  visible: boolean;
  /** Called by the close button, the backdrop and the Android back button. */
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Stays below the scrolling content. */
  footer?: ReactNode;
}

/** Modal bottom sheet. Scrolls when its content is taller than the screen. */
export function Sheet({ visible, onClose, title, children, footer }: SheetProps) {
  const { colors, radii, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const { mounted, p, reducedMotion, touch, fingers } = usePresence(visible);
  const scrim = useAnimatedStyle(() => ({ opacity: p.value }));
  const panel = useAnimatedStyle(() => (reducedMotion
    ? { opacity: p.value, transform: [{ translateY: 0 }] }
    : { opacity: 1, transform: [{ translateY: (1 - p.value) * 640 }] }));
  if (!mounted) return null;
  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={StyleSheet.absoluteFill} {...fingers}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, scrim, touch]}>
          <Pressable style={styles.fill} onPress={onClose} accessible={false} focusable={false} importantForAccessibility="no" />
        </Animated.View>
        <KeyboardAvoidingView behavior="padding" style={[styles.sheetWrap, touch]}>
          <Animated.View
            accessibilityViewIsModal
            style={[styles.sheet, { marginTop: insets.top + 24, paddingBottom: Math.max(insets.bottom, 16), backgroundColor: colors.background, borderTopLeftRadius: radii.sheet, borderTopRightRadius: radii.sheet, boxShadow: shadows.floating }, panel]}
          >
            <View style={styles.sheetHead}>
              <Text variant="heading" style={styles.fill}>{title}</Text>
              <IconButton icon="close" label="Close" onPress={onClose} />
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.sheetScroll} contentContainerStyle={styles.sheetBody}>{children}</ScrollView>
            {footer ? <View style={styles.sheetFoot}>{footer}</View> : null}
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
      <PrivacyCover />
    </Modal>
  );
}

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  /** Say what will happen, and to whom. */
  message: string;
  /** Name the action: "Delete letter", not "OK". */
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Extra content between message and buttons. */
  children?: ReactNode;
}

export function ConfirmDialog({
  visible, title, message, confirmLabel, cancelLabel = 'Cancel', tone = 'default', loading = false, onConfirm, onCancel, children,
}: ConfirmDialogProps) {
  const { colors, radii, shadows } = useTheme();
  const { mounted, p, reducedMotion, touch, fingers } = usePresence(visible);
  const scrim = useAnimatedStyle(() => ({ opacity: p.value }));
  const panel = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ scale: reducedMotion ? 1 : 0.94 + p.value * 0.06 }] }));
  const cancel = () => { if (!loading) onCancel(); };
  if (!mounted) return null;
  return (
    <Modal transparent visible animationType="none" onRequestClose={cancel} statusBarTranslucent navigationBarTranslucent>
      <View style={StyleSheet.absoluteFill} {...fingers}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, scrim, touch]}>
          <Pressable style={styles.fill} onPress={cancel} accessible={false} focusable={false} importantForAccessibility="no" />
        </Animated.View>
        <View style={[styles.dialogWrap, touch]}>
          <Animated.View
            accessibilityViewIsModal accessibilityRole="alert"
            style={[styles.dialog, { backgroundColor: colors.background, borderRadius: radii.lg, boxShadow: shadows.floating }, panel]}
          >
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.dialogBody}>
              <Text variant="heading">{title}</Text>
              <Text tone="muted">{message}</Text>
              {children}
              <View style={styles.dialogButtons}>
                <Button label={confirmLabel} variant={tone === 'danger' ? 'danger' : 'primary'} loading={loading} onPress={onConfirm} />
                <Button label={cancelLabel} variant="quiet" disabled={loading} onPress={onCancel} />
              </View>
            </ScrollView>
          </Animated.View>
        </View>
      </View>
      <PrivacyCover />
    </Modal>
  );
}

export interface ToastOptions {
  message: string;
  tone?: 'neutral' | 'success' | 'error';
  action?: { label: string; onPress: () => void };
  /** Milliseconds; default 5000, or 9000 with an action. */
  duration?: number;
}
interface ToastApi { show: (toast: ToastOptions) => void; hide: () => void }

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside ToastProvider');
  return api;
}

export interface ToastProviderProps {
  children: ReactNode;
  /** Space kept free at the bottom, for example the tab bar height. */
  bottomOffset?: number;
}

/** Place once, inside ThemeProvider and the safe area provider. Shows one message at a time. */
export function ToastProvider({ children, bottomOffset = 0 }: ToastProviderProps) {
  const [toast, setToast] = useState<(ToastOptions & { key: number }) | null>(null);
  const [visible, setVisible] = useState(false);
  const count = useRef(0);
  const hide = useCallback(() => setVisible(false), []);
  const show = useCallback((next: ToastOptions) => {
    count.current += 1;
    setToast({ ...next, key: count.current });
    setVisible(true);
    announce(next.message);
  }, []);
  useEffect(() => {
    if (!toast || !visible) return undefined;
    const timer = setTimeout(hide, toast.duration ?? (toast.action ? 9000 : 5000));
    return () => clearTimeout(timer);
  }, [toast, visible, hide]);
  const api = useMemo(() => ({ show, hide }), [show, hide]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? <Toast toast={toast} visible={visible} onHide={hide} bottomOffset={bottomOffset} /> : null}
    </ToastContext.Provider>
  );
}

const toastIcon: Record<NonNullable<ToastOptions['tone']>, IconName> = { neutral: 'info', success: 'check', error: 'warning' };

function Toast({ toast, visible, onHide, bottomOffset }: { toast: ToastOptions; visible: boolean; onHide: () => void; bottomOffset: number }) {
  const { colors, radii, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const { mounted, p, reducedMotion, touch, fingers } = usePresence(visible);
  const slide = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: reducedMotion ? 0 : (1 - p.value) * 24 }] }));
  if (!mounted) return null;
  const { action } = toast;
  return (
    <View {...fingers} style={[styles.toastWrap, touch, { bottom: insets.bottom + bottomOffset + 14 }]}>
      <Animated.View accessibilityLiveRegion="polite" style={[styles.toast, { backgroundColor: colors.ink, borderRadius: radii.md, boxShadow: shadows.floating }, slide]}>
        <Icon name={toastIcon[toast.tone ?? 'neutral']} color={colors.background} size={21} />
        <Text variant="label" color={colors.background} style={styles.toastText}>{toast.message}</Text>
        {action ? (
          <Tap onPress={() => { onHide(); action.onPress(); }} accessibilityLabel={action.label} style={styles.toastAction}>
            <Text variant="label" color={colors.background} style={styles.underline}>{action.label}</Text>
          </Tap>
        ) : <IconButton icon="close" label="Dismiss" size={19} color={colors.background} onPress={onHide} />}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sheetWrap: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, flexShrink: 1 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 20, paddingRight: 8, paddingTop: 10 },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  sheetBody: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 12, gap: 14 },
  sheetFoot: { paddingHorizontal: 20, paddingTop: 10, gap: 8 },
  dialogWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 400, maxHeight: '100%', overflow: 'hidden' },
  dialogBody: { padding: 22, gap: 10 },
  dialogButtons: { gap: 4, marginTop: 10 },
  toastWrap: { position: 'absolute', left: 14, right: 14, alignItems: 'center' },
  toast: { width: '100%', maxWidth: 480, minHeight: 56, paddingLeft: 16, paddingRight: 4, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 11 },
  toastText: { flex: 1, paddingVertical: 8 },
  toastAction: { minHeight: 48, minWidth: 48, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 10 },
  underline: { textDecorationLine: 'underline' },
});
