import { useRef, type ComponentProps } from "react";
import styles from "./ConfirmButton.module.css";

type Props = Omit<ComponentProps<"button">, "onClick" | "type"> & {
  question: string;
  confirm: string;
  onConfirm: () => void;
};

// Use the same accessible confirmation in WebKit and browsers without native JS dialogs.
export default function ConfirmButton({ question, confirm, onConfirm, ...props }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button {...props} type="button" onClick={() => ref.current?.showModal()} />
      <dialog className={styles.dialog} ref={ref} aria-label={question}>
        <p>{question}</p>
        <div>
          <button type="button" onClick={() => ref.current?.close()}>
            取消
          </button>
          <button
            type="button"
            onClick={() => {
              ref.current?.close();
              onConfirm();
            }}
          >
            {confirm}
          </button>
        </div>
      </dialog>
    </>
  );
}
