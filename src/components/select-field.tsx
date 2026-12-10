"use client";

import * as Select from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import styles from "./select-field.module.css";

type Props = {
  id?: string;
  name?: string;
  label?: string;
  ariaLabel?: string;
  labelledBy?: string;
  className?: string;
  icon?: ReactNode;
  options: { value: string; label: string; disabled?: boolean }[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  fitTrigger?: boolean;
};

export function SelectField({
  id, name, label, ariaLabel, labelledBy, className, icon, options, value, defaultValue, onValueChange, disabled, required, fitTrigger,
}: Props) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const initialValue = defaultValue ?? options[0]?.value ?? "";
  const [uncontrolledValue, setUncontrolledValue] = useState(initialValue);
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  const selected = options.find(option => option.value === (value ?? uncontrolledValue));

  useEffect(() => {
    const form = trigger.current?.form;
    if (!form) return;
    function reset(event: Event) {
      queueMicrotask(() => {
        if (event.defaultPrevented) return;
        if (value === undefined) setUncontrolledValue(initialValue);
        setInvalid(false);
        setOpen(false);
      });
    }
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [initialValue, value]);

  function changeOpen(next: boolean) {
    if (next) setDialog(trigger.current?.closest("dialog") ?? null);
    setOpen(next);
  }

  function change(next: string) {
    if (value === undefined) setUncontrolledValue(next);
    setInvalid(false);
    onValueChange?.(next);
  }

  return <div className={className ? `${styles.field} ${className}` : styles.field}
    onInvalid={event => {
      event.preventDefault();
      trigger.current?.focus();
      setInvalid(true);
      changeOpen(true);
    }}>
    {label && <label htmlFor={fieldId}>{label}</label>}
    <Select.Root name={name} value={value ?? uncontrolledValue} onValueChange={change}
      disabled={disabled || options.length === 0} required={required} open={open && !disabled} onOpenChange={changeOpen}>
      <Select.Trigger ref={trigger} id={fieldId} aria-label={ariaLabel} aria-labelledby={labelledBy}
        aria-invalid={invalid || undefined} className={styles.trigger}>
        {icon && <span className={styles.icon} aria-hidden="true">{icon}</span>}
        <span className={styles.value}>{selected?.label ?? "Выберите вариант"}</span>
        <Select.Icon className={styles.chevron}><ChevronDown aria-hidden="true" /></Select.Icon>
      </Select.Trigger>
      <Select.Portal container={dialog}>
        <Select.Content position="popper" sideOffset={6} collisionPadding={10} className={styles.menu}
          data-fit-trigger={fitTrigger || undefined}
          aria-label={label ?? ariaLabel ?? selected?.label} aria-labelledby={labelledBy}>
          <Select.ScrollUpButton className={styles.scroll}><ChevronUp aria-hidden="true" /></Select.ScrollUpButton>
          <Select.Viewport className={styles.options}>
            {options.map(option => <Select.Item key={option.value} value={option.value}
              disabled={option.disabled || (required && option.value === "")} className={styles.option}>
              <Select.ItemText>{option.label}</Select.ItemText>
              <Select.ItemIndicator><Check aria-hidden="true" /></Select.ItemIndicator>
            </Select.Item>)}
          </Select.Viewport>
          <Select.ScrollDownButton className={styles.scroll}><ChevronDown aria-hidden="true" /></Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  </div>;
}
