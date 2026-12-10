import React, { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { money } from "@/lib/domain";
import { suggestedMoneyExpansions } from "@/lib/price-suggestions";

interface SmartMoneyInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> {
  value?: string | number;
  defaultValue?: string | number;
  onValueChange?: (value: string) => void;
  onChange?: (event: React.ChangeEvent<HTMLInputElement>) => void;
  maxAmount?: number;
}

export function SmartMoneyInput({
  value,
  defaultValue,
  onValueChange,
  onChange,
  maxAmount,
  style,
  className,
  ...props
}: SmartMoneyInputProps) {
  const [internalValue, setInternalValue] = useState(String(defaultValue ?? ""));
  const [focused, setFocused] = useState(false);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shownValue = value === undefined ? internalValue : String(value);
  const suggestions = focused ? suggestedMoneyExpansions(shownValue, maxAmount) : [];

  useEffect(() => () => {
    if (blurTimer.current) clearTimeout(blurTimer.current);
  }, []);

  const choose = (amount: number) => {
    const next = String(amount);
    setInternalValue(next);
    onValueChange?.(next);
    if (onChange) {
      onChange({ target: { value: next, name: props.name } } as React.ChangeEvent<HTMLInputElement>);
    }
  };

  return (
    <div className={className} style={{ width: "100%" }}>
      <input
        {...props}
        className="money-entry"
        inputMode={props.inputMode ?? (props.type === "number" ? "numeric" : undefined)}
        value={shownValue}
        onChange={(event) => {
          const next = event.target.value;
          setInternalValue(next);
          onValueChange?.(next);
          onChange?.(event);
        }}
        onFocus={(event) => {
          if (blurTimer.current) clearTimeout(blurTimer.current);
          setFocused(true);
          props.onFocus?.(event);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) {
            blurTimer.current = setTimeout(() => setFocused(false), 150);
          }
          props.onBlur?.(event);
        }}
        style={{ width: "100%", ...style }}
      />
      {suggestions.length > 0 && (
        <div className="money-suggestions" role="group" aria-label="Gợi ý số tiền">
          {suggestions.map((amount) => (
            <button
              key={amount}
              type="button"
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => choose(amount)}
            >
              {money(amount)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
