import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Animated, Modal, type ModalProps, type View } from 'react-native';
import { useOverlayMotion } from './Motion';

type PopupHandle = { leave: (finish: () => void) => void };

// The owner keeps its draft until the native fade completes. A second
// dismissal during that interval cannot commit a selection twice.
export function usePopup() {
  const ref = useRef<PopupHandle>(null);
  const dismiss = (finish: () => void) => {
    if (ref.current) ref.current.leave(finish);
    else finish();
  };
  return { ref, dismiss };
}

export const Popup = forwardRef<PopupHandle, ModalProps>(function Popup(
  { children, onShow, ...props },
  ref,
) {
  const [shown, setShown] = useState(false);
  const { progress, leave } = useOverlayMotion(shown, 180, 145);
  const layer = useRef<View>(null);
  useImperativeHandle(ref, () => ({
    leave(finish) {
      layer.current?.setNativeProps?.({ pointerEvents: 'none' });
      leave(finish);
    },
  }));
  return (
    <Modal
      {...props}
      transparent
      animationType="none"
      onShow={(event) => {
        setShown(true);
        onShow?.(event);
      }}
    >
      <Animated.View ref={layer} style={{ flex: 1, opacity: progress }}>
        {children}
      </Animated.View>
    </Modal>
  );
});
