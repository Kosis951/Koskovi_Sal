"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

// Moving a lesson in the camp's timetable: dragged by its handle (a mouse or a
// finger), or the handle is clicked and then the place. The places are the
// elements with data-slot; `canDrop` says which of them take the lesson.
export function useLessonMove({
  canDrop,
  onDrop,
}: {
  canDrop: (from: string, to: string) => boolean;
  onDrop: (from: string, to: string) => void;
}) {
  const [moving, setMoving] = useState<{ isDragged: boolean; key: string } | null>(null);
  // Where the dragged lesson would go, and where the pointer is.
  const [over, setOver] = useState<string | null>(null);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  // The click that comes after dragging is not one.
  const wasDragged = useRef(false);

  function stop() {
    setMoving(null);
    setOver(null);
    setPointer(null);
  }

  useEffect(() => {
    if (!moving) {
      return;
    }

    const onKey = (event: KeyboardEvent) => event.key === "Escape" && stop();
    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [moving]);

  function start(event: ReactPointerEvent<HTMLElement>, key: string) {
    wasDragged.current = false;

    if (event.button !== 0) {
      return;
    }

    const handle = event.currentTarget;
    const { pointerId } = event;
    const from = { x: event.clientX, y: event.clientY };
    let at = from;
    let frame = 0;
    let isDragged = false;

    const place = () => {
      const slot = document.elementFromPoint(at.x, at.y)?.closest<HTMLElement>("[data-slot]")?.dataset.slot;

      return slot && canDrop(key, slot) ? slot : null;
    };
    // At the edge of the window the page goes on, to get to another day.
    const scroll = () => {
      const edge = 70;
      const by = at.y < edge ? at.y - edge : at.y > window.innerHeight - edge ? at.y - window.innerHeight + edge : 0;

      if (by !== 0) {
        window.scrollBy(0, by / 5);
        setOver(place());
      }

      frame = requestAnimationFrame(scroll);
    };
    const onMove = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) {
        return;
      }

      at = { x: next.clientX, y: next.clientY };

      if (!isDragged && Math.hypot(at.x - from.x, at.y - from.y) > 6) {
        isDragged = true;
        wasDragged.current = true;
        setMoving({ isDragged: true, key });
        frame = requestAnimationFrame(scroll);
      }

      if (isDragged) {
        setPointer(at);
        setOver(place());
      }
    };
    const finish = () => {
      cancelAnimationFrame(frame);
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
    };
    const onCancel = () => {
      finish();

      if (isDragged) {
        stop();
      }
    };
    const onKey = (next: KeyboardEvent) => next.key === "Escape" && onCancel();
    const onUp = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) {
        return;
      }

      finish();

      if (isDragged) {
        at = { x: next.clientX, y: next.clientY };
        const target = place();

        stop();

        if (target) {
          onDrop(key, target);
        }
      }
    };

    handle.setPointerCapture(pointerId);
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
  }

  return {
    drop: (to: string) => {
      if (moving) {
        stop();
        onDrop(moving.key, to);
      }
    },
    handleProps: (key: string) => ({
      onClick: () => {
        if (!wasDragged.current) {
          setMoving((current) => (current?.key === key ? null : { isDragged: false, key }));
        }
      },
      onPointerDown: (event: ReactPointerEvent<HTMLElement>) => start(event, key),
    }),
    isTarget: (to: string) => moving !== null && canDrop(moving.key, to),
    moving,
    over,
    pointer,
    stop,
  };
}
