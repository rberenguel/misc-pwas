// iPad / Touch UX bridge for SDL3 Emscripten canvas:
// - Single tap: left click (or right click when R-Click mode is toggled)
// - Drag: hover/move cursor (or left-drag when Drag mode is toggled)
// - Long-press (420ms stationary) or 2-finger tap: right click
// - Helper bar: Esc, Enter, Space, Tab, Turn (T), F10, Keyboard proxy, Save Sync, Fullscreen

export function setupTouchUX({ canvas, onSyncSaves, onToast, onUserGesture }) {
  const bar = document.getElementById('touch-bar');
  const expandBtn = document.getElementById('tb-expand');
  const collapseBtn = document.getElementById('tb-collapse');
  const rclickBtn = document.getElementById('tb-rclick');
  const dragModeBtn = document.getElementById('tb-drag-mode');
  const kbdBtn = document.getElementById('tb-kbd');
  const syncBtn = document.getElementById('tb-sync');
  const fsBtn = document.getElementById('tb-fs');
  const kbdProxy = document.getElementById('ios-keyboard-proxy');

  let rightClickMode = false;
  let dragIsLeftButton = false;

  const LONG_PRESS_MS = 420;
  const MOVE_TOLERANCE_PX = 14;
  const TAP_HOLD_MS = 40;

  let activeTouchId = null;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let moved = false;
  let longPressFired = false;
  let longPressTimer = null;
  let twoFingerStart = false;
  let twoFingerCentroid = { x: 0, y: 0 };

  function dispatchMouse(type, clientX, clientY, button = 0, buttons = 0) {
    const evt = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX,
      clientY,
      screenX: clientX,
      screenY: clientY,
      button,
      buttons,
    });
    canvas.dispatchEvent(evt);
  }

  function sendClick(clientX, clientY, button) {
    const buttonsMask = button === 2 ? 2 : 1;
    dispatchMouse('mousemove', clientX, clientY, 0, 0);
    dispatchMouse('mousedown', clientX, clientY, button, buttonsMask);
    setTimeout(() => {
      dispatchMouse('mouseup', clientX, clientY, button, 0);
    }, TAP_HOLD_MS);
  }

  function clearLongPress() {
    if (longPressTimer !== null) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  }

  canvas.addEventListener(
    'touchstart',
    (e) => {
      e.preventDefault();
      if (onUserGesture) onUserGesture();

      if (e.touches.length === 2) {
        clearLongPress();
        activeTouchId = null;
        twoFingerStart = true;
        twoFingerCentroid = {
          x: (e.touches[0].clientX + e.touches[1].clientX) * 0.5,
          y: (e.touches[0].clientY + e.touches[1].clientY) * 0.5,
        };
        return;
      }

      if (e.touches.length === 1) {
        const t = e.touches[0];
        activeTouchId = t.identifier;
        startX = lastX = t.clientX;
        startY = lastY = t.clientY;
        moved = false;
        longPressFired = false;
        twoFingerStart = false;

        dispatchMouse('mousemove', t.clientX, t.clientY, 0, 0);
        if (dragIsLeftButton) {
          dispatchMouse('mousedown', t.clientX, t.clientY, 0, 1);
        }

        clearLongPress();
        longPressTimer = setTimeout(() => {
          if (!moved && activeTouchId !== null) {
            longPressFired = true;
            if (dragIsLeftButton) {
              dispatchMouse('mouseup', lastX, lastY, 0, 0);
            }
            sendClick(lastX, lastY, 2);
            if (onToast) onToast('Right-click');
          }
        }, LONG_PRESS_MS);
      }
    },
    { passive: false }
  );

  canvas.addEventListener(
    'touchmove',
    (e) => {
      e.preventDefault();
      if (activeTouchId === null) return;
      const t = Array.from(e.touches).find((x) => x.identifier === activeTouchId);
      if (!t) return;

      lastX = t.clientX;
      lastY = t.clientY;
      if (Math.hypot(lastX - startX, lastY - startY) > MOVE_TOLERANCE_PX) {
        moved = true;
        clearLongPress();
      }
      dispatchMouse('mousemove', lastX, lastY, 0, dragIsLeftButton ? 1 : 0);
    },
    { passive: false }
  );

  canvas.addEventListener(
    'touchend',
    (e) => {
      e.preventDefault();
      clearLongPress();

      if (twoFingerStart && e.touches.length === 0) {
        twoFingerStart = false;
        sendClick(twoFingerCentroid.x, twoFingerCentroid.y, 2);
        if (onToast) onToast('Right-click');
        return;
      }

      if (activeTouchId === null) return;
      const ended = Array.from(e.changedTouches).find((x) => x.identifier === activeTouchId);
      if (!ended) return;

      activeTouchId = null;
      if (dragIsLeftButton) {
        if (!longPressFired) {
          dispatchMouse('mouseup', ended.clientX, ended.clientY, 0, 0);
        }
        return;
      }

      if (!moved && !longPressFired) {
        const button = rightClickMode ? 2 : 0;
        sendClick(ended.clientX, ended.clientY, button);
      }
    },
    { passive: false }
  );

  canvas.addEventListener(
    'touchcancel',
    () => {
      clearLongPress();
      if (dragIsLeftButton && activeTouchId !== null) {
        dispatchMouse('mouseup', lastX, lastY, 0, 0);
      }
      activeTouchId = null;
      twoFingerStart = false;
    },
    { passive: true }
  );

  // Synthetic keyboard events for helper bar & iOS keyboard proxy
  const KEY_CODE_MAP = {
    Escape: { code: 'Escape', keyCode: 27 },
    Enter: { code: 'Enter', keyCode: 13 },
    ' ': { code: 'Space', keyCode: 32 },
    Tab: { code: 'Tab', keyCode: 9 },
    Backspace: { code: 'Backspace', keyCode: 8 },
    F10: { code: 'F10', keyCode: 121 },
  };

  function sendKey(key) {
    if (onUserGesture) onUserGesture();
    const mapped = KEY_CODE_MAP[key] || {
      code: key.length === 1 && /[a-zA-Z]/.test(key) ? `Key${key.toUpperCase()}` : key,
      keyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0,
    };
    const init = {
      key,
      code: mapped.code,
      keyCode: mapped.keyCode,
      which: mapped.keyCode,
      bubbles: true,
      cancelable: true,
    };
    window.dispatchEvent(new KeyboardEvent('keydown', init));
    setTimeout(() => {
      window.dispatchEvent(new KeyboardEvent('keyup', init));
    }, 35);
  }

  bar.querySelectorAll('[data-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sendKey(btn.dataset.key);
    });
  });

  rclickBtn.addEventListener('click', () => {
    rightClickMode = !rightClickMode;
    rclickBtn.classList.toggle('active', rightClickMode);
    if (onToast) onToast(rightClickMode ? 'Tap = Right-Click' : 'Tap = Left-Click');
  });

  dragModeBtn.addEventListener('click', () => {
    dragIsLeftButton = !dragIsLeftButton;
    dragModeBtn.classList.toggle('active', dragIsLeftButton);
    dragModeBtn.textContent = dragIsLeftButton ? 'L-Drag' : 'Hover';
    if (onToast) onToast(dragIsLeftButton ? 'Drag = Left-Drag' : 'Drag = Cursor Hover');
  });

  kbdBtn.addEventListener('click', () => {
    if (onUserGesture) onUserGesture();
    kbdProxy.value = '';
    kbdProxy.focus();
  });

  kbdProxy.addEventListener('input', () => {
    const text = kbdProxy.value;
    kbdProxy.value = '';
    for (const ch of text) {
      sendKey(ch);
    }
  });

  kbdProxy.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' || e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      sendKey(e.key);
    }
  });

  syncBtn.addEventListener('click', () => {
    if (onSyncSaves) onSyncSaves();
  });

  fsBtn.addEventListener('click', () => {
    if (onUserGesture) onUserGesture();
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  collapseBtn.addEventListener('click', () => {
    bar.classList.add('hidden');
    expandBtn.classList.remove('hidden');
  });

  expandBtn.addEventListener('click', () => {
    expandBtn.classList.add('hidden');
    bar.classList.remove('hidden');
  });
}
