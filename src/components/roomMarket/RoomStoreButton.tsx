import { lazy, Suspense, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { IconSparkles } from "../Icons";
import "./rooms.css";

const Market = lazy(() => import("./RoomMarket"));
export function RoomStoreButton({ onEnter, onOpen }: { onEnter?: () => void; onOpen?: (open: boolean) => void }) {
  const [open, setOpen] = useState(false);
  function show(value: boolean) {
    setOpen(value);
    onOpen?.(value);
  }
  useEffect(() => () => onOpen?.(false), [onOpen]);
  return (
    <>
      <button type="button" className="rm-open" onClick={() => show(true)}>
        <IconSparkles size={13} />
        书房商店
      </button>
      {open &&
        createPortal(
          <Suspense
            fallback={
              <button className="rm-loading" onClick={() => show(false)}>
                正在打开商店 · 取消
              </button>
            }
          >
            <Market
              close={() => show(false)}
              enter={() => {
                show(false);
                onEnter?.();
              }}
            />
          </Suspense>,
          document.body,
        )}
    </>
  );
}
